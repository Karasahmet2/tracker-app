// =========================================================
// The app's data while it runs, kept in step with the database.
// Pages read from `state` and call these functions to change it;
// every change tells the open page to redraw.
// =========================================================
import * as db from './db.js';
import { dayKey, uid } from './ui.js';

export const DEFAULTS = {
  goal: 2500,                    // ml per day
  bonus: 1000,                   // ml, size of the bonus bottle
  cups: [200, 330, 500, 1000],   // cup buttons
  recent: [],                    // last custom amounts
  ask: true,                     // "Add 330 ml?" before a cup counts
  theme: 'midnight',             // midnight | daylight | ocean | berry
  goalLog: null,                 // [{ from: 'YYYY-MM-DD', goal, bonus }] — see goalFor()
  noteColor: 'yellow',           // colour the next quick note starts with
  todoKind: 'have',              // kind the next to-do starts with (Update 11)
  lastBackup: 0,                 // when a backup file was last saved
  backupSnooze: 0,               // "remind me later" until this time
  // drinks other than water. Only water counts toward the goal.
  drinkTypes: [
    { id: 'tea', name: 'Tea', color: '#C8322B', sizes: [{ ml: 100, label: 'Tea glass' }, { ml: 200, label: 'Cup' }, { ml: 300, label: 'Mug' }, { ml: 500, label: 'Pot' }] },
    { id: 'coffee', name: 'Coffee', color: '#A9744F', sizes: [{ ml: 70, label: 'Turkish' }, { ml: 40, label: 'Espresso' }, { ml: 250, label: 'Mug' }] },
    { id: 'cola', name: 'Cola', color: '#2A1714', sizes: [{ ml: 330, label: 'Can' }, { ml: 500, label: 'Bottle' }, { ml: 250, label: 'Glass' }] }
  ]
};

// =========================================================
// Update 9: drink types. A drink's `type` is 'water' (or missing,
// for drinks saved before Update 9), a type id from settings, or
// 'other' for a one-time drink that keeps its own name and colour.
// =========================================================
export const OTHER_COLOR = '#A88BF5';
export const DRINK_COLORS = ['#A88BF5', '#F5B544', '#5BD18B', '#F27AB6', '#E8EEF8', '#F28C3A', '#C8322B', '#A9744F', '#2A1714'];
export const isWater = (d) => !d.type || d.type === 'water';
export const visibleTypes = () => (state.settings.drinkTypes || []).filter((t) => !t.hidden);
export const typeById = (id) => (state.settings.drinkTypes || []).find((t) => t.id === id) || null;
// name and colour to show for one drink
export function drinkLook(d) {
  if (isWater(d)) return { id: 'water', name: 'Water', color: 'var(--water)' };
  const t = typeById(d.type);
  if (t) return { id: t.id, name: t.name, color: t.color };
  return { id: 'other', name: d.name || 'Other', color: d.color || OTHER_COLOR };
}
// a colour too dark to see on the dark themes gets a light rim
export const isDarkColor = (c) => {
  const m = /^#([0-9a-f]{6})$/i.exec(c || ''); if (!m) return false;
  const n = parseInt(m[1], 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 60;
};

const cleanDrink = (d) => {
  const out = { id: d.id, ts: d.ts, ml: Math.round(d.ml), type: d.type || 'water' };
  if (out.type === 'other') { out.name = String(d.name || 'Other').trim().slice(0, 30) || 'Other'; out.color = d.color || OTHER_COLOR; }
  return out;
};

export async function addDrinkType({ name, color = OTHER_COLOR, sizes = [] }) {
  const t = { id: 't' + uid(), name: String(name).trim().slice(0, 30) || 'Drink', color, sizes };
  await setSetting('drinkTypes', [...(state.settings.drinkTypes || []), t]);
  return t;
}
export async function updateDrinkType(id, changes) {
  const list = (state.settings.drinkTypes || []).map((t) => (t.id === id ? { ...t, ...changes } : t));
  await setSetting('drinkTypes', list);
}

export const state = {
  settings: { ...DEFAULTS },
  drinks: [],                    // { id, ts, ml, type }
  notes: [],                     // { id, ts, edited, text, color }, newest first
  todos: []                      // Update 11 — see db.js for the shape
};

const listeners = new Set();
export const onChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = () => listeners.forEach((fn) => fn());

export async function load() {
  await db.open();
  await db.purgeTrash();
  state.settings = { ...DEFAULTS, ...(await db.getSettings()) };
  state.drinks = (await db.all('drinks')).sort((a, b) => a.ts - b.ts);
  state.notes = (await db.all('notes')).sort((a, b) => b.ts - a.ts);   // newest first
  state.todos = (await db.all('todos')).sort((a, b) => a.ts - b.ts);
  // Phones coming from v1/v2 have no goal history yet: every past day keeps today's goal.
  if (!Array.isArray(state.settings.goalLog) || !state.settings.goalLog.length) {
    state.settings.goalLog = [{ from: '0000-00-00', goal: state.settings.goal, bonus: state.settings.bonus }];
    await db.setSetting('goalLog', state.settings.goalLog);
  }
}

export async function setSetting(key, value) {
  state.settings[key] = value;
  await db.setSetting(key, value);
  emit();
}
export async function reloadAll() { await load(); emit(); }

// Restore anything from the Trash (a drink, note or to-do)
export async function restoreItem(id) {
  const t = await db.restoreItem(id);
  if (t) {
    const { kind, deletedAt, ...item } = t;
    if (kind === 'note') { state.notes.push(item); state.notes.sort((a, b) => b.ts - a.ts); }
    else if (kind === 'todo') { state.todos.push(item); state.todos.sort((a, b) => a.ts - b.ts); }
    else { state.drinks.push(item); state.drinks.sort((a, b) => a.ts - b.ts); }
  }
  emit();
  return t;
}


// =========================================================
// Goals over time. Changing the goal applies from today on;
// earlier days keep the goal they had, so their progress
// (full bottles, extra) never changes after the fact.
// =========================================================
export function goalFor(key = dayKey(Date.now())) {
  const log = state.settings.goalLog || [];
  let g = { goal: state.settings.goal, bonus: state.settings.bonus };
  for (const e of log) { if (e.from <= key) g = { goal: e.goal, bonus: e.bonus }; else break; }
  if (log.length && key < log[0].from) g = { goal: log[0].goal, bonus: log[0].bonus };
  return g;
}

export async function setGoal({ goal = state.settings.goal, bonus = state.settings.bonus }) {
  const today = dayKey(Date.now());
  const log = (state.settings.goalLog || []).filter((e) => e.from < today);
  log.push({ from: today, goal, bonus });
  state.settings.goal = goal;
  state.settings.bonus = bonus;
  state.settings.goalLog = log;
  emit();
  await db.setSettings({ goal, bonus, goalLog: log });
}


// type: 'water' (default), a drink type id, or 'other' with { name, color }
export async function addDrink(ml, ts = Date.now(), type = 'water', extra = {}) {
  const d = cleanDrink({ id: uid(), ts, ml, type, ...extra });
  state.drinks.push(d);
  state.drinks.sort((a, b) => a.ts - b.ts);
  await db.put('drinks', d);
  emit();
  return d;
}

export async function deleteDrink(id) {
  const d = await db.trashItem('drink', id);
  state.drinks = state.drinks.filter((x) => x.id !== id);
  emit();
  return d;
}

// Undo of an add: the drink was a mistake, so it skips the Trash
export async function undoAdd(id) {
  await db.remove('drinks', id);
  state.drinks = state.drinks.filter((x) => x.id !== id);
  emit();
}

// Change a drink's amount or time (any day, not in the future)
export async function updateDrink(id, changes) {
  const d = state.drinks.find((x) => x.id === id);
  if (!d) return null;
  const before = { ...d };
  Object.assign(d, changes);
  state.drinks.sort((a, b) => a.ts - b.ts);
  Object.assign(d, cleanDrink(d));
  await db.put('drinks', { ...d });
  emit();
  return before;
}

export async function restoreDrink(id) { return restoreItem(id); }


// ---------- questions pages ask ----------
// Water only: this is what fills the bottle and counts toward the goal.
export function drinksOn(key = dayKey(Date.now())) {
  return state.drinks.filter((d) => isWater(d) && dayKey(d.ts) === key);
}
// Every drink on a day (water, tea, coffee, …)
export function allDrinksOn(key = dayKey(Date.now())) {
  return state.drinks.filter((d) => dayKey(d.ts) === key);
}
export const otherDrinksOn = (key) => allDrinksOn(key).filter((d) => !isWater(d));
export const totalOn = (key) => drinksOn(key).reduce((s, d) => s + d.ml, 0);
// other drinks of a day, grouped: [{ id, name, color, ml, count }]
export function otherSummary(key) {
  const g = new Map();
  otherDrinksOn(key).forEach((d) => {
    const L = drinkLook(d); const k = L.id === 'other' ? 'other:' + L.name : L.id;
    const e = g.get(k) || { ...L, ml: 0, count: 0 };
    e.ml += d.ml; e.count += 1; g.set(k, e);
  });
  return [...g.values()];
}

// =========================================================
// Notes (Update 6). Kept newest first. `ts` is when the note
// was written and never changes; `edited` is the last change.
// =========================================================
export const NOTE_COLORS = ['plain', 'yellow', 'green', 'blue', 'pink', 'purple'];
const cleanColor = (c) => (NOTE_COLORS.includes(c) ? c : 'plain');

export async function addNote(text, color = state.settings.noteColor) {
  const n = { id: uid(), ts: Date.now(), edited: null, text: String(text).trim(), color: cleanColor(color) };
  state.notes.unshift(n);
  await db.put('notes', n);
  emit();
  return n;
}
export async function updateNote(id, changes) {
  const n = state.notes.find((x) => x.id === id);
  if (!n) return null;
  const before = { ...n };
  if (changes.text != null) n.text = String(changes.text).trim();
  if (changes.color != null) n.color = cleanColor(changes.color);
  n.edited = changes.edited !== undefined ? changes.edited : Date.now();
  await db.put('notes', { ...n });
  emit();
  return before;
}
export async function deleteNote(id) {
  const n = await db.trashItem('note', id);
  state.notes = state.notes.filter((x) => x.id !== id);
  emit();
  return n;
}
export async function undoAddNote(id) {
  await db.remove('notes', id);
  state.notes = state.notes.filter((x) => x.id !== id);
  emit();
}
export const notesOn = (key) => state.notes.filter((n) => dayKey(n.ts) === key);


// =========================================================
// To-do (Update 11). Each to-do has a kind (have to / want to / should),
// an optional due date, an optional repeat and an optional note.
// A repeating to-do never stays done: ticking it writes the day into its
// history and moves it to the next day (daily) or the same weekday (weekly).
// =========================================================
export const TODO_KINDS = {
  have: { name: 'Have to', color: '#FF6B6B' },
  want: { name: 'Want to', color: '#5BD18B' },
  should: { name: 'Should', color: '#F5B544' }
};
export const TODO_KIND_IDS = Object.keys(TODO_KINDS);
const keyAdd = (key, n) => { const [y, m, d] = key.split('-').map(Number); return dayKey(new Date(y, m - 1, d + n).getTime()); };
export const cleanTodo = (t) => ({
  id: t.id || uid(), ts: t.ts || Date.now(),
  title: String(t.title || '').trim().slice(0, 120) || 'To-do',
  kind: TODO_KINDS[t.kind] ? t.kind : 'have',
  due: /^\d{4}-\d{2}-\d{2}$/.test(t.due || '') ? t.due : null,
  repeat: t.repeat === 'daily' || t.repeat === 'weekly' ? t.repeat : null,
  note: String(t.note || '').slice(0, 2000),
  done: !!t.done, doneAt: t.done ? (t.doneAt || Date.now()) : null,
  history: Array.isArray(t.history) ? t.history.slice(-400) : []
});
export const todoById = (id) => state.todos.find((t) => t.id === id) || null;
async function putTodo(t) {
  const c = cleanTodo(t);
  if (c.repeat && !c.due) c.due = dayKey(Date.now());          // a repeat needs a day to start from
  await db.put('todos', c);
  const i = state.todos.findIndex((x) => x.id === c.id);
  if (i >= 0) state.todos[i] = c; else state.todos.push(c);
  emit();
  return c;
}
export const addTodo = (t) => putTodo({ ...t, id: null, ts: Date.now(), done: false, history: [] });
export const updateTodo = (id, changes) => putTodo({ ...todoById(id), ...changes });
export async function deleteTodo(id) {
  const t = await db.trashItem('todo', id);
  state.todos = state.todos.filter((x) => x.id !== id);
  emit();
  return t;
}
// Put a to-do back exactly as it was (Undo)
export const restoreTodo = (before) => putTodo(before);
// Tick or untick. Returns the to-do as it was, for Undo.
export async function toggleTodo(id) {
  const t = todoById(id);
  if (!t) return null;
  const before = JSON.parse(JSON.stringify(t));
  const today = dayKey(Date.now());
  if (t.repeat && !t.done) {
    // daily: the day after today (or after its day, if done early);
    // weekly: the same weekday, the first one after today
    const base = t.due && t.due > today ? t.due : today;
    let next = t.repeat === 'daily' ? keyAdd(base, 1) : keyAdd(t.due || today, 7);
    while (next <= today) next = keyAdd(next, 7);
    await putTodo({ ...t, history: [...t.history, today], due: next });
  } else {
    await putTodo({ ...t, done: !t.done, doneAt: t.done ? null : Date.now() });
  }
  return before;
}
// For the calendar: to-dos due on a day (still open), and those done on it
export function todosOn(key) {
  return state.todos.filter((t) => (!t.done && t.due === key) || (t.done && t.doneAt && dayKey(t.doneAt) === key) || t.history.includes(key));
}
