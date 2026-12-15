// Run with --large to exercise an export slightly larger than 602,199 KiB.
const { chromium } = require(process.env.CURE_PLAYWRIGHT || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = path.join(__dirname, '..');
const large = process.argv.includes('--large');
const mib = 1024 * 1024;
const timeout = large ? 240_000 : 20_000;

function record(type, day, value, unit) {
  const timestamp = day + ' 09:30:00 +0500';
  return `<Record type="${type}" sourceName="Apple Watch" unit="${unit}" startDate="${timestamp}" endDate="${day} 09:35:00 +0500" value="${value}"/>\n`;
}

function exportFixture(filename, targetSize) {
  const ignored = record('HKQuantityTypeIdentifierActiveEnergyBurned', '2023-01-09', 4, 'kcal');
  // Mix unsupported samples with common, repeated step intervals from the same day.
  // Only the selected day's 125 steps should reach the diary.
  const mixed = ignored.repeat(15) + record('HKQuantityTypeIdentifierStepCount', '2023-01-09', 8, 'count');
  const chunk = Buffer.from(mixed.repeat(Math.ceil(mib / Buffer.byteLength(mixed))));
  const fd = fs.openSync(filename, 'wx');
  try {
    fs.writeSync(fd, '<?xml version="1.0" encoding="UTF-8"?>\n<HealthData locale="ru_KZ">\n');
    for (let n = 0; n < targetSize; n += chunk.length) fs.writeSync(fd, chunk);
    const restingPulse = 'HKQuantityTypeIdentifierRestingHeartRate';
    fs.writeSync(fd, record(restingPulse, '2023-01-09', 68, 'count/min'));
    fs.writeSync(fd, record(restingPulse, '2023-01-10', 71, 'count/min'));
    fs.writeSync(fd, record(restingPulse, '2023-01-11', 77, 'count/min'));
    fs.writeSync(fd, record('HKQuantityTypeIdentifierStepCount', '2023-01-10', 125, 'count'));
    fs.writeSync(fd, '</HealthData>');
  } finally {
    fs.closeSync(fd);
  }
}

async function run() {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'cure-apple-import-'));
  const fixture = path.join(folder, 'данные-с-часов.xml');
  const excluded = [
    ['route_example.gpx', '<gpx version="1.1"><trk/></gpx>', /GPX|маршрут/i],
    ['export_cda.xml', '<ClinicalDocument xmlns="urn:hl7-org:v3"></ClinicalDocument>', /CDA|клиническ/i],
    ['unrelated.xml', '<shopping><item>example</item></shopping>', /Apple|HealthData|XML/i]
  ];
  let browser;
  try {
    exportFixture(fixture, large ? 602_200 * 1024 : 4 * mib);
    for (const [filename, content] of excluded) fs.writeFileSync(path.join(folder, filename), content);
    browser = await chromium.launch({executablePath: process.env.CURE_BROWSER_PATH, headless: true});
    const ctx = await browser.newContext({viewport:{width:390, height:844}, locale:'ru-RU', timezoneId:'Asia/Qyzylorda'});
    const page = await ctx.newPage();
    page.setDefaultTimeout(10_000);
    const errors = [], outgoing = [];
    page.on('pageerror', error => errors.push(error.message));
    await ctx.route(/^https?:/, route => {
      const req = route.request();
      if (req.method() !== 'GET' || req.url().includes('supabase')) outgoing.push(new URL(req.url()).host);
      return route.abort();
    });
    await page.goto(pathToFileURL(path.join(root, 'Cure.html')).href);
    await page.locator('[data-mode="up"]').click();
    await page.locator('[data-fake]').click();
    const login = await page.locator('#iin').inputValue();
    const password = 'TestApple2027!';
    for (const [field, value] of Object.entries({
      last:'Тестовый', first:'Импорт', phone:'77000000000', pw:password, pw2:password
    })) await page.locator('#' + field).fill(value);
    await page.locator('#sub').click();
    await page.locator('[data-tab="prof"]').last().click();
    await page.locator('[data-go="data"]').click();
    const input = page.locator('#xf');
    assert.match(await input.getAttribute('accept'), /\.xml/i);

    for (const [filename, , pattern] of excluded) {
      await input.setInputFiles(path.join(folder, filename));
      const message = page.locator('[data-import-error]');
      await message.waitFor();
      assert.match(await message.innerText(), pattern);
      assert.equal(await page.locator('[data-doimp]').count(), 0);
    }

    const confirm = page.locator('[data-doimp]');
    const cancel = page.locator('[data-cancel]');
    const progress = page.locator('[data-import-progress]');
    const preview = page.locator('[data-import-preview]');
    if (large) {
      await input.setInputFiles(fixture);
      await progress.waitFor();
      await cancel.click();
      await progress.waitFor({state:'detached'});
      assert.equal(await preview.count(), 0);
    }

    await input.setInputFiles(fixture);
    await preview.waitFor({timeout});
    assert.match(await preview.innerText(), /71/);
    await cancel.click();
    assert.equal(await confirm.count(), 0);
    assert.equal(await preview.count(), 0);
    // A second selection must work even when the browser receives the exact same file.
    await input.setInputFiles(fixture);
    await preview.waitFor({timeout});
    const filters = [page.locator('[data-import-from]'), page.locator('[data-import-to]')];
    assert.equal(await filters[0].inputValue(), '2023-01-09');
    assert.equal(await filters[1].inputValue(), '2023-01-11');
    for (const date of filters) await date.fill('2023-01-10');
    assert.match(await page.locator('[data-import-summary]').innerText(), /\b1\b/);
    assert.doesNotMatch(await preview.innerText(), /\b(?:68|77)\b/);
    await confirm.click();
    await page.locator('[data-met="pulse"]').waitFor();
    assert.match(await page.locator('.top').innerText(), /2023/);
    await page.locator('[data-met="pulse"]').click();
    await page.locator('[data-tbl]').click();
    const history = page.locator('table.tbl');
    assert.match(await history.innerText(), /\b71\b/);
    assert.match(await history.innerText(), /Apple Health/);
    assert.doesNotMatch(await history.innerText(), /\b(?:68|77)\b/);

    await page.reload();
    await page.locator('#login').fill(login);
    await page.locator('#pw').fill(password);
    await page.locator('#sub').click();
    await page.locator('nav [data-tab="dyn"]').click();
    await page.locator('[data-history-date]').fill('2023-01-10');
    await page.locator('[data-met="steps"]').click();
    await page.locator('[data-tbl]').click();
    assert.match(await history.innerText(), /\b125\b/);
    assert.match(await history.innerText(), /Apple Health/);
    assert.deepEqual(outgoing, []);
    assert.deepEqual(errors, []);
    console.log('PASS offline Apple Health import, selection and history after reload; XML input ' +
      (fs.statSync(fixture).size / mib).toFixed(1) + ' MiB');
  } finally {
    try {
      if (browser) await browser.close();
    } finally {
      for (const filename of [fixture, ...excluded.map(([name]) => path.join(folder, name))]) {
        if (fs.existsSync(filename)) fs.unlinkSync(filename);
      }
      fs.rmdirSync(folder);
    }
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
