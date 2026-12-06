// Update 10: the main page's last 14 days and day summary, the workout calendar,
// and backups that carry moves, workouts and logs.
const fs = require('fs');
const { openApp, seedWorkout, MOVES, PUSH2, text, eq, assert } = require('./helpers');
const sess = (id, day, type, name) => ({
  id, ts: new Date(day + 'T19:00').getTime(), end: new Date(day + 'T19:36').getTime(), workoutId: 'w1', name, type, note: '', changes: [], decided: true,
  blocks: [{ id: 'b1', sets: 2, rest: 60, after: 60, skipped: false, log: [{ items: [{ v: 12, kg: 0 }] }, { items: [{ v: 10, kg: 0 }] }],
    items: [{ moveId: 'm1', reps: 12, secs: 30, tempo: '', kg: 0, name: 'Normal push-ups', types: ['push'], mode: 'reps', side: false }] }]
});
module.exports = async () => {
  const { page, url, errors, close } = await openApp({ time: '2026-12-07T18:00:00' });
  try {
    await seedWorkout(page, { moves: MOVES, workouts: [PUSH2], sessions: [
      sess('s1', '2026-11-25', 'push', 'Push · Level 2'), sess('s2', '2026-12-02', 'legs', 'Legs · Level 1'),
      sess('s3', '2026-12-04', 'pull', 'Pull · Level 1'), sess('s4', '2026-11-10', 'push', 'Too old')
    ] });
    await page.goto(url + '#/workout');
    await page.waitForSelector('.dgrid');
    eq(await page.locator('.dcell').count(), 14, 'two rows of seven');
    eq(await page.locator('.dcell').first().getAttribute('data-day'), '2026-11-30', 'last week then this week');
    eq(await text(page, '#total14'), '2 workouts', 'only the last 14 days');
    // the last day with a workout is selected
    eq(await page.locator('.dcell.sel').getAttribute('data-day'), '2026-12-04', 'last workout day');
    assert((await text(page, '#dayBox')).includes('Pull · Level 1'), 'its summary');
    eq((await page.locator('.ds-stats span').allInnerTexts()).map((t) => t.replace('\n', ' ')).join(', '), '1 moves, 2 sets, 36 min', 'moves, sets, minutes');
    await page.locator('[data-day="2026-12-02"]').click();
    assert((await text(page, '#dayBox')).includes('Legs · Level 1'), 'another day');
    await page.locator('[data-day="2026-12-01"]').click();
    assert((await text(page, '#dayBox')).includes('No workout on this day'), 'empty day');
    assert(await page.locator('[data-day="2026-12-10"][disabled]').count() === 1, 'future days are off');
    await page.locator('#toWorkouts').click();
    await page.waitForSelector('#wList');
    await page.locator('#backBtn').click();
    await page.locator('#toMoves').click();
    await page.waitForSelector('#moveList');

    // calendar
    await page.goto(url + '#/calendar/workout/month/2026-11-25');
    await page.waitForSelector('#monthGrid');
    eq(await text(page, '.period-right'), '2 workouts', 'November');
    eq(await page.locator('[data-day="2026-11-25"] .tdot').count(), 1, 'a dot on the day');
    eq(await page.locator('.wk-col').count(), 6, 'a WEEK column per row');
    assert((await text(page, '#dayWorkouts')).includes('Push · Level 2'), 'selected day listed');
    await page.locator('#calTypes [data-v="pull"]').click();
    eq(await text(page, '.period-right'), '0 workouts', 'filter by type');

    // backup carries it all
    await page.goto(url + '#/settings');
    await page.waitForSelector('#saveBk');
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#saveBk').click()]);
    const data = JSON.parse(fs.readFileSync(await download.path(), 'utf8'));
    eq(data.moves.length, 4, 'moves in backup');
    eq(data.workouts.length, 1, 'workouts in backup');
    eq(data.sessions.length, 4, 'logs in backup');
    await page.locator('.toast span', { hasText: 'Saved tracker-backup' }).waitFor();
    await page.evaluate(() => new Promise((res) => { const r = indexedDB.open('tracker'); r.onsuccess = () => { const tx = r.result.transaction(['moves', 'workouts', 'sessions'], 'readwrite'); ['moves', 'workouts', 'sessions'].forEach((n) => tx.objectStore(n).clear()); tx.oncomplete = () => { r.result.close(); res(); }; }; }));
    page.on('dialog', (d) => d.accept());
    await page.locator('#loadBk').setInputFiles(await download.path());
    await page.locator('.toast span', { hasText: 'Backup loaded' }).waitFor();
    await page.goto(url + '#/workout');
    await page.waitForSelector('.dgrid');
    eq(await text(page, '#total14'), '2 workouts', 'logs back');
    assert((await text(page, '#toMoves')).includes('4'), 'moves back');
    eq(errors.length, 0, 'no errors: ' + errors.join(' | '));
  } finally { await close(); }
};
