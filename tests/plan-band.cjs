const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.CURE_PLAYWRIGHT || 'playwright');

const app = pathToFileURL(path.join(__dirname, '..', 'Cure.html')).href;
const goals = { age: '25', pulse: '68', sleep: '8', steps: '6500', water: '6' };
const reminder = 'Выпить стакан воды';
const updatedReminder = 'Прогуляться после обеда';
const note = 'Обсудить записи дневника на следующем приёме';

async function run(browser) {
  const context = await browser.newContext({
    viewport: { width: 320, height: 720 },
    locale: 'ru-RU', timezoneId: 'Asia/Qyzylorda', reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  page.setDefaultTimeout(7500);
  const errors = [], remoteDataRequests = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route(/^https?:/, route => {
    if (route.request().url().includes('supabase')) remoteDataRequests.push(route.request().url());
    return route.abort();
  });
  const element = selector => page.locator(selector);
  const click = selector => element(selector).click();
  const tab = name => click('nav [data-tab="' + name + '"]');
  const form = kind => element('[data-plan-form="' + kind + '"]');
  const submit = async kind => {
    await form(kind).locator('[type="submit"]').click();
    await form(kind).waitFor({ state: 'detached' });
  };
  const textVisible = text => page.getByText(text, { exact: true }).first().waitFor();
  const layoutFits = async () => {
    assert.equal(await element('main').evaluate(main => main.scrollWidth <= main.clientWidth + 1), true,
      'The screen should fit the viewport without horizontal scrolling');
  };

  try {
    await page.goto(app);
    await click('[data-mode="up"]');
    await click('[data-fake]');
    const login = await element('#iin').inputValue();
    const password = 'PlanTest2026!';
    for (const [id, value] of Object.entries({
      last: 'Дневник', first: 'Тест', phone: '77000000000', pw: password, pw2: password,
    })) await element('#' + id).fill(value);
    await click('#sub');
    await tab('plan');
    await click('[data-plan-open="goals"]');
    for (const [name, value] of Object.entries(goals)) await form('goals').locator('[name="' + name + '"]').fill(value);
    await submit('goals');
    await layoutFits();
    await tab('home');
    await click('[data-q]');
    await page.getByText(/стакан воды.*Сохранено на устройстве/).waitFor();
    await tab('plan');
    const water = page.getByRole('progressbar', { name: 'Вода, выполнено сегодня' });
    assert.equal(await water.getAttribute('value'), '1');
    assert.equal(await water.getAttribute('max'), goals.water);

    await click('[data-plan-open="reminder"]');
    await form('reminder').locator('[name="time"]').fill('08:00');
    await form('reminder').locator('[name="text"]').fill(reminder);
    await submit('reminder');
    await textVisible(reminder);
    await click('[data-plan-open="note"]');
    await form('note').locator('[name="kind"]').selectOption('doctor');
    await form('note').locator('[name="text"]').fill(note);
    await submit('note');
    await textVisible(note);
    const persisted = await page.evaluate(() => localStorage.getItem('cure.db'));
    assert.ok(persisted);
    for (const secret of [note, reminder, password]) assert.ok(!persisted.includes(secret));

    await click('[data-plan-toggle]');
    await page.waitForFunction(() => document.querySelector('[data-plan-toggle]')?.getAttribute('aria-pressed') === 'true');
    await page.reload();
    await element('#login').fill(login);
    await element('#pw').fill(password);
    await click('#sub');
    await tab('plan');
    await textVisible(note);
    assert.equal(await element('[data-plan-toggle]').getAttribute('aria-pressed'), 'true');
    await click('[data-plan-toggle]');
    await page.waitForFunction(() => document.querySelector('[data-plan-toggle]')?.getAttribute('aria-pressed') === 'false');
    await click('[data-plan-open="goals"]');
    for (const [name, value] of Object.entries(goals)) {
      assert.equal(await form('goals').locator('[name="' + name + '"]').inputValue(), value);
    }
    await submit('goals');

    await click('[data-go="device"]');
    await click('[data-scan]');
    await click('[data-pair]');
    await click('[data-sync]');
    await page.getByText(/Синхронизировано.*Сохранено на устройстве/).waitFor();
    await click('[data-band-find]');
    await textVisible('Браслет подаёт сигнал поиска.');
    await click('[data-band-notifications]');
    await layoutFits();

    // Band preview, plan edits, and unlink checks follow the same saved profile.
    await assertBandAndEdits(page, { click, form, submit, textVisible, layoutFits });

    assert.deepEqual(remoteDataRequests, []);
    assert.deepEqual(errors, []);
    console.log('PASS: local goals, water progress, reminders, encrypted notes, re-login, virtual bracelet and notifications.');
  } finally {
    await context.close();
  }
}

async function assertBandAndEdits(page, { click, form, submit, textVisible, layoutFits }) {
  const message = page.locator('.band-display-text');
  const time = page.locator('.band-display-time');
  assert.equal(await time.innerText(), '08:00');
  assert.equal(await message.innerText(), 'Текст скрыт');
  await click('[data-band-reveal]');
  assert.equal(await message.innerText(), reminder);
  assert.equal(await page.locator('.band-page img').first().evaluate(img => img.complete && img.naturalWidth > 0), true);
  await page.setViewportSize({ width: 1250, height: 850 });
  await layoutFits();

  await page.getByRole('button', { name: 'Назад' }).click();
  await click('[data-plan-edit-reminder]');
  await form('reminder').locator('[name="time"]').fill('13:30');
  await form('reminder').locator('[name="text"]').fill(updatedReminder);
  await submit('reminder');
  await textVisible(updatedReminder);
  await click('[data-plan-edit-note]');
  const anotherNote = 'Взять дневник на встречу';
  await form('note').locator('[name="kind"]').selectOption('personal');
  await form('note').locator('[name="text"]').fill(anotherNote);
  await submit('note');
  await textVisible(anotherNote);
  await click('[data-go="device"]');
  await click('[data-band-notifications]');
  await click('[data-band-reveal]');
  assert.equal(await message.innerText(), updatedReminder);
  assert.equal(await time.innerText(), '13:30');

  await page.getByRole('button', { name: 'Назад' }).click();
  for (const kind of ['reminder', 'note']) {
    await click('[data-plan-edit-' + kind + ']');
    page.once('dialog', dialog => dialog.accept());
    await form(kind).locator('[data-plan-delete]').click();
    await form(kind).waitFor({ state: 'detached' });
    assert.equal(await page.locator('[data-plan-edit-' + kind + ']').count(), 0);
  }
  await click('[data-go="device"]');
  await click('[data-band-notifications]');
  await textVisible('Пока нет напоминаний на сегодня.');
  await click('[data-band-plan]');
  await page.locator('[data-plan-open="reminder"]').waitFor();
  await click('[data-go="device"]');
  await click('[data-unpair]');
  await page.locator('[data-scan]').waitFor();
  assert.equal(await page.locator('[data-band-notifications]').count(), 0);
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CURE_BROWSER_PATH });
  try { await run(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });