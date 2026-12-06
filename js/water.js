// =========================================================
// Water: the Today page (bottles, 24-hour line, cups) and
// the Today's log page.
// =========================================================
import {
  state, addDrink, deleteDrink, undoAdd, restoreDrink, updateDrink, setSetting, drinksOn, goalFor,
  allDrinksOn, otherSummary, isWater, drinkLook, isDarkColor, visibleTypes, typeById, addDrinkType,
  updateDrinkType, OTHER_COLOR, DRINK_COLORS
} from './state.js';
import {
  $, esc, icons, pad, hhmm, minutesOf, dayKey, fmtMl, fmtL, longDate,
  openSheet, closeSheet, showToast, showBanner, goBack
} from './ui.js';
import { openSettings, openBackup } from './settings.js';
import { backupDue } from './safety.js';

// The 24-hour line is as tall as the screen allows, so twigs are placed in % of it.
const pctOfDay = (ts) => (minutesOf(ts) / 1440 * 100).toFixed(2) + '%';
const POUR_MS = 1900;         // whole pour animation
const COMMIT_MS = 450;        // when the drink is saved during the pour

let busy = false;             // true while a pour is playing
let lastAddedId = null;       // the newest branch grows in once
let selType = 'water';        // Update 9: which drink the cup buttons add
let logFilter = 'all';        // log page: all | water | other

const cupIconSize = (ml) => ml <= 200 ? 18 : ml <= 350 ? 22 : ml <= 600 ? 26 : 30;
const WAVE = (fill, top, h, cls = '') =>
  `<svg class="wave ${cls}" aria-hidden="true" viewBox="0 0 320 20" preserveAspectRatio="none" style="top:${top}px;height:${h}px"><path d="M0 10 Q20 2 40 10 T80 10 T120 10 T160 10 T200 10 T240 10 T280 10 T320 10 V20 H0Z" style="fill:${fill}"/></svg>`;

// ---------- Update 9: drink looks ----------
// a little round mark in the drink's colour (dark colours get a light rim)
export const dot = (color, cls = 'dot') => `<i class="${cls}${isDarkColor(color) ? ' dark' : ''}" style="background:${color}"></i>`;
// the icon colour for a drink: dark drinks use a lighter shade so the line shows
const inkOf = (color) => (isDarkColor(color) ? 'var(--dark-ink)' : color);
export const drinkIcon = (d, size = 20, bonus = false) =>
  isWater(d) ? icons.cup(size, bonus ? 'var(--bonus-text)' : 'var(--water-light)') : icons.cup(size, inkOf(drinkLook(d).color));
const sizesOf = (type) => (type === 'water' ? state.settings.cups.map((ml) => ({ ml, label: '' })) : (typeById(type)?.sizes || []));
const typeName = (type) => (type === 'water' ? 'water' : (typeById(type)?.name || 'Other').toLowerCase());
// chip row: Water · Tea · Coffee · Cola · (your own) · + Other
export function typeChips(sel, { withOther = true, extra = null } = {}) {
  const types = [{ id: 'water', name: 'Water', color: 'var(--water)' }, ...visibleTypes()];
  if (extra && !types.some((t) => t.id === extra.id)) types.push(extra);
  return types.map((t) => {
    const on = t.id === sel;
    return `<button class="kchip${on ? ' on' : ''}${isDarkColor(t.color) ? ' dark' : ''}" data-type="${esc(t.id)}" aria-pressed="${on}" style="--k:${t.color}">${dot(t.color)}${esc(t.name)}</button>`;
  }).join('') + (withOther ? `<button class="kchip add" id="otherChip" aria-label="Add another drink">+ Other</button>` : '');
}

// =========================================================
// Today page
// =========================================================
export function mountToday(view) {
  view.innerHTML = `
    <header class="head">
      <div><div class="date" id="dateLabel"></div><h1>Water</h1></div>
      <div class="head-right">
        <button class="icon-btn backup-btn" id="backupBtn" aria-label="Back up your data">${icons.backup}<i class="due-dot hidden" id="backupDot"></i></button>
        <a class="icon-btn" href="#/calendar" id="calBtn" aria-label="Water calendar">${icons.cal}</a>
        <button class="icon-btn" id="settingsBtn" aria-label="Settings">${icons.sliders}</button>
      </div>
    </header>

    <section class="stage" aria-label="Today's progress">
      <div class="timeline" id="timeline" role="img" aria-label="Today's drinks along a 24-hour line"></div>

      <div class="bottle-wrap big" id="bigWrap">
        <div class="pour-layer" id="pourLayer" aria-hidden="true"></div>
        <div class="cap" id="bigCap"></div>
        <div class="neck"></div>
        <div class="body">
          <div class="fill" id="bigFill">${WAVE('var(--water)', -13, 14, 'back')}${WAVE('var(--water)', -10, 11)}<div class="shine"></div></div>
          <div class="tick" style="bottom:25%;width:16px"></div>
          <div class="tick" style="bottom:50%;width:24px"></div>
          <div class="tick" style="bottom:75%;width:16px"></div>
        </div>
      </div>

      <div class="bonus-col locked" id="bonusCol">
        <div class="bottle-wrap bonus">
          <div class="cap" id="bonusCap"></div>
          <div class="neck"></div>
          <div class="body"><div class="fill" id="bonusFill">${WAVE('var(--water)', -7, 8)}</div></div>
        </div>
        <div class="bonus-text"><b>Bonus</b><span id="bonusCaption"></span></div>
      </div>
    </section>

    <section class="amount" aria-live="polite">
      <div class="row"><span class="big-num" id="totalNum">0.00</span><span class="of" id="goalOf"></span></div>
      <span class="sub" id="remaining"></span>
    </section>

    <section class="cups">
      <div class="kind-chips" id="kindChips" role="group" aria-label="What are you drinking?"></div>
      <div class="cup-grid" id="cupGrid"></div>
      <button class="custom-btn" id="customBtn">${icons.plus} Custom amount</button>
    </section>

    <a class="log-link" href="#/water/log" id="logLink">
      <div class="ll-top"><b>Today's log</b><span id="logSummary"></span></div>
      <div class="other-strip hidden" id="otherStrip" aria-label="Other drinks today, not in the bottle">
        <div class="os-legend"><span id="otherLegend"></span><b id="otherTotal"></b></div>
      </div>
    </a>`;

  $('settingsBtn').onclick = openSettings;
  $('backupBtn').onclick = openBackup;
  $('customBtn').onclick = () => (selType === 'water' ? openCustom() : openTypeCustom(selType));
  $('cupGrid').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-ml]');
    if (!b) return;
    if (selType === 'water') requestAdd(Number(b.dataset.ml)); else addTypeNow(selType, Number(b.dataset.ml));
  });
  $('kindChips').addEventListener('click', (ev) => {
    if (ev.target.closest('#otherChip')) { openOtherSheet(); return; }
    const b = ev.target.closest('[data-type]');
    if (b) { selType = b.dataset.type; update(); }
  });

  const timer = setInterval(() => { if (!busy) drawTimeline(); }, 30000);
  update();
  return { update, destroy: () => clearInterval(timer) };
}

function update() {
  if (!$('bigWrap')) return;
  const { cups } = state.settings;
  const { goal, bonus: bonusSize } = goalFor();
  const list = drinksOn();
  const total = list.reduce((s, d) => s + d.ml, 0);
  const reached = total >= goal;
  const bonus = Math.max(0, total - goal);

  $('dateLabel').textContent = longDate();
  const due = backupDue();
  $('backupDot').classList.toggle('hidden', !due);
  $('backupBtn').setAttribute('aria-label', due ? 'Back up your data (a backup is due)' : 'Back up your data');

  $('bigFill').style.height = (Math.min(total, goal) / goal * 100).toFixed(1) + '%';
  $('bigWrap').classList.toggle('full', reached);
  $('bonusFill').style.height = (Math.min(bonus, bonusSize) / bonusSize * 100).toFixed(1) + '%';
  $('bonusCol').classList.toggle('open', reached);
  $('bonusCol').classList.toggle('locked', !reached);
  $('bonusCaption').textContent = !reached ? `Unlocks at ${fmtMl(goal)}`
    : bonus > bonusSize ? `+${fmtMl(bonus)} extra` : `${bonus} / ${bonusSize} ml`;

  $('totalNum').textContent = fmtL(total);
  $('goalOf').textContent = '/ ' + fmtMl(goal);
  const pct = Math.round(total / goal * 100);
  $('remaining').textContent = reached ? `Goal reached · ${pct}%` : `${goal - total} ml to go · ${pct}%`;

  if (selType !== 'water' && !visibleTypes().some((t) => t.id === selType)) selType = 'water';
  $('kindChips').innerHTML = typeChips(selType);
  if (selType === 'water') {
    $('cupGrid').innerHTML = cups.map((ml) =>
      `<button class="cup" data-ml="${ml}" aria-label="Add ${fmtMl(ml)}" ${busy ? 'disabled' : ''}>${icons.cup(cupIconSize(ml))}<span>${fmtMl(ml)}</span></button>`).join('');
  } else {
    const t = typeById(selType);
    $('cupGrid').innerHTML = t.sizes.map((z) =>
      `<button class="cup typed" data-ml="${z.ml}" aria-label="Add ${esc(t.name)} ${z.label ? esc(z.label) + ' ' : ''}${fmtMl(z.ml)}" ${busy ? 'disabled' : ''}>${icons.cup(cupIconSize(z.ml), inkOf(t.color))}<span>${z.label ? esc(z.label) : fmtMl(z.ml)}</span>${z.label ? `<small>${fmtMl(z.ml)}</small>` : ''}</button>`).join('')
      || `<p class="cup-empty">No sizes yet — use Custom amount, or add sizes in Settings.</p>`;
  }
  $('customBtn').disabled = busy;

  const all = allDrinksOn();
  $('logSummary').textContent = all.length
    ? `${all.length} drink${all.length > 1 ? 's' : ''} · last at ${hhmm(all[all.length - 1].ts)} ›`
    : 'No drinks yet ›';
  drawOtherStrip(otherSummary(dayKey(Date.now())));

  drawTimeline(all);
}

// "Other drinks today · not in the bottle": a coloured bar and counts
function drawOtherStrip(groups) {
  $('otherStrip').classList.toggle('hidden', !groups.length);
  document.querySelector('.stage')?.classList.toggle('squeeze', groups.length > 0);   // make room for the strip
  if (!groups.length) return;
  const total = groups.reduce((s, g) => s + g.ml, 0);
  $('otherLegend').innerHTML = groups.map((g) => `<span>${dot(g.color)}${g.count} ${esc(g.name.toLowerCase())}</span>`).join('');
  $('otherTotal').textContent = `+${fmtL(total)} L other`;
}

// Tea, coffee, … go straight in (no pour, no bottle change), with Undo
async function addTypeNow(type, ml) {
  const d = await addDrink(ml, Date.now(), type);
  lastAddedId = d.id;
  update();
  showToast(`Added ${typeName(type)} · ${fmtMl(ml)}`, { undo: () => undoAdd(d.id) });
}

function openTypeCustom(type) {
  const t = typeById(type);
  if (!t) return;
  openSheet(`
    <div class="sheet-head"><h2>${esc(t.name)} · custom amount</h2><button class="icon-btn" data-close aria-label="Close">${icons.close}</button></div>
    <div class="stepper">
      <button id="minus" aria-label="Decrease by 10 ml">−10</button>
      <div class="mid"><label for="amt">Amount</label><div class="val"><input id="amt" type="number" inputmode="numeric" min="10" max="3000" step="10" value="${t.sizes[0]?.ml || 200}"><span class="unit">ml</span></div></div>
      <button id="plus" aria-label="Increase by 10 ml">+10</button>
    </div>
    <label class="check"><input type="checkbox" id="saveSize"><span><b>Save as a ${esc(t.name.toLowerCase())} size</b><small>Shows as a button next time</small></span></label>
    <p class="hint">Not counted toward your water goal.</p>
    <button class="btn primary" id="addCustom">Add</button>`, {
    label: t.name + ' custom amount',
    onMount: () => {
      const amt = $('amt');
      const val = () => Math.max(10, Math.min(3000, Math.round(Number(amt.value) || 0)));
      const sync = () => { $('addCustom').textContent = `Add ${t.name.toLowerCase()} · ${fmtMl(val())}`; };
      $('minus').onclick = () => { amt.value = Math.max(10, val() - 10); sync(); };
      $('plus').onclick = () => { amt.value = Math.min(3000, val() + 10); sync(); };
      amt.oninput = sync;
      $('addCustom').onclick = async () => {
        const v = val();
        if ($('saveSize').checked && !t.sizes.some((z) => z.ml === v)) await updateDrinkType(t.id, { sizes: [...t.sizes, { ml: v, label: '' }] });
        closeSheet();
        addTypeNow(t.id, v);
      };
      sync();
    }
  });
}

// "+ Other": a drink that isn't in the list yet (ayran, juice, …)
const SUGGEST = ['Ayran', 'Juice', 'Milk', 'Soda', 'Lemonade', 'Energy drink'];
export function openOtherSheet() {
  const taken = new Set(visibleTypes().map((t) => t.name.toLowerCase()));
  const sugg = SUGGEST.filter((n) => !taken.has(n.toLowerCase()));
  let name = '', color = OTHER_COLOR, ml = 250;
  openSheet(`
    <div class="sheet-head"><div><h2>Another drink</h2><span class="sheet-sub">Not counted toward your water goal</span></div><button class="icon-btn" data-close aria-label="Close">${icons.close}</button></div>
    <div class="group"><span>What is it?</span>
      <div class="pills" id="otherSugg">${sugg.map((n) => `<button class="pill" data-name="${esc(n)}" aria-pressed="false">${esc(n)}</button>`).join('')}</div>
      <input class="text-in" id="otherName" type="text" maxlength="30" placeholder="or type a name…" aria-label="Drink name" autocomplete="off">
    </div>
    <div class="group"><span>Colour</span>
      <div class="swatches big" id="otherColors">${DRINK_COLORS.map((c) => `<button type="button" class="swatch-dot${isDarkColor(c) ? ' dark' : ''}" data-color="${c}" style="background:${c}" aria-label="Colour ${c}" aria-pressed="false"></button>`).join('')}</div>
    </div>
    <div class="group"><span>How much?</span>
      <div class="amt-grid" id="otherAmts">${[200, 250, 330].map((v) => `<button data-ml="${v}" aria-pressed="false">${v} ml</button>`).join('')}
        <input id="otherMl" type="number" inputmode="numeric" min="10" max="3000" step="10" placeholder="ml…" aria-label="Other amount in ml"></div>
    </div>
    <label class="check"><input type="checkbox" id="keepType" checked><span><b id="keepLabel">Keep as a button</b><small>Shows next to your other drinks. Change it in Settings.</small></span></label>
    <button class="btn primary" id="addOther" disabled>Pick or type a name</button>`, {
    label: 'Add another drink',
    onMount: (sheet) => {
      const sync = () => {
        sheet.querySelectorAll('[data-name]').forEach((b) => { const on = b.dataset.name === name; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
        sheet.querySelectorAll('[data-color]').forEach((b) => { const on = b.dataset.color === color; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
        sheet.querySelectorAll('#otherAmts [data-ml]').forEach((b) => { const on = Number(b.dataset.ml) === ml && !$('otherMl').value; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
        $('keepLabel').textContent = name ? `Keep ${name} as a button` : 'Keep as a button';
        $('addOther').disabled = !name;
        $('addOther').textContent = name ? `Add ${name.toLowerCase()} · ${fmtMl(ml)}` : 'Pick or type a name';
      };
      sheet.querySelectorAll('[data-name]').forEach((b) => { b.onclick = () => { name = b.dataset.name; $('otherName').value = ''; sync(); }; });
      $('otherName').oninput = () => { name = $('otherName').value.trim().slice(0, 30); sync(); };
      sheet.querySelectorAll('[data-color]').forEach((b) => { b.onclick = () => { color = b.dataset.color; sync(); }; });
      sheet.querySelectorAll('#otherAmts [data-ml]').forEach((b) => { b.onclick = () => { ml = Number(b.dataset.ml); $('otherMl').value = ''; sync(); }; });
      $('otherMl').oninput = () => { const v = Math.round(Number($('otherMl').value) || 0); if (v >= 10 && v <= 3000) ml = v; sync(); };
      $('addOther').onclick = async () => {
        if (!name) return;
        const existing = visibleTypes().find((t) => t.name.toLowerCase() === name.toLowerCase());
        closeSheet();
        if (existing) { selType = existing.id; addTypeNow(existing.id, ml); return; }
        if ($('keepType').checked) {
          const t = await addDrinkType({ name, color, sizes: [{ ml, label: '' }] });
          selType = t.id;
          addTypeNow(t.id, ml);
        } else {
          const d = await addDrink(ml, Date.now(), 'other', { name, color });
          lastAddedId = d.id;
          update();
          showToast(`Added ${name.toLowerCase()} · ${fmtMl(ml)}`, { undo: () => undoAdd(d.id) });
        }
      };
      sync();
    }
  });
}

// ---------- 24-hour line ----------
// Shared with the calendar's Day page. `now` adds the moving "now" dot.
export function timelineHTML(list, { now = true, growId = null, key } = {}) {
  const goal = goalFor(key || (list[0] ? dayKey(list[0].ts) : undefined)).goal;
  let run = 0;
  const branches = list.map((d) => {
    let color, dark = false;
    if (isWater(d)) { const before = run; run += d.ml; color = before >= goal ? 'var(--bonus)' : 'var(--water)'; }
    else { color = drinkLook(d).color; dark = isDarkColor(color); }
    const w = Math.max(8, Math.round(Math.min(d.ml, 1500) / 1000 * 36));
    return `<div class="branch${isWater(d) ? '' : ' other'}" data-branch="${d.id}" data-type="${esc(d.type || 'water')}" style="top:${pctOfDay(d.ts)}"><div class="twig ${d.id === growId ? 'grow' : ''}${dark ? ' dark' : ''}" style="width:${w}px;background:${color}"><div class="leaf"></div></div></div>`;
  }).join('');
  const hours = [0, 6, 12, 18, 24].map((h) =>
    `<div class="hour" style="top:${(h / 24 * 100).toFixed(2)}%"><span>${pad(h)}</span><span></span></div>`).join('');
  const nowTop = pctOfDay(Date.now());
  return `<div class="axis"></div>` +
    `<div class="past" style="height:${now ? nowTop : '100%'}"></div>` +
    hours + branches +
    (now ? `<div class="now-dot" style="top:${nowTop}"></div><span class="now-label" style="top:${nowTop}">now</span>` : '');
}

function drawTimeline(list = allDrinksOn()) {
  const el = $('timeline');
  if (!el) return;
  el.innerHTML = timelineHTML(list, { growId: lastAddedId });
  lastAddedId = null;
}

// =========================================================
// Adding water
// =========================================================
function requestAdd(ml) {
  if (busy) return;
  if (state.settings.ask) openConfirm(ml); else pourAndAdd(ml);
}

function pourAndAdd(ml) {
  if (busy) return;
  const goal = goalFor().goal;
  const before = drinksOn().reduce((s, d) => s + d.ml, 0);
  busy = true; update();
  playPour(before, ml);
  setTimeout(async () => {
    const d = await addDrink(ml);
    lastAddedId = d.id;
    update();
    showToast(`Added ${fmtMl(ml)}`, { undo: () => undoAdd(d.id) });
    if (before < goal && before + ml >= goal) showBanner('Goal reached!', 'Bonus bottle unlocked — keep going.');
  }, COMMIT_MS);
  setTimeout(() => { busy = false; update(); }, POUR_MS);
}

function openConfirm(ml) {
  const goal = goalFor().goal;
  const total = drinksOn().reduce((s, d) => s + d.ml, 0), after = total + ml;
  let note;
  if (total < goal && after >= goal) note = after > goal ? `This fills your bottle — ${after - goal} ml goes to the bonus bottle.` : 'This fills your bottle!';
  else if (total >= goal) note = `Goes into your bonus bottle · ${fmtL(after)} L today`;
  else note = `You'll be at ${fmtL(after)} of ${fmtMl(goal)}`;
  openSheet(`
    <div class="confirm-body">
      <div class="ico">${icons.cup(28)}</div>
      <div><h2>Add ${fmtMl(ml)}?</h2><p>${esc(note)}</p></div>
    </div>
    <div class="btn-row">
      <button class="btn" data-close>Cancel</button>
      <button class="btn primary" id="confirmYes">Yes, add it</button>
    </div>`, {
    label: 'Confirm drink',
    onMount: () => {
      $('confirmYes').focus();
      $('confirmYes').onclick = () => { closeSheet(); pourAndAdd(ml); };
    }
  });
}

function openCustom() {
  const s = state.settings;
  const start = s.recent[0] || 250;
  const pills = s.recent.slice(0, 4).map((ml) => `<button class="pill" data-pick="${ml}">${fmtMl(ml)}</button>`).join('');
  openSheet(`
    <div class="sheet-head"><h2>Custom amount</h2><button class="icon-btn" data-close aria-label="Close">${icons.close}</button></div>
    <div class="stepper">
      <button id="minus" aria-label="Decrease by 50 ml">−50</button>
      <div class="mid">
        <label for="amt">Amount</label>
        <div class="val"><input id="amt" type="number" inputmode="numeric" min="10" max="3000" step="10" value="${start}"><span class="unit">ml</span></div>
      </div>
      <button id="plus" aria-label="Increase by 50 ml">+50</button>
    </div>
    ${pills ? `<div class="group"><span>Recent</span><div class="pills">${pills}</div></div>` : ''}
    <label class="check"><input type="checkbox" id="saveCup"><span><b>Save as a cup button</b><small id="saveNote"></small></span></label>
    <button class="btn primary" id="addCustom"></button>`, {
    label: 'Custom amount',
    onMount: (sheet) => {
      const amt = $('amt');
      const val = () => Math.max(10, Math.min(3000, Math.round(Number(amt.value) || 0)));
      const sync = () => {
        const v = val();
        $('addCustom').textContent = `Add ${fmtMl(v)}`;
        $('saveNote').textContent = `Adds ${fmtMl(v)} next to your other cups`;
      };
      $('minus').onclick = () => { amt.value = Math.max(10, val() - 50); sync(); };
      $('plus').onclick = () => { amt.value = Math.min(3000, val() + 50); sync(); };
      amt.oninput = sync;
      sheet.querySelectorAll('[data-pick]').forEach((b) => { b.onclick = () => { amt.value = b.dataset.pick; sync(); }; });
      $('addCustom').onclick = async () => {
        const v = val();
        await setSetting('recent', [v, ...s.recent.filter((x) => x !== v)].slice(0, 6));
        if ($('saveCup').checked && !s.cups.includes(v)) await setSetting('cups', [...s.cups, v].sort((a, b) => a - b));
        closeSheet();
        pourAndAdd(v);
      };
      sync();
    }
  });
}

// ---------- pour animation ----------
function playPour(before, ml) {
  const layer = $('pourLayer');
  if (!layer) return;
  layer.innerHTML = '';
  const goal = goalFor().goal;
  const body = $('bigWrap').querySelector('.body');
  const surface = body.offsetTop + body.clientHeight * (1 - Math.min(before, goal) / goal);   // water line inside the big bottle
  const overflow = before + ml > goal;
  const anim = (el, frames, opts) => el.animate(frames, { duration: 1700, easing: 'ease-in-out', fill: 'forwards', ...opts });

  const cup = document.createElement('div');
  cup.className = 'pour-cup';
  cup.innerHTML = `<svg width="46" height="54" viewBox="0 0 46 54"><path d="M5 4h36l-4 44a3 3 0 0 1-3 2.6H12a3 3 0 0 1-3-2.6z" style="fill:var(--tint);stroke:var(--water-light)" stroke-width="3" stroke-linejoin="round"/><path d="M9.6 22h26.8l-2.4 26H12z" style="fill:var(--water)"/></svg>`;
  layer.appendChild(cup);
  anim(cup, [
    { transform: 'translateY(-24px) rotate(0)', opacity: 0, offset: 0 },
    { transform: 'translateY(0) rotate(0)', opacity: 1, offset: .15 },
    { transform: 'rotate(-118deg)', opacity: 1, offset: .35 },
    { transform: 'rotate(-118deg)', opacity: 1, offset: .72 },
    { transform: 'rotate(0)', opacity: 1, offset: .92 },
    { transform: 'rotate(0)', opacity: 0, offset: 1 }
  ]);

  const stream = document.createElement('div');
  stream.className = 'stream';
  stream.style.height = Math.max(60, surface + 28) + 'px';
  layer.appendChild(stream);
  anim(stream, [
    { transform: 'scaleY(0)', opacity: 1, offset: 0 },
    { transform: 'scaleY(0)', opacity: 1, offset: .3 },
    { transform: 'scaleY(1)', opacity: 1, offset: .46 },
    { transform: 'scaleY(1)', opacity: 1, offset: .7 },
    { transform: 'translateY(60px) scaleY(.4)', opacity: 0, offset: .84 },
    { transform: 'translateY(60px) scaleY(.4)', opacity: 0, offset: 1 }
  ]);

  if (before < goal) {
    const splash = document.createElement('div');
    splash.className = 'splash';
    splash.style.top = (surface - 10) + 'px';
    layer.appendChild(splash);
    anim(splash, [
      { transform: 'scale(.3)', opacity: 0, offset: 0 },
      { transform: 'scale(.3)', opacity: 0, offset: .42 },
      { transform: 'scale(.9)', opacity: .9, offset: .55 },
      { transform: 'scale(1.6)', opacity: 0, offset: .8 },
      { transform: 'scale(1.6)', opacity: 0, offset: 1 }
    ], { easing: 'ease-out' });
  }

  $('bigCap').style.transform = 'translate(-58px, 6px) rotate(-28deg)';
  if (overflow) {
    $('bonusCap').style.transform = 'translate(30px, 8px) rotate(30deg)';
    const wrap = $('bigWrap').getBoundingClientRect();
    const b = $('bonusCap').getBoundingClientRect();
    const sx = $('bigWrap').clientWidth / 2, sy = 26;
    const ex = b.left + b.width / 2 - wrap.left, ey = b.top - wrap.top + 6;
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'arc-svg');
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', `M${sx} ${sy} C ${sx + (ex - sx) * .25} ${sy - 60}, ${ex - (ex - sx) * .1} ${sy - 40}, ${ex} ${ey}`);
    path.setAttribute('fill', 'none');
    path.style.stroke = 'var(--water)';
    path.setAttribute('stroke-width', '7');
    path.setAttribute('stroke-linecap', 'round');
    svg.appendChild(path);
    layer.appendChild(svg);
    const L = path.getTotalLength ? path.getTotalLength() : 300;
    path.style.strokeDasharray = `60 ${L + 60}`;
    path.style.strokeDashoffset = '60';
    path.animate([{ strokeDashoffset: 60 }, { strokeDashoffset: -L }],
      { duration: 1100, delay: 750, easing: 'ease-in', fill: 'forwards' });
  }

  setTimeout(() => {
    if ($('bigCap')) $('bigCap').style.transform = '';
    if ($('bonusCap')) $('bonusCap').style.transform = '';
  }, 1650);
  setTimeout(() => { if ($('pourLayer')) $('pourLayer').innerHTML = ''; }, POUR_MS);
}

// =========================================================
// Log page — today's (#/water/log) or any past day's (#/water/log/2026-11-17).
// Tap a drink to change its amount or time; add drinks you forgot.
// =========================================================
const keyDate = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };
const tsFor = (key, hhmmStr) => { const [h, m] = hhmmStr.split(':').map(Number); const d = keyDate(key); d.setHours(h, m, 0, 0); return d.getTime(); };

export function mountLog(view, params = []) {
  const today = dayKey(Date.now());
  let key = params[0];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key || '') || key > today) key = today;
  const isToday = key === today;
  const title = isToday ? "Today's log" : 'Log · ' + keyDate(key).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

  view.innerHTML = `
    <header class="log-head">
      <a class="icon-btn" href="${isToday ? '#/water' : '#/calendar/day/' + key}" id="logBack" aria-label="${isToday ? 'Back to today' : 'Back to the calendar'}">${icons.back}</a>
      <div><h1 id="logTitle">${esc(title)}</h1><span id="logDate"></span></div>
    </header>
    <div class="card">
      <div class="top"><div><b id="logTotal"></b><small id="logGoal"></small></div><span id="logCount"></span></div>
      <div class="os-legend log-other hidden" id="logOther"></div>
      <div>
        <div class="bars" id="bars" role="img" aria-label="Water by hour"></div>
        <div class="bars-x"><span>00</span><span>06</span><span>12</span><span>18</span><span>24</span></div>
      </div>
    </div>
    <button class="custom-btn add-past" id="addPast">${icons.plus} Add a drink${isToday ? '' : ' to this day'}</button>
    <div class="list-filter" id="logFilter" role="group" aria-label="Show"></div>
    <ul class="entries" id="entries"></ul>
    <p class="foot-note">Tap a drink to change it. ${isToday ? 'The day resets at midnight. ' : 'Changes here only affect this day. '}Deleted drinks stay in Settings → Trash for 30 days.</p>`;

  $('logBack').onclick = (e) => { e.preventDefault(); goBack(isToday ? '/water' : '/calendar/day/' + key); };
  $('addPast').onclick = () => openAddDrinkSheet(key);
  $('logFilter').onclick = (ev) => { const b = ev.target.closest('[data-filter]'); if (b) { logFilter = b.dataset.filter; updateLog(key); } };
  $('entries').addEventListener('click', async (ev) => {
    const del = ev.target.closest('[data-del]');
    if (del) {
      const d = await deleteDrink(del.dataset.del);
      if (d) showToast(`Deleted ${isWater(d) ? '' : drinkLook(d).name.toLowerCase() + ' '}${fmtMl(d.ml)} · ${hhmm(d.ts)}`, { undo: () => restoreDrink(d.id) });
      return;
    }
    const row = ev.target.closest('[data-entry]');
    if (row) openDrinkSheet(key, state.drinks.find((x) => x.id === row.dataset.entry));
  });
  const update = () => updateLog(key);
  update();
  return { update, destroy() {} };
}

function updateLog(key) {
  if (!$('entries')) return;
  const { goal } = goalFor(key);
  const list = drinksOn(key);                 // water: fills the bottle
  const all = allDrinksOn(key);              // everything you drank
  const total = list.reduce((s, d) => s + d.ml, 0);
  const other = all.length - list.length ? all.filter((d) => !isWater(d)).reduce((s, d) => s + d.ml, 0) : 0;
  $('logDate').textContent = longDate(keyDate(key));
  $('logTotal').textContent = fmtL(total) + ' L';
  $('logGoal').textContent = 'of ' + fmtMl(goal) + (other ? ' water' : '');
  const groups = other ? otherSummary(key) : [];
  $('logOther').classList.toggle('hidden', !other);
  $('logOther').innerHTML = other ? `<span>${groups.map((g) => `<span>${dot(g.color)}${g.count} ${esc(g.name.toLowerCase())}</span>`).join('')}</span><b>+${fmtL(other)} L other</b>` : '';
  $('logCount').textContent = `${all.length} drink${all.length === 1 ? '' : 's'}`;
  $('logFilter').innerHTML = all.length > list.length && list.length
    ? [['all', 'All'], ['water', 'Water'], ['other', 'Other']].map(([v, n]) => `<button data-filter="${v}" aria-pressed="${logFilter === v}" class="${logFilter === v ? 'on' : ''}">${n}</button>`).join('') : '';
  const show = $('logFilter').innerHTML ? logFilter : 'all';

  const perHour = new Array(24).fill(0);
  list.forEach((d) => { perHour[new Date(d.ts).getHours()] += d.ml; });
  const max = Math.max(500, ...perHour);
  $('bars').innerHTML = perHour.map((ml) =>
    `<div class="${ml ? 'on' : ''}" style="height:${ml ? Math.max(6, ml / max * 82) : 4}px"></div>`).join('');

  const rows = drinkRows(all, goal).filter(({ d }) => show === 'all' || (show === 'water') === isWater(d)).reverse();
  $('entries').innerHTML = rows.length ? rows.map(({ d, isBonus }) => {
    const L = drinkLook(d), what = isWater(d) ? fmtMl(d.ml) : `${esc(L.name)} · ${fmtMl(d.ml)}`;
    return `
    <li class="entry tappable" data-entry="${d.id}" data-type="${esc(d.type || 'water')}">
      <div class="ico ${isBonus ? 'bonus' : ''} ${isWater(d) ? '' : 'other'}">${drinkIcon(d, 20, isBonus)}</div>
      <button class="what" data-edit="${d.id}" aria-label="Change ${what} at ${hhmm(d.ts)}"><b>${what}</b><span>${rowNote(d, isBonus)}</span></button>
      <time>${hhmm(d.ts)}</time>
      <button data-del="${d.id}" aria-label="Delete ${what} at ${hhmm(d.ts)}">${icons.trash}</button>
    </li>`; }).join('') : `<li class="empty">Nothing logged on this day.</li>`;
}

// Every drink of a day, in time order, with "past the goal" worked out from water only
export function drinkRows(all, goal) {
  let run = 0;
  return all.map((d) => {
    if (!isWater(d)) return { d, isBonus: false };
    const before = run; run += d.ml; return { d, isBonus: before >= goal };
  });
}
export const rowNote = (d, isBonus) => (isWater(d) ? (isBonus ? 'Extra · bonus bottle' : 'Main bottle') : 'Not counted toward the goal');

// Add a drink to a day, or change one (what, amount and time)
function openDrinkSheet(key, drink = null) {
  const today = dayKey(Date.now());
  const now = new Date();
  const defTime = key === today ? `${pad(now.getHours())}:${pad(now.getMinutes())}` : '12:00';
  const start = drink ? drink.ml : 250;
  const time = drink ? hhmm(drink.ts) : defTime;
  let type = drink ? (drink.type || 'water') : 'water';
  // a one-time "other" drink, or a removed type, still shows as a choice for this drink
  const extra = drink && !isWater(drink) && !visibleTypes().some((t) => t.id === drink.type)
    ? { ...drinkLook(drink), id: drink.type } : null;
  const chips = () => sizesOf(type).map((z) => `<button class="pill" data-pick="${z.ml}">${z.label ? esc(z.label) + ' · ' : ''}${fmtMl(z.ml)}</button>`).join('');
  openSheet(`
    <div class="sheet-head"><h2>${drink ? 'Change drink' : 'Add a drink'}</h2><button class="icon-btn" data-close aria-label="Close">${icons.close}</button></div>
    <div class="kind-chips wrap" id="editTypes" role="group" aria-label="What was it?">${typeChips(type, { withOther: false, extra })}</div>
    <div class="stepper">
      <button id="minus" aria-label="Decrease by 50 ml">−50</button>
      <div class="mid">
        <label for="amt">Amount</label>
        <div class="val"><input id="amt" type="number" inputmode="numeric" min="10" max="5000" step="10" value="${start}"><span class="unit">ml</span></div>
      </div>
      <button id="plus" aria-label="Increase by 50 ml">+50</button>
    </div>
    <div class="group"><span>Sizes</span><div class="pills" id="editSizes">${chips()}</div></div>
    <div class="field"><label for="timeIn">Time</label><input id="timeIn" type="time" value="${time}" required></div>
    <button class="btn primary" id="saveDrink">${drink ? 'Save' : 'Add'}</button>
    ${drink ? '<button class="btn danger" id="delDrink">Delete this drink</button>' : ''}`, {
    label: drink ? 'Change drink' : 'Add a drink',
    onMount: (sheet) => {
      const amt = $('amt');
      const val = () => Math.max(10, Math.min(5000, Math.round(Number(amt.value) || 0)));
      $('minus').onclick = () => { amt.value = Math.max(10, val() - 50); };
      $('plus').onclick = () => { amt.value = Math.min(5000, val() + 50); };
      $('editSizes').onclick = (ev) => { const b = ev.target.closest('[data-pick]'); if (b) amt.value = b.dataset.pick; };
      $('editTypes').onclick = (ev) => {
        const b = ev.target.closest('[data-type]'); if (!b) return;
        type = b.dataset.type;
        $('editTypes').innerHTML = typeChips(type, { withOther: false, extra });
        $('editSizes').innerHTML = chips();
      };
      $('saveDrink').onclick = async () => {
        const t = $('timeIn').value || defTime;
        const ts = tsFor(key, t);
        if (ts > Date.now()) { showToast("That time hasn't happened yet"); return; }
        const ml = val();
        closeSheet();
        if (drink) {
          const changes = { ml, ts, type };
          if (type === 'other') Object.assign(changes, { name: drink.name, color: drink.color });
          const before = await updateDrink(drink.id, changes);
          showToast(`Saved ${type === 'water' ? '' : drinkLook({ ...drink, ...changes }).name.toLowerCase() + ' '}${fmtMl(ml)} at ${t}`, { undo: () => updateDrink(drink.id, { ml: before.ml, ts: before.ts, type: before.type || 'water', name: before.name, color: before.color }) });
        } else {
          const d = await addDrink(ml, ts, type);
          showToast(`Added ${fmtMl(ml)} at ${t}`, { undo: () => undoAdd(d.id) });
        }
      };
      if (drink) $('delDrink').onclick = async () => {
        closeSheet();
        const d = await deleteDrink(drink.id);
        if (d) showToast(`Deleted ${fmtMl(d.ml)} · ${hhmm(d.ts)}`, { undo: () => restoreDrink(d.id) });
      };
    }
  });
}

// =========================================================
// Update 7: add a drink to any day (today or earlier).
// Cups like the Today page, "Other amount…", quick times or an exact
// time, and a preview of the day's new total before adding.
// =========================================================
const QUICK_TIMES = [['Morning', '09:00'], ['Noon', '12:00'], ['Afternoon', '15:00'], ['Evening', '19:00']];

export function openAddDrinkSheet(key) {
  const today = dayKey(Date.now());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key || '') || key > today) key = today;
  const isToday = key === today;
  const now = new Date();
  const nowStr = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const minsOf = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const notYet = (t) => isToday && minsOf(t) > now.getHours() * 60 + now.getMinutes();
  let type = 'water';
  const cups = state.settings.cups;
  let ml = cups.includes(500) ? 500 : cups[Math.min(2, cups.length - 1)];
  const cupsHTML = () => sizesOf(type).map((z) => `<button class="cup${z.label ? ' typed' : ''}" data-add-ml="${z.ml}" aria-pressed="false" aria-label="${z.label ? esc(z.label) + ' ' : ''}${fmtMl(z.ml)}">${type === 'water' ? icons.cup(cupIconSize(z.ml)) : icons.cup(cupIconSize(z.ml), inkOf(typeById(type).color))}<span>${z.label ? esc(z.label) : fmtMl(z.ml)}</span>${z.label ? `<small>${fmtMl(z.ml)}</small>` : ''}</button>`).join('');
  let time = isToday ? nowStr : '15:00';
  const dayName = keyDate(key).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

  openSheet(`
    <div class="sheet-head"><div><h2>Add a drink</h2><span class="sheet-sub" id="addDayName">${isToday ? 'Today · ' : ''}${esc(dayName)}</span></div><button class="icon-btn" data-close aria-label="Close">${icons.close}</button></div>
    <div class="group"><span>What</span><div class="kind-chips wrap" id="addTypes" role="group" aria-label="What did you drink?">${typeChips(type, { withOther: false })}</div></div>
    <div class="group"><span>How much</span>
      <div class="cup-grid sheet-cups" id="addCups">${cupsHTML()}</div>
      <button class="custom-btn" id="otherAmt" aria-expanded="false">Other amount…</button>
      <div class="stepper hidden" id="otherBox">
        <button id="minus" aria-label="Decrease by 50 ml">−50</button>
        <div class="mid"><label for="amt">Amount</label><div class="val"><input id="amt" type="number" inputmode="numeric" min="10" max="5000" step="10" value="${ml}"><span class="unit">ml</span></div></div>
        <button id="plus" aria-label="Increase by 50 ml">+50</button>
      </div>
    </div>
    <div class="group"><div class="when-head"><span>When</span>
        <label class="exact">Exact time <input id="timeIn" type="time" value="${time}"></label></div>
      <div class="time-chips" id="timeChips">${QUICK_TIMES.map(([n, t]) => `<button data-time="${t}" aria-pressed="false" ${notYet(t) ? 'disabled' : ''}><b>${n}</b><span>${t}</span></button>`).join('')}</div>
    </div>
    <div class="day-preview" id="dayPreview"></div>
    <button class="btn primary" id="addIt"></button>`, {
    label: 'Add a drink to ' + dayName,
    onMount: (sheet) => {
      const amt = $('amt');
      const otherOpen = () => !$('otherBox').classList.contains('hidden');
      const sync = () => {
        sheet.querySelectorAll('[data-add-ml]').forEach((b) => {
          const on = !otherOpen() && Number(b.dataset.addMl) === ml;
          b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
        });
        sheet.querySelectorAll('[data-time]').forEach((b) => {
          const on = b.dataset.time === time; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
        });
        $('timeIn').value = time;
        const { goal } = goalFor(key);
        const before = drinksOn(key).reduce((s, d) => s + d.ml, 0);
        const after = before + ml;
        $('dayPreview').innerHTML = type === 'water'
          ? `<span>${isToday ? 'Today' : 'That day'} after this</span><b>${fmtL(after)} L${after > goal ? ` · <span class="x">+${fmtL(after - goal)} L extra</span>` : ` · ${Math.round(after / goal * 100)}%`}</b>`
          : `<span>Not counted toward the goal</span><b>Water stays ${fmtL(before)} L</b>`;
        $('addIt').textContent = `Add ${type === 'water' ? '' : typeName(type) + ' '}${fmtMl(ml)} at ${time}`;
      };
      $('addCups').onclick = (ev) => {
        const b = ev.target.closest('[data-add-ml]'); if (!b) return;
        ml = Number(b.dataset.addMl); $('otherBox').classList.add('hidden'); $('otherAmt').setAttribute('aria-expanded', false); sync();
      };
      $('addTypes').onclick = (ev) => {
        const b = ev.target.closest('[data-type]'); if (!b) return;
        type = b.dataset.type;
        $('addTypes').innerHTML = typeChips(type, { withOther: false });
        $('addCups').innerHTML = cupsHTML();
        const first = sizesOf(type)[0];
        if (!otherOpen()) ml = type === 'water' ? (cups.includes(500) ? 500 : cups[Math.min(2, cups.length - 1)]) : (first ? first.ml : ml);
        sync();
      };
      const val = () => Math.max(10, Math.min(5000, Math.round(Number(amt.value) || 0)));
      $('otherAmt').onclick = () => {
        const open = $('otherBox').classList.toggle('hidden') === false;
        $('otherAmt').setAttribute('aria-expanded', open);
        if (open) { amt.value = ml; amt.focus(); amt.select(); }
        sync();
      };
      amt.oninput = () => { ml = val(); sync(); };
      $('minus').onclick = () => { amt.value = ml = Math.max(10, val() - 50); sync(); };
      $('plus').onclick = () => { amt.value = ml = Math.min(5000, val() + 50); sync(); };
      sheet.querySelectorAll('[data-time]').forEach((b) => { b.onclick = () => { time = b.dataset.time; sync(); }; });
      $('timeIn').onchange = () => { if ($('timeIn').value) time = $('timeIn').value; sync(); };
      $('addIt').onclick = async () => {
        const ts = tsFor(key, time);
        if (ts > Date.now()) { showToast("That time hasn't happened yet"); return; }
        closeSheet();
        const d = await addDrink(ml, ts, type);
        showToast(`Added ${type === 'water' ? '' : typeName(type) + ' '}${fmtMl(ml)} at ${time}${isToday ? '' : ' · ' + keyDate(key).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`, { undo: () => undoAdd(d.id) });
      };
      sync();
    }
  });
}
