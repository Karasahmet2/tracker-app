// Update 9: tea, coffee and cola are tracked beside water. Only water fills the bottle.
const { openApp, addCup, text, eq, assert } = require('./helpers');
module.exports = async () => {
  const { page, errors, close } = await openApp({ time: '2026-12-03T12:00:00' });
  try {
    await addCup(page, '500 ml');
    eq(await text(page, '#totalNum'), '0.50', 'water counted');
    eq(await page.locator('#kindChips [data-type]').count(), 4, 'Water, Tea, Coffee, Cola');
    assert(await page.locator('#otherChip').count() === 1, '+ Other chip');
    assert(await page.locator('#otherStrip.hidden').count() === 1, 'no other-drinks strip yet');

    // tea: its own sizes, added straight away, bottle doesn't move
    await page.locator('#kindChips [data-type="tea"]').click();
    eq(await page.locator('#kindChips [data-type="tea"]').getAttribute('aria-pressed'), 'true', 'tea chosen');
    eq(await page.locator('#cupGrid .cup').count(), 4, 'four tea sizes');
    await page.getByRole('button', { name: 'Add Tea Tea glass 100 ml' }).click();
    await page.locator('.toast span', { hasText: 'Added tea · 100 ml' }).waitFor();
    eq(await text(page, '#totalNum'), '0.50', 'tea not in the bottle');
    eq(await text(page, '#remaining'), '2000 ml to go · 20%', 'goal unchanged');
    assert(await page.locator('#otherStrip:not(.hidden)').count() === 1, 'strip shows');
    assert((await text(page, '#otherLegend')).includes('1 tea'), 'strip counts the tea');
    eq(await text(page, '#otherTotal'), '+0.10 L other', 'other total');
    eq(await page.locator('#timeline .branch').count(), 2, 'twig for water and tea');
    eq(await page.locator('#timeline .branch.other').count(), 1, 'tea twig marked');
    const teaColor = await page.locator('#timeline .branch.other .twig').evaluate((el) => getComputedStyle(el).backgroundColor);
    eq(teaColor, 'rgb(200, 50, 43)', 'tea twig is rabbit-blood red');
    assert((await text(page, '#logSummary')).startsWith('2 drinks'), 'log counts both');

    // undo takes the tea away
    await page.locator('.toast button', { hasText: 'Undo' }).click();
    await page.waitForSelector('#otherStrip.hidden', { state: 'attached' });

    // cola: near-black with a rim; custom amount
    await page.locator('#kindChips [data-type="cola"]').click();
    assert(await page.locator('#kindChips [data-type="cola"].dark').count() === 1, 'cola chip has the dark-colour rim');
    await page.locator('#customBtn').click();
    await page.locator('#amt').fill('450');
    await page.locator('#addCustom').click();
    await page.locator('.toast span', { hasText: 'Added cola · 450 ml' }).waitFor();
    eq(await text(page, '#totalNum'), '0.50', 'cola not in the bottle');

    // back to water: the pour still works
    await page.locator('#kindChips [data-type="water"]').click();
    await addCup(page, '330 ml');
    eq(await text(page, '#totalNum'), '0.83', 'water still counts');
    eq(errors.length, 0, 'no errors: ' + errors.join(' | '));
  } finally { await close(); }
};
