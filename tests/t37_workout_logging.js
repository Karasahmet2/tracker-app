// Update 10: log a workout set by set, change things as you go, then choose to
// update the workout or keep the changes to this time. Past logs never change.
const { openApp, seedWorkout, MOVES, PUSH2, text, eq, assert } = require('./helpers');
module.exports = async () => {
  const { page, url, errors, close } = await openApp({ time: '2026-12-07T18:00:00' });
  try {
    await seedWorkout(page, { moves: MOVES, workouts: [PUSH2] });
    await page.goto(url + '#/workout');
    await page.locator('#curList [data-start="w1"]').click();
    await page.waitForSelector('#doneSet');
    eq(await text(page, '#doneSet'), 'Done set 1 of 2', 'first move, set 1');
    assert((await text(page, '#curBlock')).includes('+5 kg'), 'weight from the workout');
    await page.locator('[data-step="-1"]').click();
    await page.locator('[data-step="-1"]').click();
    await page.locator('#doneSet').click();
    await page.locator('#doneSet').click();
    await page.locator('.lg-done').first().waitFor();
    eq(await text(page, '.lg-done .lg-vals'), '10 · 12', 'what was done');
    // the superset: both moves in each set
    assert((await text(page, '#curBlock')).includes('SUPERSET'), 'superset');
    eq(await page.locator('#curBlock .lstep').count(), 2, 'a stepper per move');
    // weight on the plank from now on
    await page.locator('[data-kg="1"]').click();
    await page.locator('#kgPlus').click(); await page.locator('#kgPlus').click();
    await page.locator('#kgSave').click();
    await page.locator('.kg-chip.on', { hasText: '+5 kg' }).waitFor();
    await page.locator('#lgList .lstep >> nth=1 >> [data-step="1"]').click();
    eq(await text(page, '#val1'), '65s', 'time steps by 5 s');
    await page.locator('#doneSet').click();
    // one more set via ✎ Edit, and a longer rest
    await page.locator('#editBlock').click();
    await page.locator('#ebSets').fill('3');
    await page.locator('#ebRest').fill('150');
    await page.locator('#ebSave').click();
    await page.locator('#doneSet', { hasText: 'Done set 2 of 3' }).waitFor();
    assert(await page.locator('#changeNote').count() === 1, 'changes counted');
    // leave and come back: the workout is still going
    await page.goto(url + '#/workout');
    await page.locator('#continueBtn').click();
    await page.locator('#doneSet', { hasText: 'Done set 2 of 3' }).waitFor();
    // starting another workout is blocked while one is going
    await page.locator('#doneSet').click();
    await page.locator('#doneSet').click();
    await page.locator('#finish', { hasText: 'Finish workout' }).waitFor();
    await page.locator('#finish').click();
    await page.waitForSelector('#changesCard');
    const changes = await text(page, '#changesCard ul');
    assert(changes.includes('Plank hold: weight — → +5 kg'), 'weight change listed: ' + changes);
    assert(changes.includes('sets 2 → 3'), 'sets change listed');
    assert(changes.includes('rest 180 → 150 s'), 'rest change listed');
    eq(await page.locator('.wbrief.big span').first().innerText(), '3\nmoves', 'moves done');
    eq((await page.locator('.wbrief.big span').nth(1).innerText()).split('\n')[0], '5', 'sets done');
    // keep it to this time: the workout doesn't change
    await page.locator('#keepChanges').click();
    await page.waitForSelector('#changesCard', { state: 'detached' });
    await page.goto(url + '#/workout/edit/w1');
    await page.waitForSelector('.we-block');
    eq(await page.locator('.we-block').nth(1).locator('[data-bf="sets"]').inputValue(), '2', 'workout unchanged');

    // second time: change reps and update the workout
    await page.goto(url + '#/workout/list');
    await page.locator('[data-start="w1"]').click();
    await page.waitForSelector('#doneSet');
    await page.locator('#editBlock').click();
    await page.locator('#ebT0').fill('14');
    await page.locator('#ebSave').click();
    await page.locator('#val0', { hasText: '14' }).waitFor();
    await page.locator('#doneSet').click();
    // remove the superset that's still to come, then finish early
    await page.locator('.lg-next [data-rm]').click();
    await page.locator('#doneSet').click();
    await page.locator('#finish', { hasText: 'Finish workout' }).click();
    await page.waitForSelector('#changesCard');
    assert((await text(page, '#changesCard ul')).includes('Removed Scapula push-ups + Plank hold'), 'removal listed');
    await page.locator('#applyChanges').click();
    await page.locator('.toast span', { hasText: 'Updated Push · Level 2' }).waitFor();
    await page.goto(url + '#/workout/edit/w1');
    await page.waitForSelector('.we-block');
    eq(await page.locator('.we-block').count(), 1, 'workout updated');
    eq(await page.locator('[data-f="reps"]').inputValue(), '14', 'new reps saved');
    // the first log still shows the superset as it was done
    await page.goto(url + '#/workout');
    const first = await page.locator('.day-sum').first().getAttribute('data-session');
    await page.goto(url + '#/workout/session/' + first);
    await page.waitForSelector('#doneRows');
    assert((await text(page, '#doneRows')).includes('Plank hold'), 'old log keeps its moves');
    // a note sticks
    await page.locator('#sessNote').fill('Felt strong');
    await page.locator('#sessNote').blur();
    await page.reload();
    await page.waitForSelector('#sessNote');
    eq(await page.locator('#sessNote').inputValue(), 'Felt strong', 'note saved');

    // cancelling with nothing logged removes the session
    await page.goto(url + '#/workout/list');
    await page.locator('[data-start="w1"]').click();
    await page.waitForSelector('#doneSet');
    page.once('dialog', (d) => d.accept());
    await page.locator('#finish').click();
    await page.waitForFunction(() => location.hash === '#/workout');
    assert(await page.locator('#continueBtn').count() === 0, 'nothing in progress');
    eq(await text(page, '#total14'), '2 workouts', 'two logs kept');
    eq(errors.length, 0, 'no errors: ' + errors.join(' | '));
  } finally { await close(); }
};
