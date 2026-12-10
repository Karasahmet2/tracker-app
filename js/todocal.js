// =========================================================
// To-do calendar (Update 11): month only. A day shows a dot per to-do
// due that day (or done on it), in its kind's colour; done ones are hollow.
// Unlike the other calendars, it goes into the future too.
// Tap a day to see its to-dos under the month, or add one for that day.
// Address: #/calendar/todo/month/2026-12-11 (that day is selected)
// =========================================================
import { TODO_KINDS, todosOn, todoById } from './state.js';
import { $, dayKey } from './ui.js';
import { shell, href, keyToDate, isKey, addDays, mondayOf, todayKey } from './calshell.js';
import { todoRow, tick, openTodoSheet } from './todo.js';

const WEEKDAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

export function mountTodoCalendar(view, params = []) {
  let key = params[1];
  if (!isKey(key)) key = todayKey();
  const draw = () => {
    const focus = keyToDate(key);
    const first = new Date(focus.getFullYear(), focus.getMonth(), 1);
    const days = new Date(focus.getFullYear(), focus.getMonth() + 1, 0).getDate();
    const today = todayKey();
    let open = 0, done = 0;
    for (let d = 1; d <= days; d++) {
      const k = dayKey(new Date(first.getFullYear(), first.getMonth(), d));
      todosOn(k).forEach((t) => { if (t.done || t.history.includes(k)) done++; else open++; });
    }
    view.innerHTML = shell('month', key, {
      habit: 'todo',
      legend: Object.values(TODO_KINDS).map((k) => `<span><i style="background:${k.color};border-radius:50%"></i>${k.name}</span>`).join('') + '<span><i class="hollow-i"></i>Done</span>',
      label: first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }),
      right: `${open} to do · ${done} done`,
      prevKey: dayKey(new Date(first.getFullYear(), first.getMonth() - 1, 1)),
      nextKey: dayKey(new Date(first.getFullYear(), first.getMonth() + 1, 1))
    });
    const start = mondayOf(first);
    const rows = Math.ceil(((first.getDay() + 6) % 7 + days) / 7);
    let cells = '';
    for (let i = 0; i < rows * 7; i++) {
      const date = addDays(start, i), k = dayKey(date);
      const list = todosOn(k);
      const late = k < today && list.some((t) => !t.done && !t.history.includes(k));
      const other = date.getMonth() !== first.getMonth();
      const cls = ['mcell', 'tcell', other && 'other', k === today && 'today', k === key && 'selected', late && 'late'].filter(Boolean).join(' ');
      const dots = list.slice(0, 6).map((t) => { const isDone = t.done || t.history.includes(k); return `<i class="${isDone ? 'hollow' : ''}" style="--k:${TODO_KINDS[t.kind].color}"></i>`; }).join('');
      const aria = `${date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}, ${list.length} to-do${list.length === 1 ? '' : 's'}`;
      cells += `<a class="${cls}" href="${href('month', k, 'todo')}" aria-label="${aria}" aria-current="${k === key ? 'date' : 'false'}" data-day="${k}"><span class="mnum">${date.getDate()}</span><span class="tdots">${dots}</span>${list.length > 6 ? `<span class="more">+${list.length - 6}</span>` : ''}</a>`;
    }
    const sel = todosOn(key);
    const selDate = keyToDate(key).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
    $('calBody').innerHTML = `
      <div class="mgrid weekdays">${WEEKDAYS.map((w) => `<span>${w}</span>`).join('')}</div>
      <div class="mgrid" id="monthGrid">${cells}</div>
      <div class="day-notes-head"><h2 id="selDay">${selDate}</h2><button class="link-btn" id="addForDay">+ Add a to-do</button></div>
      <ul class="todo-list cal" id="dayTodos">${sel.length ? sel.map((t) => todoRow(t.history.includes(key) ? { ...t, done: true, doneAt: keyToDate(key).getTime() + 43200000 } : t)).join('') : '<li class="empty">Nothing on this day.</li>'}</ul>`;
    $('addForDay').onclick = () => openTodoSheet(null, { due: key });
    $('dayTodos').onclick = (e) => {
      const tk = e.target.closest('[data-tick]');
      if (tk) { tick(tk.dataset.tick); return; }
      const o = e.target.closest('[data-open]');
      if (o) openTodoSheet(todoById(o.dataset.open));
    };
  };
  draw();
  return { update: draw, destroy() {} };
}
