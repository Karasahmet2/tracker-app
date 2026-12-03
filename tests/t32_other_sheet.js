// Update 9: "+ Other" adds a drink that isn't in the list, kept as a button or just once.
const { openApp, text, eq, assert } = require('./helpers');
module.exports = async () => {
  const { page, url, errors, close } = await openApp({ time: '2026-12-03T12:00:00' });
  try {
    await page.locator('#otherChip').click();
    eq(await page.locator('#addOther').isDisabled(), true, 'needs a name first');
    await page.locator('[data-name="Ayran"]').click();
    await page.locator('#otherAmts [data-ml="200"]').click();
    eq(await text(page, '#addOther'), 'Add ayran · 200 ml', 'button says what it adds');
    await page.locator('#addOther').click();
    await page.locator('.toast span', { hasText: 'Added ayran · 200 ml' }).waitFor();
    const chip = page.locator('#kindChips [data-type]', { hasText: 'Ayran' });
    eq(await chip.count(), 1, 'Ayran is now a button');
    eq(await chip.getAttribute('aria-pressed'), 'true', 'and chosen');
    eq(await page.locator('#cupGrid .cup').count(), 1, 'with its first size');
    eq(await text(page, '#totalNum'), '0.00', 'not in the bottle');

    // a one-time drink with a typed name and a colour
    await page.locator('#otherChip').click();
    await page.locator('#otherName').fill('Boza');
    await page.locator('#otherColors [data-color="#F5B544"]').click();
    await page.locator('#otherMl').fill('300');
    await page.locator('#keepType').uncheck();
    await page.locator('#addOther').click();
    await page.locator('.toast span', { hasText: 'Added boza · 300 ml' }).waitFor();
    eq(await page.locator('#kindChips [data-type]', { hasText: 'Boza' }).count(), 0, 'no button for a one-time drink');
    assert((await text(page, '#otherLegend')).includes('1 boza'), 'counted in the strip');

    // picking a name you already have just adds to it
    await page.locator('#otherChip').click();
    await page.locator('#otherName').fill('tea');
    await page.locator('#addOther').click();
    await page.locator('.toast span', { hasText: 'Added tea · 250 ml' }).waitFor();
    eq(await page.locator('#kindChips [data-type]').count(), 5, 'no second Tea');

    // the log lists them with names
    await page.goto(url + '#/water/log');
    await page.waitForSelector('#entries .entry');
    assert((await text(page, '#entries')).includes('Boza · 300 ml'), 'one-time drink in the log');
    assert((await text(page, '#entries')).includes('Ayran · 200 ml'), 'kept drink in the log');
    // still there after reopening
    await page.reload();
    await page.waitForSelector('#entries .entry');
    eq(await page.locator('#entries .entry').count(), 3, 'three drinks saved');
    eq(errors.length, 0, 'no errors: ' + errors.join(' | '));
  } finally { await close(); }
};
