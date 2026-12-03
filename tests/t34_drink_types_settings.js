// Update 9: drink types in Settings, and backups keep what each drink was.
const fs = require('fs');
const { openApp, seedTyped, text, eq, assert } = require('./helpers');
module.exports = async () => {
  const { page, url, errors, close } = await openApp({ time: '2026-12-03T12:00:00' });
  try {
    await seedTyped(page, [['2026-12-03T09:00', 500], ['2026-12-03T10:00', 100, 'tea'], ['2026-12-02T10:00', 330, 'cola']]);
    // old drinks without a type count as water (seeded the old way)
    await page.evaluate(() => new Promise((res) => { const r = indexedDB.open('tracker'); r.onsuccess = () => { const tx = r.result.transaction('drinks', 'readwrite'); tx.objectStore('drinks').put({ id: 'old1', ts: new Date('2026-12-03T08:00').getTime(), ml: 250 }); tx.oncomplete = () => { r.result.close(); res(); }; }; }));
    await page.reload(); await page.waitForSelector('#cupGrid .cup');
    eq(await text(page, '#totalNum'), '0.75', 'an old drink counts as water');

    await page.goto(url + '#/settings');
    await page.waitForSelector('#drinkTypes');
    eq(await page.locator('#drinkTypes .dtype').count(), 3, 'tea, coffee, cola');
    // rename tea, change its colour, add and remove sizes
    const tea = page.locator('.dtype[data-tid="tea"]');
    await tea.locator('[data-tname]').fill('Çay');
    await tea.locator('[data-tname]').press('Tab');
    await page.waitForFunction(() => document.querySelector('.dtype[data-tid="tea"] [data-tname]').value === 'Çay');
    await tea.locator('[data-tcolor="#F5B544"]').click();
    await page.waitForFunction(() => document.querySelector('.dtype[data-tid="tea"] .dt-ico').style.background.includes('245'));
    await tea.locator('[data-addsize]').click();
    await page.locator('#sizeLabel').fill('Big glass');
    await page.locator('#sizeMl').fill('150');
    await page.locator('#saveSize').click();
    await page.locator('.dtype[data-tid="tea"] .pill', { hasText: 'Big glass 150 ml' }).waitFor();
    await page.locator('.dtype[data-tid="tea"] [data-rmsize="500"]').click();
    await page.locator('.toast span', { hasText: 'Removed the 500 ml' }).waitFor();
    // add a type, remove cola
    await page.locator('#addType').click();
    await page.locator('#typeName').fill('Juice');
    await page.locator('#saveType').click();
    await page.locator('.dtype .dt-name[value="Juice"]').waitFor();
    await page.locator('.dtype[data-tid="cola"] [data-hide]').click();
    await page.locator('#hiddenTypes').waitFor();
    eq(await page.locator('#drinkTypes .dtype').count(), 3, 'tea, coffee, juice');

    // Today: the chips follow Settings
    await page.goto(url + '#/water');
    await page.waitForSelector('#kindChips');
    const names = await page.locator('#kindChips [data-type]').allInnerTexts();
    eq(names.join(','), 'Water,Çay,Coffee,Juice', 'chips follow settings');
    await page.locator('#kindChips [data-type="tea"]').click();
    eq(await page.locator('#cupGrid .cup').count(), 4, 'tea sizes after the changes');
    // a removed drink stays in the history
    await page.goto(url + '#/calendar/day/2026-12-02');
    await page.waitForSelector('#dayList');
    assert((await text(page, '#dayList')).includes('Cola · 330 ml'), 'old cola still listed');

    // backup keeps each drink's type and the drink list
    await page.goto(url + '#/settings');
    await page.waitForSelector('#saveBk');
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#saveBk').click()]);
    const data = JSON.parse(fs.readFileSync(await download.path(), 'utf8'));
    eq(data.drinks.filter((d) => d.type === 'tea').length, 1, 'tea saved as tea');
    await page.locator('.toast span', { hasText: 'Saved tracker-backup' }).waitFor();   // the page redraws after saving
    page.on('dialog', (d) => d.accept());
    await page.locator('#loadBk').setInputFiles(await download.path());
    await page.locator('.toast span', { hasText: 'Backup loaded' }).waitFor();
    await page.goto(url + '#/water');
    await page.waitForSelector('#otherStrip');
    eq(await text(page, '#totalNum'), '0.75', 'water after loading');
    assert((await text(page, '#otherLegend')).includes('1 çay'), 'tea after loading');
    eq(errors.length, 0, 'no errors: ' + errors.join(' | '));
  } finally { await close(); }
};
