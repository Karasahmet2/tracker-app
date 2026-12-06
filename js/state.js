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
  runGoal: 15,                   // km per week (Monday–Sunday)
  runBonus: 5,                   // km on the bonus lap
  runGoalLog: null,              // [{ from: 'YYYY-MM-DD' (a Monday), goal, bonus }]
  noteColor: 'yellow',           // colour the next quick note starts with
  lastBackup: 0,                 // when a backup file was last saved (Update 7)
  backupSnooze: 0,               // "remind me later" until this time
  // Update 9: drinks other than water. Only water counts toward the goal.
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
  drinks: [],                    // { id, ts, ml }
  runs: [],                      // { id, ts, km, sec, where, incline }
  notes: [],                     // { id, ts, edited, text, color }
  moves: [],                     // Update 10 — see db.js for the shapes
  workouts: [],
  sessions: []                   // oldest first
};

const listeners = new Set();
export const onChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = () => listeners.forEach((fn) => fn());

export async function load() {
  await db.open();
  await db.purgeTrash();
  state.settings = { ...DEFAULTS, ...(await db.getSettings()) };
  state.drinks = (await db.allDrinks()).sort((a, b) => a.ts - b.ts);
  state.runs = (await db.allRuns()).sort((a, b) => a.ts - b.ts);
  state.notes = (await db.allNotes()).sort((a, b) => b.ts - a.ts);   // newest first
  state.moves = (await db.all('moves')).sort((a, b) => a.name.localeCompare(b.name));
  state.workouts = (await db.all('workouts')).sort((a, b) => a.ts - b.ts);
  state.sessions = (await db.all('sessions')).sort((a, b) => a.ts - b.ts);
  if (!Array.isArray(state.settings.runGoalLog) || !state.settings.runGoalLog.length) {
    state.settings.runGoalLog = [{ from: '0000-00-00', goal: state.settings.runGoal, bonus: state.settings.runBonus }];
    await db.setSetting('runGoalLog', state.settings.runGoalLog);
  }
  // Phones coming from v1/v2 have no goal history yet: every past day keeps today's goal.
  if (!Array.isArray(state.settings.goalLog) || !state.settings.goalLog.length) {
    state.settings.goalLog = [{ from: '0000-00-00', goal: state.settings.goal, bonus: state.settings.bonus }];
    await db.setSetting('goalLog', state.settings.goalLog);
  }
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

export async function setSetting(key, value) {
  state.settings[key] = value;
  await db.setSetting(key, value);
  emit();
}

// type: 'water' (default), a drink type id, or 'other' with { name, color }
export async function addDrink(ml, ts = Date.now(), type = 'water', extra = {}) {
  const d = cleanDrink({ id: uid(), ts, ml, type, ...extra });
  state.drinks.push(d);
  state.drinks.sort((a, b) => a.ts - b.ts);
  await db.putDrink(d);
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
  await db.removeDrink(id);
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
  await db.putDrink({ ...d });
  emit();
  return before;
}

export async function restoreDrink(id) { return restoreItem(id); }

export async function reloadAll() { await load(); emit(); }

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
// Running (Update 5). Goals are per week, Monday to Sunday.
// Like water, a new weekly goal counts from this week on.
// =========================================================
export const mondayKey = (ts = Date.now()) => {
  const d = new Date(ts); d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return dayKey(d.getTime());
};

export function runGoalFor(weekKey = mondayKey()) {
  const log = state.settings.runGoalLog || [];
  let g = { goal: state.settings.runGoal, bonus: state.settings.runBonus };
  for (const e of log) { if (e.from <= weekKey) g = { goal: e.goal, bonus: e.bonus }; else break; }
  if (log.length && weekKey < log[0].from) g = { goal: log[0].goal, bonus: log[0].bonus };
  return g;
}

export async function setRunGoal({ goal = state.settings.runGoal, bonus = state.settings.runBonus }) {
  const week = mondayKey();
  const log = (state.settings.runGoalLog || []).filter((e) => e.from < week);
  log.push({ from: week, goal, bonus });
  Object.assign(state.settings, { runGoal: goal, runBonus: bonus, runGoalLog: log });
  emit();
  await db.setSettings({ runGoal: goal, runBonus: bonus, runGoalLog: log });
}

export function runsInWeek(weekKey = mondayKey()) {
  return state.runs.filter((r) => mondayKey(r.ts) === weekKey);
}
export function runsOn(key) {
  return state.runs.filter((r) => dayKey(r.ts) === key);
}

const cleanRun = (r) => ({
  id: r.id, ts: r.ts, km: Math.round(r.km * 100) / 100, sec: Math.round(r.sec),
  where: r.where === 'treadmill' ? 'treadmill' : 'outdoor',
  incline: r.where === 'treadmill' ? Math.round((Number(r.incline) || 0) * 10) / 10 : 0
});

export async function addRun(r) {
  const run = cleanRun({ ...r, id: uid() });
  state.runs.push(run);
  state.runs.sort((a, b) => a.ts - b.ts);
  await db.putRun(run);
  emit();
  return run;
}
export async function updateRun(id, changes) {
  const i = state.runs.findIndex((x) => x.id === id);
  if (i < 0) return null;
  const before = { ...state.runs[i] };
  state.runs[i] = cleanRun({ ...state.runs[i], ...changes });
  state.runs.sort((a, b) => a.ts - b.ts);
  await db.putRun(state.runs.find((x) => x.id === id));
  emit();
  return before;
}
export async function deleteRun(id) {
  const r = await db.trashItem('run', id);
  state.runs = state.runs.filter((x) => x.id !== id);
  emit();
  return r;
}
export async function undoAddRun(id) {
  await db.removeRun(id);
  state.runs = state.runs.filter((x) => x.id !== id);
  emit();
}
// Restore anything from the Trash (drink or run)
export async function restoreItem(id) {
  const t = await db.restoreItem(id);
  if (t) {
    const { kind, deletedAt, ...item } = t;
    if (kind === 'run') state.runs.push(item);
    else if (kind === 'note') { state.notes.push(item); state.notes.sort((a, b) => b.ts - a.ts); }
    else if (kind === 'move') { state.moves.push(item); state.moves.sort((a, b) => a.name.localeCompare(b.name)); }
    else if (kind === 'workout') { state.workouts.push(item); state.workouts.sort((a, b) => a.ts - b.ts); }
    else if (kind === 'session') { state.sessions.push(item); state.sessions.sort((a, b) => a.ts - b.ts); }
    else state.drinks.push(item);
    state.runs.sort((a, b) => a.ts - b.ts);
    state.drinks.sort((a, b) => a.ts - b.ts);
  }
  emit();
  return t;
}

// ---------- run maths ----------
export const paceSec = (r) => (r.km > 0 ? r.sec / r.km : 0);              // seconds per km
export const speedKmh = (r) => (r.sec > 0 ? r.km / (r.sec / 3600) : 0);
export const climbedM = (r) => (r.where === 'treadmill' ? Math.round(r.km * 1000 * (r.incline || 0) / 100) : 0);

// =========================================================
// Notes (Update 6). Kept newest first. `ts` is when the note
// was written and never changes; `edited` is the last change.
// =========================================================
export const NOTE_COLORS = ['plain', 'yellow', 'green', 'blue', 'pink', 'purple'];
const cleanColor = (c) => (NOTE_COLORS.includes(c) ? c : 'plain');

export async function addNote(text, color = state.settings.noteColor) {
  const n = { id: uid(), ts: Date.now(), edited: null, text: String(text).trim(), color: cleanColor(color) };
  state.notes.unshift(n);
  await db.putNote(n);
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
  await db.putNote({ ...n });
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
  await db.removeNote(id);
  state.notes = state.notes.filter((x) => x.id !== id);
  emit();
}
export const notesOn = (key) => state.notes.filter((n) => dayKey(n.ts) === key);


// =========================================================
// Update 10: workouts — moves, workouts and logged sessions
// =========================================================
export const WTYPES = {
  push: { name: 'Push', color: '#F2617A' },
  pull: { name: 'Pull', color: '#7C8CF8' },
  legs: { name: 'Legs', color: '#5BD18B' },
  core: { name: 'Core', color: '#F5C344' }
};
export const WTYPE_IDS = Object.keys(WTYPES);
const clone = (x) => JSON.parse(JSON.stringify(x));
export const moveById = (id) => state.moves.find((m) => m.id === id) || null;
export const workoutById = (id) => state.workouts.find((w) => w.id === id) || null;
export const sessionById = (id) => state.sessions.find((x) => x.id === id) || null;

// ---------- moves ----------
export function cleanMove(m) {
  const types = (Array.isArray(m.types) ? m.types : []).filter((t) => WTYPES[t]);
  return {
    id: m.id || uid(), ts: m.ts || Date.now(),
    name: String(m.name || '').trim().slice(0, 40) || 'Move',
    types: types.length ? [...new Set(types)] : ['push'],
    mode: m.mode === 'time' ? 'time' : 'reps',
    side: !!m.side,
    reps: Math.max(1, Math.round(Number(m.reps) || 8)),
    secs: Math.max(5, Math.round(Number(m.secs) || 30)),
    tempo: String(m.tempo || '').trim().slice(0, 8),
    kg: Math.max(0, Math.round((Number(m.kg) || 0) * 2) / 2),
    note: String(m.note || '').slice(0, 300),
    liked: !!m.liked, archived: !!m.archived
  };
}
export async function saveMove(m) {
  const c = cleanMove(m);
  await db.put('moves', c);
  const i = state.moves.findIndex((x) => x.id === c.id);
  if (i >= 0) state.moves[i] = c; else state.moves.push(c);
  state.moves.sort((a, b) => a.name.localeCompare(b.name));
  emit();
  return c;
}
// how many saved workouts use a move
export const moveUses = (id) => state.workouts.filter((w) => w.blocks.some((b) => b.items.some((it) => it.moveId === id))).length;
export async function deleteMove(id) {
  if (moveUses(id)) return null;                 // used moves are archived, not deleted
  const m = await db.trashItem('move', id);
  state.moves = state.moves.filter((x) => x.id !== id);
  emit();
  return m;
}

// ---------- workouts ----------
export const newBlock = (items = []) => ({ id: uid(), sets: 3, rest: 120, after: 90, items });
// a workout item starts from the move's defaults
export function itemFor(move) {
  return { moveId: move.id, reps: move.reps, secs: move.secs, tempo: move.tempo, kg: move.kg };
}
export function cleanWorkout(w) {
  return {
    id: w.id || uid(), ts: w.ts || Date.now(), updated: Date.now(),
    name: String(w.name || '').trim().slice(0, 40) || 'Workout',
    type: WTYPES[w.type] ? w.type : 'push',
    current: !!w.current, previous: !!w.previous,
    blocks: (w.blocks || []).filter((b) => b.items && b.items.length).map((b) => ({
      id: b.id || uid(),
      sets: Math.max(1, Math.min(20, Math.round(Number(b.sets) || 1))),
      rest: Math.max(0, Math.round(Number(b.rest) || 0)),
      after: Math.max(0, Math.round(Number(b.after) || 0)),
      items: b.items.map((it) => ({
        moveId: it.moveId, reps: Math.max(1, Math.round(Number(it.reps) || 1)), secs: Math.max(1, Math.round(Number(it.secs) || 1)),
        tempo: String(it.tempo || '').slice(0, 8), kg: Math.max(0, Math.round((Number(it.kg) || 0) * 2) / 2)
      }))
    }))
  };
}
export async function saveWorkout(w) {
  const c = cleanWorkout(w);
  await db.put('workouts', c);
  const i = state.workouts.findIndex((x) => x.id === c.id);
  if (i >= 0) state.workouts[i] = c; else state.workouts.push(c);
  emit();
  return c;
}
export async function deleteWorkout(id) {
  const w = await db.trashItem('workout', id);
  state.workouts = state.workouts.filter((x) => x.id !== id);
  emit();
  return w;
}
// Duplicate is just a copy: no tags, nothing else changes
export async function duplicateWorkout(id) {
  const w = workoutById(id);
  if (!w) return null;
  const copy = clone(w);
  Object.assign(copy, { id: uid(), ts: Date.now(), name: (w.name + ' (copy)').slice(0, 40), current: false, previous: false });
  copy.blocks.forEach((b) => { b.id = uid(); });
  return saveWorkout(copy);
}

// Rough length: each rep takes its tempo (or 3 s), holds take their time, plus rests
const repSecs = (tempo) => { const d = String(tempo || '').replace(/\D/g, ''); const sum = d.length >= 3 ? [...d].reduce((a, c) => a + Number(c), 0) : 0; return sum || 3; };
export function itemSecs(it, move) {
  const n = move && move.side ? 2 : 1;
  return (move && move.mode === 'time' ? it.secs : it.reps * repSecs(it.tempo)) * n;
}
export function brief(blocks) {
  let sets = 0, secs = 0;
  const moves = new Set();
  blocks.forEach((b, i) => {
    sets += b.sets;
    b.items.forEach((it) => { moves.add(it.moveId); secs += b.sets * itemSecs(it, it.move || moveById(it.moveId)); });
    secs += b.rest * Math.max(0, b.sets - 1) + (i < blocks.length - 1 ? b.after : 0);
  });
  return { moves: moves.size, sets, min: secs ? Math.max(1, Math.round(secs / 60)) : 0 };
}

// ---------- sessions (a workout being done, or done) ----------
// The session keeps its own copy of every move, so later edits never change old logs.
function snapshotBlocks(blocks) {
  return clone(blocks).map((b) => ({
    ...b, log: [], skipped: false,
    items: b.items.map((it) => {
      const m = moveById(it.moveId) || {};
      return { ...it, name: m.name || 'Move', types: m.types || [], mode: m.mode || 'reps', side: !!m.side };
    })
  }));
}
export const activeSession = () => state.sessions.find((x) => !x.end) || null;
export async function startSession(workoutId) {
  const w = workoutById(workoutId);
  if (!w) return null;
  const x = { id: uid(), ts: Date.now(), end: null, workoutId: w.id, name: w.name, type: w.type, blocks: snapshotBlocks(w.blocks), note: '', changes: [], decided: false };
  await db.put('sessions', x);
  state.sessions.push(x);
  emit();
  return x;
}
export async function saveSession(x) {
  await db.put('sessions', x);
  const i = state.sessions.findIndex((y) => y.id === x.id);
  if (i >= 0) state.sessions[i] = x; else { state.sessions.push(x); state.sessions.sort((a, b) => a.ts - b.ts); }
  emit();
  return x;
}
export async function deleteSession(id) {
  const x = await db.trashItem('session', id);
  state.sessions = state.sessions.filter((y) => y.id !== id);
  emit();
  return x;
}
// What changed against the saved workout (shown on the Done page)
export function sessionChanges(x) {
  const w = workoutById(x.workoutId);
  if (!w) return [];
  const out = [];
  const nameOf = (b) => b.items.map((it) => (it.name || moveById(it.moveId)?.name || 'Move')).join(' + ');
  const live = x.blocks.filter((b) => !b.removed);
  const orig = new Map(w.blocks.map((b) => [b.id, b]));
  live.forEach((b) => {
    const o = orig.get(b.id);
    if (!o) { out.push(`Added ${nameOf(b)}`); return; }
    if (o.sets !== b.sets) out.push(`${nameOf(b)}: sets ${o.sets} → ${b.sets}`);
    if (o.rest !== b.rest) out.push(`${nameOf(b)}: rest ${o.rest} → ${b.rest} s`);
    if (o.after !== b.after) out.push(`${nameOf(b)}: rest after ${o.after} → ${b.after} s`);
    b.items.forEach((it, j) => {
      const oi = o.items[j];
      if (!oi || oi.moveId !== it.moveId) return;
      const nm = it.name;
      if (it.mode === 'time' ? oi.secs !== it.secs : oi.reps !== it.reps) out.push(`${nm}: ${it.mode === 'time' ? `${oi.secs} → ${it.secs} s` : `reps ${oi.reps} → ${it.reps}`}`);
      if ((oi.kg || 0) !== (it.kg || 0)) out.push(`${nm}: weight ${oi.kg ? '+' + oi.kg + ' kg' : '—'} → ${it.kg ? '+' + it.kg + ' kg' : '—'}`);
      if ((oi.tempo || '') !== (it.tempo || '')) out.push(`${nm}: tempo ${oi.tempo || '—'} → ${it.tempo || '—'}`);
    });
  });
  w.blocks.forEach((o) => { if (!live.some((b) => b.id === o.id)) out.push(`Removed ${o.items.map((it) => moveById(it.moveId)?.name || 'Move').join(' + ')}`); });
  const before = w.blocks.map((b) => b.id).filter((id) => live.some((b) => b.id === id));
  const after = live.map((b) => b.id).filter((id) => orig.has(id));
  if (before.join() !== after.join()) out.push('Changed the order of moves');
  return out;
}
// Copy the session's plan back into the workout ("Update the workout")
export async function applySessionToWorkout(x) {
  const w = workoutById(x.workoutId);
  if (!w) return null;
  const blocks = x.blocks.filter((b) => !b.removed).map((b) => ({
    id: b.id, sets: b.sets, rest: b.rest, after: b.after,
    items: b.items.map((it) => ({ moveId: it.moveId, reps: it.reps, secs: it.secs, tempo: it.tempo, kg: it.kg }))
  }));
  return saveWorkout({ ...w, blocks });
}
export function sessionStats(x) {
  const done = x.blocks.filter((b) => b.log.length);
  const moves = new Set();
  done.forEach((b) => b.items.forEach((it) => moves.add(it.moveId)));
  const sets = done.reduce((n, b) => n + b.log.length, 0);
  const min = Math.max(1, Math.round(((x.end || Date.now()) - x.ts) / 60000));
  return { moves: moves.size, sets, min };
}
export const sessionsOn = (key) => state.sessions.filter((x) => x.end && dayKey(x.ts) === key);
export const lastDone = (workoutId) => { const l = state.sessions.filter((x) => x.end && x.workoutId === workoutId); return l.length ? l[l.length - 1] : null; };
