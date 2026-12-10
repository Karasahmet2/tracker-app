// =========================================================
// Saved data — the phone's built-in database (IndexedDB).
// Nothing here leaves the phone.
//
// Stores
//   drinks   { id, ts, ml, type }          one row per drink; type 'water', a drink type id,
//                                           or 'other' with { name, color }
//   notes    { id, ts, edited, text, color } quick notes; ts = when written
//   todos    { id, ts, title, kind, due, repeat, note, done, doneAt, history[] }   (v5)
//              kind: 'have' | 'want' | 'should'; due 'YYYY-MM-DD' or null;
//              repeat: null | 'daily' | 'weekly'; history: dates a repeating one was done
//   trash    { ...item, kind, deletedAt }  deleted items, kept 30 days (kind: drink | note | todo)
//   settings { key, value }
//
// The stores runs, moves, workouts and sessions are left from before the
// Training app took them over (Update 11). They are kept as they were, so
// the Training app can copy them; this app doesn't use them.
//
// Changing the layout? Bump DB_VERSION and add a step in migrate()
// so existing data carries over.
// =========================================================

const DB_NAME = 'tracker';
const DB_VERSION = 5;
export const TRASH_DAYS = 30;
const DATA = ['drinks', 'notes', 'todos'];                    // what this app saves and backs up
const STORE_OF = { drink: 'drinks', note: 'notes', todo: 'todos' };

let dbPromise = null;

function migrate(db, oldVersion) {
  // Each case runs once, in order, for phones coming from an older version.
  switch (oldVersion) {
    case 0: {
      const drinks = db.createObjectStore('drinks', { keyPath: 'id' });
      drinks.createIndex('ts', 'ts');
      db.createObjectStore('trash', { keyPath: 'id' });
      db.createObjectStore('settings', { keyPath: 'key' });
    }
    // falls through
    case 1: {                                   // Update 5: running (now in the Training app)
      const runs = db.createObjectStore('runs', { keyPath: 'id' });
      runs.createIndex('ts', 'ts');
    }
    // falls through
    case 2: {                                   // Update 6: notes
      const notes = db.createObjectStore('notes', { keyPath: 'id' });
      notes.createIndex('ts', 'ts');
    }
    // falls through
    case 3: {                                   // Update 10: workouts (now in the Training app)
      db.createObjectStore('moves', { keyPath: 'id' });
      db.createObjectStore('workouts', { keyPath: 'id' });
      const sessions = db.createObjectStore('sessions', { keyPath: 'id' });
      sessions.createIndex('ts', 'ts');
    }
    // falls through
    case 4: {                                   // Update 11: to-do list
      const todos = db.createObjectStore('todos', { keyPath: 'id' });
      todos.createIndex('ts', 'ts');
    }
    // case 5: future migrations go here
  }
}

export function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (ev) => migrate(req.result, ev.oldVersion);
    req.onsuccess = () => {
      const db = req.result;
      // Update 7: if a newer version of the app opens (another tab, or the
      // installed app next to a Chrome tab), step aside so it can upgrade,
      // then reload into the new version. Nothing is lost.
      db.onversionchange = () => { db.close(); dbPromise = null; location.reload(); };
      resolve(db);
    };
    // An older copy is still holding the data; it will step aside on its own
    // (above). Very old copies don't know how, so tell the user what to do.
    req.onblocked = () => window.dispatchEvent(new CustomEvent('app:blocked'));
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

const done = (req) => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
const finished = (tx) => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = () => reject(tx.error);
  tx.onabort = () => reject(tx.error);
});

async function store(name, mode = 'readonly') {
  const db = await open();
  return db.transaction(name, mode).objectStore(name);
}

// Move any item to the Trash / back. STORE_OF (above) says which store each kind lives in.
export async function trashItem(kind, id) {
  const db = await open();
  const name = STORE_OF[kind];
  const tx = db.transaction([name, 'trash'], 'readwrite');
  const s = tx.objectStore(name);
  const item = await done(s.get(id));
  if (item) {
    s.delete(id);
    tx.objectStore('trash').put({ ...item, kind, deletedAt: Date.now() });
  }
  await finished(tx);
  return item || null;
}
export async function restoreItem(id) {
  const db = await open();
  const tx = db.transaction([...DATA, 'trash'], 'readwrite');
  const trash = tx.objectStore('trash');
  const t = await done(trash.get(id));
  if (t) {
    trash.delete(id);
    const { kind, deletedAt, ...item } = t;
    tx.objectStore(STORE_OF[kind] || DATA[0]).put(item);
  }
  await finished(tx);
  return t || null;
}

// ---------- any store ----------
export async function all(name) { return done((await store(name)).getAll()); }
export async function put(name, item) { return done((await store(name, 'readwrite')).put(item)); }
export async function remove(name, id) { return done((await store(name, 'readwrite')).delete(id)); }

// ---------- trash ----------
export async function trashList() {
  return (await done((await store('trash')).getAll())).filter((t) => STORE_OF[t.kind]);   // only this app's kinds
}
export async function purgeTrash(now = Date.now()) {
  const limit = now - TRASH_DAYS * 864e5;
  const db = await open();
  const tx = db.transaction('trash', 'readwrite');
  const s = tx.objectStore('trash');
  const items = await done(s.getAll());
  items.filter((t) => t.deletedAt < limit).forEach((t) => s.delete(t.id));
  await finished(tx);
}
export async function emptyTrash() {
  return done((await store('trash', 'readwrite')).clear());
}

// ---------- settings ----------
export async function getSettings() {
  const rows = await done((await store('settings')).getAll());
  const out = {};
  rows.forEach((r) => { out[r.key] = r.value; });
  return out;
}
export async function setSetting(key, value) {
  return done((await store('settings', 'readwrite')).put({ key, value }));
}

// Several settings in one go, so they can't half-save
export async function setSettings(obj) {
  const db = await open();
  const tx = db.transaction('settings', 'readwrite');
  Object.entries(obj).forEach(([key, value]) => tx.objectStore('settings').put({ key, value }));
  await finished(tx);
}

// ---------- backup ----------
export async function exportAll() {
  const out = { trash: await trashList(), settings: await getSettings() };
  for (const n of DATA) out[n] = await all(n);
  return out;
}

// Replaces everything with the backup's contents
export async function importAll(data) {
  const db = await open();
  const tx = db.transaction([...DATA, 'trash', 'settings'], 'readwrite');
  for (const n of [...DATA, 'trash']) { const s = tx.objectStore(n); s.clear(); (data[n] || []).forEach((x) => s.put(x)); }
  const settings = tx.objectStore('settings');
  settings.clear();
  Object.entries(data.settings || {}).forEach(([key, value]) => settings.put({ key, value }));
  await finished(tx);
}
