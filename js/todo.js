// =========================================================
// To-do (Update 11): things you have to, want to and should do.
// Type in the box at the top and pick a kind; tap a to-do to give it
// a day, a repeat or a note. Tick it when it's done (Undo is there).
// Address: #/todo
// =========================================================
import { state, TODO_KINDS, TODO_KIND_IDS, todoById, addTodo, updateTodo, deleteTodo, toggleTodo, restoreTodo, restoreItem, setSetting } from './state.js';
import { $, esc, icons, dayKey, longDate, openSheet, closeSheet, showToast } from './ui.js';

let kindFilter = 'all';
let draft = '';
let showDone = false;

const todayK = () => dayKey(Date.now());
const keyAdd = (key, n) => { const [y, m, d] = key.split('-').map(Number); return dayKey(new Date(y, m - 1, d + n).getTime()); };
const keyDate = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };
export function dueLabel(key) {
  const t = todayK();
  if (key === t) return 'Today';
  if (key === keyAdd(t, 1)) return 'Tomorrow';
  if (key === keyAdd(t, -1)) return 'Yesterday';
  const d = keyDate(key);
  const days = Math.round((d - keyDate(t)) / 864e5);
  if (days > 1 && days < 7) return d.toLocaleDateString('en-GB', { weekday: 'long' });
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}
const kindDot = (k) => `<i class="kdot" style="background:${TODO_KINDS[k].color}"></i>`;

// one row: tick box, title, and a line with its kind, day, repeat and note
export function todoRow(t) {
  const overdue = !t.done && t.due && t.due < todayK();
  const bits = [`${kindDot(t.kind)}${TODO_KINDS[t.kind].name}`];
  if (t.due && !t.done) bits.push(`<span class="${overdue ? 'late' : ''}">${overdue ? 'Overdue · ' : ''}${dueLabel(t.due)}</span>`);
  if (t.done) bits.push(`Done ${dueLabel(dayKey(t.doneAt)).toLowerCase()}`);
  if (t.repeat) bits.push(`↻ ${t.repeat === 'daily' ? 'every day' : 'every ' + keyDate(t.due).toLocaleDateString('en-GB', { weekday: 'long' })}`);
  return `
    <li class="todo${t.done ? ' done' : ''}" data-todo="${t.id}" style="--k:${TODO_KINDS[t.kind].color}">
      <button class="todo-tick" data-tick="${t.id}" role="checkbox" aria-checked="${t.done}" aria-label="${t.done ? 'Not done' : 'Done'}: ${esc(t.title)}"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg></button>
      <button class="todo-body" data-open="${t.id}" aria-label="Edit ${esc(t.title)}">
        <span class="todo-title">${esc(t.title)}</span>
        <span class="todo-meta">${bits.join('<span class="sep">·</span>')}${t.note ? '<span class="sep">·</span><span class="has-note">note</span>' : ''}</span>
        ${t.note ? `<span class="todo-note">${esc(t.note.split('\n')[0].slice(0, 90))}</span>` : ''}
      </button>
    </li>`;
}

export async function tick(id) {
  const t = todoById(id);
  const before = await toggleTodo(id);
  if (!before) return;
  const now = todoById(id);
  const msg = before.repeat && !before.done ? `Done · next ${dueLabel(now.due).toLowerCase()}` : now.done ? 'Done' : 'Not done';
  showToast(`${msg}: ${t.title}`, { undo: () => restoreTodo(before) });
}

export function mountTodo(view) {
  view.innerHTML = `
    <header class="head">
      <div><div class="date">${esc(longDate())}</div><h1>To-do</h1></div>
      <div class="head-right"><a class="icon-btn" href="#/calendar/todo" id="calBtn" aria-label="To-do calendar">${icons.cal}</a><a class="icon-btn" href="#/settings" id="todoSettings" aria-label="Settings">${icons.sliders}</a></div>
    </header>
    <form class="quick todo-quick" id="todoQuick">
      <label for="todoIn" class="sr-only">New to-do</label>
      <input id="todoIn" type="text" maxlength="120" placeholder="What do you need to do?" value="${esc(draft)}" autocomplete="off" enterkeyhint="done">
      <div class="quick-row">
        <div class="kind-pick" id="quickKind" role="group" aria-label="Kind"></div>
        <button class="btn todo-add" id="todoAdd" type="submit">Add</button>
      </div>
    </form>
    <div class="note-filters" id="todoFilters"></div>
    <div id="todoList"></div>`;
  const inp = $('todoIn');
  inp.oninput = () => { draft = inp.value; };
  $('todoQuick').onsubmit = async (e) => {
    e.preventDefault();
    const title = inp.value.trim();
    if (!title) { inp.focus(); return; }
    const t = await addTodo({ title, kind: state.settings.todoKind || 'have' });
    draft = ''; inp.value = '';
    showToast(`Added: ${t.title}`, { action: { label: 'Add a day', fn: () => openTodoSheet(todoById(t.id)) } });
  };
  $('quickKind').onclick = (e) => { const b = e.target.closest('[data-kind]'); if (b) { setSetting('todoKind', b.dataset.kind); inp.focus(); } };
  $('todoFilters').onclick = (e) => { const b = e.target.closest('[data-filter]'); if (b) { kindFilter = b.dataset.filter; update(); } };
  $('todoList').onclick = (e) => {
    const tk = e.target.closest('[data-tick]');
    if (tk) { tick(tk.dataset.tick); return; }
    const o = e.target.closest('[data-open]');
    if (o) { openTodoSheet(todoById(o.dataset.open)); return; }
    if (e.target.closest('#doneToggle')) { showDone = !showDone; update(); }
  };
  update();
  return { update, destroy() {} };
}

function update() {
  if (!$('todoList')) return;
  const k = state.settings.todoKind || 'have';
  $('quickKind').innerHTML = TODO_KIND_IDS.map((id) =>
    `<button type="button" class="kchip-t${id === k ? ' on' : ''}" data-kind="${id}" aria-pressed="${id === k}" style="--k:${TODO_KINDS[id].color}">${kindDot(id)}${TODO_KINDS[id].name}</button>`).join('');
  const open = state.todos.filter((t) => !t.done);
  const counts = {}; open.forEach((t) => { counts[t.kind] = (counts[t.kind] || 0) + 1; });
  $('todoFilters').innerHTML = `<button class="chip-all ${kindFilter === 'all' ? 'on' : ''}" data-filter="all" aria-pressed="${kindFilter === 'all'}">All · ${open.length}</button>` +
    TODO_KIND_IDS.map((id) => `<button class="chip-kind ${kindFilter === id ? 'on' : ''}" data-filter="${id}" aria-pressed="${kindFilter === id}" style="--k:${TODO_KINDS[id].color}">${kindDot(id)}${TODO_KINDS[id].name} · ${counts[id] || 0}</button>`).join('');

  const mine = (t) => kindFilter === 'all' || t.kind === kindFilter;
  const today = todayK(), tomorrow = keyAdd(today, 1);
  const list = open.filter(mine);
  const byDue = (a, b) => (a.due || '').localeCompare(b.due || '') || a.ts - b.ts;
  const groups = [
    ['overdue', 'Overdue', list.filter((t) => t.due && t.due < today).sort(byDue)],
    ['today', 'Today', list.filter((t) => t.due === today).sort(byDue)],
    ['tomorrow', 'Tomorrow', list.filter((t) => t.due === tomorrow).sort(byDue)],
    ['later', 'Later', list.filter((t) => t.due && t.due > tomorrow).sort(byDue)],
    ['nodate', 'No day', list.filter((t) => !t.due).sort((a, b) => a.ts - b.ts)]
  ].filter((g) => g[2].length);
  const done = state.todos.filter((t) => t.done && mine(t)).sort((a, b) => b.doneAt - a.doneAt);
  $('todoList').innerHTML = (groups.length ? groups.map(([id, name, items]) => `
    <section class="todo-group ${id}" aria-label="${name}">
      <h2>${name} <span>${items.length}</span></h2>
      <ul class="todo-list">${items.map(todoRow).join('')}</ul>
    </section>`).join('') : `<p class="empty">${state.todos.length ? 'Nothing left to do here.' : 'Nothing to do yet. Add your first to-do above.'}</p>`) +
    (done.length ? `
    <section class="todo-group donegrp">
      <button class="done-toggle" id="doneToggle" aria-expanded="${showDone}">Done · ${done.length} <span>${showDone ? 'Hide' : 'Show'}</span></button>
      ${showDone ? `<ul class="todo-list">${done.slice(0, 50).map(todoRow).join('')}</ul>` : ''}
    </section>` : '');
}

// Add or change a to-do: title, kind, day, repeat, note
export function openTodoSheet(t, { due = null } = {}) {
  const isNew = !t;
  const d = t ? { ...t } : { title: '', kind: state.settings.todoKind || 'have', due, repeat: null, note: '' };
  const today = todayK();
  const quickDays = [['', 'No day'], [today, 'Today'], [keyAdd(today, 1), 'Tomorrow'], [keyAdd(today, 7), 'Next week']];
  openSheet(`
    <div class="sheet-head"><h2>${isNew ? 'New to-do' : 'To-do'}</h2><button class="icon-btn" data-close aria-label="Close">${icons.close}</button></div>
    <label class="fl">What<textarea id="tdTitle" class="text-in grow" rows="1" maxlength="120" placeholder="What do you need to do?">${esc(d.title)}</textarea></label>
    <div class="fl"><span>Kind</span><div class="seg3" id="tdKind" role="group" aria-label="Kind"></div></div>
    <div class="fl"><span>Day</span><div class="pills" id="tdDays"></div>
      <input id="tdDate" class="text-in" type="date" aria-label="Pick a day" value="${d.due || ''}"></div>
    <div class="fl"><span>Repeat</span><div class="seg3" id="tdRepeat" role="group" aria-label="Repeat"></div><small class="hint" id="tdRepeatHint"></small></div>
    <label class="fl">Note<textarea id="tdNote" class="text-in grow" rows="3" maxlength="2000" placeholder="Anything to remember about it">${esc(d.note)}</textarea></label>
    <div class="btn-row">${isNew ? '<button class="btn" data-close>Cancel</button>' : '<button class="btn danger-fill" id="tdDelete">Delete</button>'}<button class="btn primary todo-save" id="tdSave">${isNew ? 'Add to-do' : 'Save'}</button></div>`, {
    label: isNew ? 'New to-do' : 'Edit to-do',
    onMount: (sheet) => {
      const grow = (el) => { el.style.height = 'auto'; el.style.height = el.scrollHeight + 2 + 'px'; };
      sheet.querySelectorAll('textarea.grow').forEach((el) => { grow(el); el.addEventListener('input', () => grow(el)); });
      const sync = () => {
        $('tdKind').innerHTML = TODO_KIND_IDS.map((id) => `<button type="button" class="${d.kind === id ? 'on' : ''}" data-kind="${id}" aria-pressed="${d.kind === id}" style="--k:${TODO_KINDS[id].color}">${kindDot(id)}${TODO_KINDS[id].name}</button>`).join('');
        $('tdDays').innerHTML = quickDays.map(([v, n]) => `<button type="button" class="pill${(d.due || '') === v ? ' on' : ''}" data-day="${v}" aria-pressed="${(d.due || '') === v}">${n}</button>`).join('');
        $('tdDate').value = d.due || '';
        $('tdRepeat').innerHTML = [['', 'Once'], ['daily', 'Every day'], ['weekly', 'Every week']].map(([v, n]) =>
          `<button type="button" class="${(d.repeat || '') === v ? 'on' : ''}" data-rep="${v}" aria-pressed="${(d.repeat || '') === v}">${n}</button>`).join('');
        $('tdRepeatHint').textContent = d.repeat === 'weekly' ? `Every ${keyDate(d.due || today).toLocaleDateString('en-GB', { weekday: 'long' })}. Ticking it moves it to next week.`
          : d.repeat === 'daily' ? 'Ticking it moves it to the next day.' : '';
      };
      $('tdKind').onclick = (e) => { const b = e.target.closest('[data-kind]'); if (b) { d.kind = b.dataset.kind; sync(); } };
      $('tdDays').onclick = (e) => { const b = e.target.closest('[data-day]'); if (b) { d.due = b.dataset.day || null; if (!d.due) d.repeat = null; sync(); } };
      $('tdDate').onchange = () => { d.due = $('tdDate').value || null; if (!d.due) d.repeat = null; sync(); };
      $('tdRepeat').onclick = (e) => { const b = e.target.closest('[data-rep]'); if (b) { d.repeat = b.dataset.rep || null; if (d.repeat && !d.due) d.due = today; sync(); } };
      $('tdSave').onclick = async () => {
        d.title = $('tdTitle').value.trim();
        if (!d.title) { showToast('Write what the to-do is'); $('tdTitle').focus(); return; }
        d.note = $('tdNote').value;
        closeSheet();
        if (isNew) { const n = await addTodo(d); draft = ''; showToast(`Added: ${n.title}`); }
        else { await updateTodo(t.id, d); showToast('Saved'); }
      };
      if ($('tdDelete')) $('tdDelete').onclick = async () => {
        closeSheet();
        await deleteTodo(t.id);
        showToast(`Deleted: ${t.title}`, { undo: () => restoreItem(t.id) });
      };
      sync();
      if (isNew) $('tdTitle').focus();
    }
  });
}
