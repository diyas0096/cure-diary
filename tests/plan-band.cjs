const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.CURE_PLAYWRIGHT || 'playwright');

const app = pathToFileURL(path.join(__dirname, '..', 'Cure.html')).href;
const goals = { age: '25', pulse: '68', sleep: '8', steps: '6500', water: '6' };
const reminder = 'Выпить стакан воды';
const updatedReminder = 'Прогуляться после обеда';
const noteTitle = 'Совет врача';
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
    await page.clock.setFixedTime(new Date('2026-12-15T07:00:00+05:00'));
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
    await click('[data-pulse-theme="dark"]');
    assert.equal(await element('html').getAttribute('data-theme'), 'dark');
    await click('[data-plan-open="goals"]');
    for (const [name, value] of Object.entries(goals)) await form('goals').locator('[name="' + name + '"]').fill(value);
    const age = form('goals').locator('[name="age"]');
    await page.getByRole('button', {name:'Увеличить: Возраст'}).click();
    assert.equal(await age.inputValue(), '26');
    await page.getByRole('button', {name:'Уменьшить: Возраст'}).click();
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
    await form('note').getByText('От врача', {exact:true}).click();
    await form('note').locator('[name="title"]').fill(noteTitle);
    await form('note').locator('[name="text"]').fill(note);
    await submit('note');
    await textVisible(noteTitle);
    const persisted = await page.evaluate(() => localStorage.getItem('cure.db'));
    assert.ok(persisted);
    for (const secret of [note, noteTitle, reminder, password]) assert.ok(!persisted.includes(secret));

    await click('[data-plan-detail]');
    await click('[data-plan-toggle]');
    await page.waitForFunction(() => document.querySelector('[data-plan-toggle]')?.getAttribute('aria-pressed') === 'true');
    await page.reload();
    await element('#login').fill(login);
    await element('#pw').fill(password);
    await click('#sub');
    await tab('plan');
    await textVisible(noteTitle);
    assert.equal(await element('html').getAttribute('data-theme'), 'dark');
    await click('[data-pulse-theme="light"]');
    assert.equal(await element('html').getAttribute('data-theme'), 'light');
    await click('[data-plan-detail]');
    assert.equal(await element('[data-plan-toggle]').getAttribute('aria-pressed'), 'true');
    await click('[data-plan-toggle]');
    await page.waitForFunction(() => document.querySelector('[data-plan-toggle]')?.getAttribute('aria-pressed') === 'false');
    await click('[data-pulse-back]');
    await click('[data-plan-open="goals"]');
    for (const [name, value] of Object.entries(goals)) {
      assert.equal(await form('goals').locator('[name="' + name + '"]').inputValue(), value);
    }
    await submit('goals');

    await click('[data-tab="prof"]');
    await click('[data-go="device"]');
    await click('[data-scan]');
    await click('[data-pair]');
    await click('[data-sync]');
    await page.getByText(/Синхронизировано.*Сохранено на устройстве/).waitFor();
    await click('[data-band-find]');
    await page.getByRole('dialog').waitFor();
    await textVisible('Браслет подаёт сигнал');
    await click('[data-band-stop]');
    await page.getByRole('dialog').waitFor({state:'hidden'});
    const photo=page.locator('.band-page img');
    await photo.evaluate(img=>img.decode());
    assert.ok(await photo.evaluate(img=>img.naturalWidth > 0));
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

  await page.setViewportSize({ width: 1250, height: 850 });
  await layoutFits();

  await click('[data-band-details]');
  await textVisible(reminder);
  await click('[data-pulse-back]');
  await message.waitFor();
  await click('[data-pulse-back]');
  await click('[data-pulse-back]');
  await page.getByRole('heading',{name:'Профиль',exact:true}).waitFor();
  await click('[data-go="device"]');
  await click('[data-band-notifications]');
  await click('[data-band-plan]');
  await click('[data-plan-detail]');
  await click('[data-plan-edit-reminder]');
  await form('reminder').locator('[name="time"]').fill('13:30');
  await form('reminder').getByText('Один раз', {exact:true}).click();
  await form('reminder').locator('[name="text"]').fill(updatedReminder);
  await submit('reminder');
  await textVisible(updatedReminder);
  await page.getByText(/Один раз.*15 декабря/).waitFor();
  await click('[data-pulse-back]');
  await click('[data-plan-edit-note]');
  assert.equal(await form('note').locator('[name="title"]').inputValue(), noteTitle);
  assert.equal(await form('note').locator('[name="text"]').inputValue(), note);
  const anotherNote = 'Взять дневник на встречу';
  await form('note').getByText('Личная', {exact:true}).click();
  await form('note').locator('[name="title"]').fill('Встреча');
  await form('note').locator('[name="text"]').fill(anotherNote);
  await submit('note');
  await textVisible('Встреча');
  await click('[data-go="device"]');
  await click('[data-band-notifications]');
  await click('[data-band-reveal]');
  assert.equal(await message.innerText(), updatedReminder);
  assert.equal(await time.innerText(), '13:30');

  await page.clock.setFixedTime(new Date('2026-12-16T07:00:00+05:00'));
  await click('[data-pulse-back]');
  await click('[data-band-notifications]');
  await textVisible('Пока нет напоминаний на сегодня.');
  await click('[data-band-plan]');
  await click('[data-plan-list="inbox"]');
  await click('[data-plan-detail]');
  page.once('dialog', dialog => dialog.accept());
  await click('[data-plan-delete]');
  await textVisible('Пока нет напоминаний.');
  await click('[data-pulse-back]');
  await click('[data-plan-edit-note]');
  page.once('dialog', dialog => dialog.accept());
  await click('[data-plan-delete]');
  await form('note').waitFor({state:'detached'});
  assert.equal(await page.locator('[data-plan-edit-note]').count(), 0);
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
