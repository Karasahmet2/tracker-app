// Update 9: the calendar and the log keep water and other drinks apart.
const { openApp, seedTyped, text, eq, assert } = require('./helpers');
module.exports = async () => {
  const { page, url, errors, close } = await openApp({ time: '2026-12-03T22:00:00' });
  try {
    await seedTyped(page, [
      ['2026-12-01T08:30', 1000], ['2026-12-01T12:00', 250], ['2026-12-01T07:40', 100, 'tea'],
      ['2026-12-01T14:05', 330, 'cola'], ['2026-12-01T15:10', 200, 'tea'], ['2026-12-01T10:40', 70, 'coffee'],
      ['2026-12-02T09:00', 500, 'tea']        // a day with only tea
    ]);
    // month: water only fills the squares
    await page.goto(url + '#/calendar/month/2026-12-01');
    await page.waitForSelector('#monthGrid');
    eq(await page.locator('[data-day="2026-12-01"] .mfill').evaluate((el) => parseFloat(el.style.height)), 50, 'only 1.25 L of water counts');
    eq(await page.locator('[data-day="2026-12-02"] .mfill').count() ? await page.locator('[data-day="2026-12-02"] .mfill').evaluate((el) => parseFloat(el.style.height) || 0) : 0, 0, 'a tea-only day stays empty');

    // day: split card, every drink, filter
    await page.goto(url + '#/calendar/day/2026-12-01');
    await page.waitForSelector('#splitCard');
    eq(await text(page, '#dayTotal'), '1.25', 'water total');
    assert((await text(page, '#splitCard')).includes('1.25 L water'), 'water side');
    assert((await text(page, '#splitCard')).includes('0.70 L other'), 'other side');
    assert((await text(page, '#splitCard')).includes('2 tea'), 'tea counted');
    eq(await page.locator('#dayList .entry').count(), 6, 'every drink listed');
    await page.locator('#dayFilter [data-filter="other"]').click();
    eq(await page.locator('#dayList .entry').count(), 4, 'other drinks only');
    await page.locator('#dayFilter [data-filter="water"]').click();
    eq(await page.locator('#dayList .entry').count(), 2, 'water only');
    await page.locator('#dayFilter [data-filter="all"]').click();

    // log: change a tea into water and the bottle grows
    await page.goto(url + '#/water/log/2026-12-01');
    await page.waitForSelector('#entries .entry');
    eq(await text(page, '#logTotal'), '1.25 L', 'log water total');
    assert((await text(page, '#logOther')).includes('+0.70 L other'), 'log shows other drinks');
    await page.locator('#entries .entry[data-type="tea"] .what').first().click();
    await page.locator('#editTypes [data-type="water"]').click();
    await page.locator('#saveDrink').click();
    await page.waitForFunction(() => document.getElementById('logTotal').textContent !== '1.25 L');
    const t = await text(page, '#logTotal');
    assert(t === '1.45 L' || t === '1.35 L', 'a tea became water: ' + t);

    // add a past coffee from the add sheet
    await page.locator('#addPast').click();
    await page.locator('#addTypes [data-type="coffee"]').click();
    eq(await page.locator('#addCups .cup').count(), 3, 'coffee sizes');
    await page.locator('#addCups .cup', { hasText: 'Espresso' }).click();
    assert((await text(page, '#dayPreview')).includes('Not counted'), 'preview says it does not count');
    await page.locator('#timeChips [data-time="15:00"]').click();
    await page.locator('#addIt').click();
    await page.locator('.toast span', { hasText: 'Added coffee 40 ml at 15:00' }).waitFor();
    eq(await text(page, '#logTotal'), t, 'water total unchanged');
    eq(errors.length, 0, 'no errors: ' + errors.join(' | '));
  } finally { await close(); }
};
