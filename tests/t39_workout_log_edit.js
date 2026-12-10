// Update 10.2: a finished workout has ✎ Edit and Delete at the top; Delete asks first;
// Edit fixes each set's reps and weight; the note grows with its text.
const { openApp, seedWorkout, MOVES, PUSH2, text, eq, assert } = require('./helpers');
const S = { id: 's1', ts: new Date('2026-12-08T19:00').getTime(), end: new Date('2026-12-08T19:40').getTime(), workoutId: 'w1', name: 'Push · Level 2', type: 'push', note: '', changes: [], decided: true,
  blocks: [{ id: 'b1', sets: 2, rest: 60, after: 60, skipped: false, log: [{ items: [{ v: 12, kg: 5 }] }, { items: [{ v: 10, kg: 5 }] }],
    items: [{ moveId: 'm1', reps: 12, secs: 30, tempo: '', kg: 5, name: 'Normal push-ups', types: ['push'], mode: 'reps', side: false }] }] };
module.exports = async () => {
  const { page, url, errors, close } = await openApp({ time: '2026-12-08T21:00:00' });
  try {
    await seedWorkout(page, { moves: MOVES, workouts: [PUSH2], sessions: [S] });
    await page.goto(url + '#/workout/session/s1');
    await page.waitForSelector('#doneRows');
    assert(await page.locator('#doneToday').count() === 0, 'no Done button at the bottom');
    assert(await page.locator('.done-hero #editLog').count() === 1 && await page.locator('.done-hero #delSession').count() === 1, 'Edit and Delete next to Workout done');

    // edit a set
    await page.locator('#editLog').click();
    await page.locator('[data-n="1"][data-k="v"]').fill('11');
    await page.locator('[data-n="1"][data-k="kg"]').fill('7.5');
    await page.locator('#saveEdit').click();
    await page.locator('.toast span', { hasText: 'Saved your changes to this log' }).waitFor();
    assert((await text(page, '#doneRows')).includes('12 · 11'), 'reps fixed');
    assert((await text(page, '#doneRows')).includes('+7.5 kg'), 'weight fixed');
    // cancel leaves it alone
    await page.locator('#editLog').click();
    await page.locator('[data-n="0"][data-k="v"]').fill('3');
    await page.locator('#cancelEdit').click();
    assert((await text(page, '#doneRows')).includes('12 · 11'), 'cancel keeps the log');

    // the note box grows with its text
    const long = 'Felt strong today. '.repeat(14);
    await page.locator('#sessNote').fill(long);
    const m = await page.locator('#sessNote').evaluate((el) => ({ h: el.clientHeight, sh: el.scrollHeight }));
    assert(m.h >= m.sh - 2 && m.h > 120, `note shows all its text (${m.h} vs ${m.sh})`);
    await page.locator('#sessNote').blur();

    // delete asks first
    await page.locator('#delSession').click();
    await page.locator('.sheet', { hasText: 'Delete this log?' }).waitFor();
    await page.locator('#keepLog').click();
    await page.waitForSelector('.sheet', { state: 'detached' });
    await page.waitForSelector('#doneRows');
    await page.locator('#delSession').click();
    await page.locator('#confirmDel').click();
    await page.waitForFunction(() => location.hash === '#/workout');
    await page.locator('.toast span', { hasText: 'Deleted the workout log' }).waitFor();
    await page.locator('.toast button', { hasText: 'Undo' }).click();
    await page.goto(url + '#/workout/session/s1');
    await page.waitForSelector('#doneRows');
    eq(await page.locator('#sessNote').inputValue(), long, 'note kept after undo');
    eq(errors.length, 0, 'no errors: ' + errors.join(' | '));
  } finally { await close(); }
};
