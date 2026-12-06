// Update 10: build a workout from moves (supersets, sets, rests, weight), the brief,
// tags and filters, duplicate (opens the editor, no tags), delete with undo.
const { openApp, seedWorkout, MOVES, PUSH2, text, eq, assert } = require('./helpers');
module.exports = async () => {
  const { page, url, errors, close } = await openApp({ time: '2026-12-07T18:00:00' });
  try {
    await seedWorkout(page, { moves: MOVES });
    await page.goto(url + '#/workout/list');
    await page.locator('#newWorkout').click();
    await page.waitForSelector('#wName');
    await page.locator('#wName').fill('Pull · Level 1');
    await page.locator('#wType [data-v="pull"]').click();
    await page.locator('#addMoves').click();
    eq(await page.locator('#pickTypeChips [data-v="pull"]').getAttribute('aria-pressed'), 'true', 'picker opens on the workout type');
    await page.locator('[data-pick]', { hasText: 'Australian pull-ups' }).click();
    await page.locator('#pickAdd').click();
    await page.locator('.we-block').first().waitFor();
    await page.locator('#addSuperset').click();
    await page.locator('#pickTypeChips [data-v="all"]').click();
    await page.locator('[data-pick]', { hasText: 'Scapula push-ups' }).click();
    await page.locator('[data-pick]', { hasText: 'Plank hold' }).click();
    eq(await text(page, '#pickAdd'), 'Add 2 as superset', 'superset button');
    await page.locator('#pickAdd').click();
    await page.locator('.we-block.superset').waitFor();
    eq(await page.locator('.we-block').count(), 2, 'two blocks');
    // change sets / rest / weight
    const first = page.locator('.we-block').first();
    await first.locator('[data-bf="sets"]').fill('4');
    await first.locator('[data-bf="after"]').fill('60');
    await first.locator('[data-f="kg"]').fill('10');
    eq(await page.locator('#wBrief span').first().innerText(), '3\nmoves', 'brief: moves');
    eq((await page.locator('#wBrief span').nth(1).innerText()).split('\n')[0], '7', 'brief: sets (4 + 3)');
    // reorder: superset first
    await page.locator('.we-block').nth(1).locator('[data-act="up"]').click();
    assert((await text(page, '.we-block >> nth=0')).includes('Scapula push-ups'), 'moved up');
    await page.locator('#wTags [data-tag="current"]').click();
    await page.locator('#saveW').click();
    await page.locator('.toast span', { hasText: 'Saved Pull · Level 1' }).waitFor();
    await page.waitForSelector('#wList');
    assert((await text(page, '#wList')).includes('3 moves · 7 sets'), 'brief on the card');

    // filters
    await seedWorkout(page, { workouts: [{ ...PUSH2, current: false, previous: true }] });
    await page.goto(url + '#/workout/list');
    await page.waitForSelector('#wList');
    eq(await page.locator('.wocard').count(), 2, 'both workouts');
    await page.locator('#tagChips [data-tag="cur"]').click();
    eq(await page.locator('.wocard').count(), 1, 'Current only');
    await page.locator('#tagChips [data-tag="prev"]').click();
    eq(await page.locator('.wocard').count(), 2, 'Current or Previous');
    await page.locator('#tagChips [data-tag="cur"]').click();
    await page.locator('#typeChips [data-v="pull"]').click();
    eq(await page.locator('#wList').count(), 0, 'no previous pull workout');
    await page.locator('#tagChips [data-tag="prev"]').click();
    eq(await page.locator('.wocard').count(), 1, 'pull workouts');
    await page.locator('#typeChips [data-v="all"]').click();

    // ⋯ menu: duplicate opens the editor with a copy, no tags
    await page.locator('.wocard', { hasText: 'Push · Level 2' }).locator('[data-menu]').click();
    await page.locator('#mDup').click();
    await page.waitForFunction(() => location.hash.startsWith('#/workout/edit/') && !location.hash.endsWith('/w1'));
    await page.waitForSelector('#wName');
    eq(await page.locator('#wName').inputValue(), 'Push · Level 2 (copy)', 'copy name');
    eq(await page.locator('#wTags [aria-pressed="true"]').count(), 0, 'no tags on the copy');
    await page.locator('#wName').fill('Push · Level 3');
    await page.locator('#saveW').click();
    await page.locator('.toast span', { hasText: 'Saved Push · Level 3' }).waitFor();
    await page.goto(url + '#/workout/list');
    await page.waitForSelector('#wList');
    eq(await page.locator('.wocard').count(), 3, 'three workouts');
    assert((await text(page, '.wocard >> text=Push · Level 2')).length > 0, 'original still there');
    // mark current from the menu, then delete with undo
    await page.locator('.wocard', { hasText: 'Push · Level 3' }).locator('[data-menu]').click();
    await page.locator('#mCur').click();
    await page.locator('.wocard', { hasText: 'Push · Level 3' }).locator('.wtag.cur').waitFor();
    await page.locator('.wocard', { hasText: 'Push · Level 3' }).locator('[data-menu]').click();
    await page.locator('#mDel').click();
    await page.locator('.toast span', { hasText: 'Deleted Push · Level 3' }).waitFor();
    eq(await page.locator('.wocard').count(), 2, 'deleted');
    await page.locator('.toast button', { hasText: 'Undo' }).click();
    await page.locator('.wocard', { hasText: 'Push · Level 3' }).waitFor();
    eq(errors.length, 0, 'no errors: ' + errors.join(' | '));
  } finally { await close(); }
};
