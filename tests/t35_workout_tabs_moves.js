// Update 10: tabs are Water · Running · Notes · Workout; calendars open from the top
// of each page; moves can have several types, be liked, archived or deleted.
const { openApp, seedWorkout, MOVES, PUSH2, text, eq, assert } = require('./helpers');
module.exports = async () => {
  const { page, url, errors, close } = await openApp({ time: '2026-12-07T18:00:00' });
  try {
    eq((await page.locator('#nav a').allInnerTexts()).map((t) => t.trim()).join(','), 'Water,Running,Notes,Workout', 'four tabs');
    for (const [hash, cal] of [['#/water', '#/calendar'], ['#/running', '#/calendar/run'], ['#/notes', '#/calendar/notes'], ['#/workout', '#/calendar/workout']]) {
      await page.goto(url + hash);
      await page.locator('#calBtn').click();
      await page.waitForFunction((c) => location.hash.startsWith(c), cal);
    }
    await page.waitForSelector('#monthGrid');
    eq(await page.locator('.habit-switch a').count(), 4, 'calendar switch has Workout');
    eq(await page.locator('#nav a[data-tab="workout"]').getAttribute('aria-current'), 'page', 'workout tab lit on its calendar');

    // a new move with two types
    await page.goto(url + '#/workout/moves');
    await page.setViewportSize({ width: 393, height: 700 });
    await page.locator('#newMove').click();
    await page.locator('#mvName').fill('Hanging knee raises');
    // the long sheet scrolls with a finger, and Save is always on screen
    await page.waitForFunction(() => document.querySelector('.sheet').style.touchAction === 'pan-y');
    await page.waitForTimeout(400);                       // let the sheet finish sliding up
    const save = await page.locator('#saveMove').boundingBox();
    assert(save && save.y + save.height <= 700, 'Save button visible without scrolling');
    await page.setViewportSize({ width: 393, height: 851 });
    await page.locator('#mvTypes [data-t="push"]').click();          // can't remove the last type…
    eq(await page.locator('#mvTypes [data-t="push"]').getAttribute('aria-pressed'), 'true', 'one type always stays');
    await page.locator('#mvTypes [data-t="pull"]').click();
    await page.locator('#mvTypes [data-t="core"]').click();
    await page.locator('#mvTypes [data-t="push"]').click();          // …but can once others are on
    await page.locator('#mvAmt').fill('10');
    await page.locator('#mvKg').fill('2.5');
    await page.locator('#mvSide').check();
    await page.locator('#saveMove').click();
    await page.locator('.move-row', { hasText: 'Hanging knee raises' }).waitFor();
    eq(await text(page, '.move-row small'), 'Pull + Core · 10 reps · each side · +2.5 kg', 'meta');
    await page.locator('#mTypes [data-v="core"]').click();
    eq(await page.locator('.move-row').count(), 1, 'shows under Core');
    await page.locator('#mTypes [data-v="push"]').click();
    eq(await page.locator('.move-row').count(), 0, 'not under Push');
    await page.locator('#mTypes [data-v="all"]').click();
    await page.locator('[data-like]').click();
    await page.locator('#likedChip').click();
    eq(await page.locator('.move-row').count(), 1, 'liked filter');
    await page.locator('#likedChip').click();

    // an unused move can be deleted (to Trash) and restored
    await page.locator('[data-edit]').click();
    await page.locator('#deleteMove').click();
    await page.locator('.toast span', { hasText: 'Deleted Hanging knee raises' }).waitFor();
    await page.locator('.toast button', { hasText: 'Undo' }).click();
    await page.locator('.move-row', { hasText: 'Hanging knee raises' }).waitFor();

    // a used move is archived, not deleted; it can come back
    await seedWorkout(page, { moves: MOVES, workouts: [PUSH2] });
    await page.goto(url + '#/workout/moves');
    await page.locator('[data-edit]', { hasText: 'Plank hold' }).click();
    assert(await page.locator('#deleteMove').count() === 0, 'no delete for a used move');
    assert((await text(page, '.sheet')).includes('Used in 1 workout'), 'says where it is used');
    await page.locator('#archiveMove').click();
    await page.locator('.toast span', { hasText: 'Archived Plank hold' }).waitFor();
    assert(!(await text(page, '#moveList')).includes('Plank hold'), 'archived moves leave the list');
    await page.locator('#showArchived').click();
    await page.locator('[data-unarchive]').click();
    await page.locator('#backBtn').click();
    assert((await text(page, '#moveList')).includes('Plank hold'), 'brought back');
    eq(errors.length, 0, 'no errors: ' + errors.join(' | '));
  } finally { await close(); }
};
