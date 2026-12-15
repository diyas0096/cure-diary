(() => {
  'use strict';

  let stopSignal;

  function lastSync(device) {
    if (!device?.sync) return 'Ещё не было';
    const date = new Date(device.sync);
    if (!Number.isFinite(date.getTime())) return 'Ещё не было';
    return date.toLocaleString('ru-RU', {
      day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
    });
  }

  function render() {
    const device = S.data.d;
    const paired = Boolean(device?.on);
    const model = paired && device.name ? device.name : 'Cure Band 4F2A';
    const charge = Math.min(100, Math.max(0, Number(device?.bat) || 0));
    const hero = `<figure class="band-hero">
      <div class="band-photo">
        <img src="assets/cure-band.webp" alt="Модель виртуального фитнес-браслета Cure Band">
        <span class="band-signal-wave" aria-hidden="true"></span>
      </div>
      <figcaption class="band-caption">
        <div class="band-model"><p class="mut">Виртуальный браслет</p><h1>${esc(model)}</h1></div>
        <span class="band-status${paired ? ' is-paired' : ''}">${paired ? 'Подключён' : 'Отключён'}</span>
      </figcaption>
    </figure>`;
    if (!paired) {
      let discovery;
      if (S.scan === 1) {
        discovery = '<div class="band-scanning" role="status"><div class="spin"></div>Поиск виртуального браслета…</div>';
      } else if (S.scan === 2) {
        discovery = `<div class="card band-discovery"><span>${ic('watch')} Найден Cure Band 4F2A</span>
          <button class="btn w" type="button" data-pair>Подключить ${ic('check')}</button></div>`;
      } else {
        discovery = `<button class="btn w" type="button" data-scan>${ic('bt')} Найти браслет</button>`;
      }
      return `<main class="band-page">${hdr(['Мой браслет',S.deviceBack||'prof'])}${hero}
        <p class="band-explain mut">В деморежиме браслет имитирует пульс, сон и шаги.</p>${discovery}</main>`;
    }

    return `<main class="band-page">${hdr(['Мой браслет',S.deviceBack||'prof'])}${hero}
      <div class="card band-readings"><dl>
        <div><dt>Заряд</dt><dd><span class="band-battery" aria-hidden="true"><i style="width:${charge}%"></i></span>${charge}%</dd></div>
        <div><dt>Последняя синхронизация</dt><dd>${lastSync(device)}</dd></div>
      </dl></div>
      <div class="band-actions">
        <button class="btn o band-action" type="button" data-band-find>${ic('bt')} Найти браслет</button>
        <button class="btn o band-action" type="button" data-band-notifications aria-expanded="false" aria-controls="band-notifications">${ic('book')} Уведомления</button>
      </div>
      <p class="mut band-signal-status" role="status" data-band-signal></p>
      <section class="card band-inbox" id="band-notifications" hidden aria-label="Уведомления браслета"></section>
      <button class="btn w" type="button" data-sync>${ic('refresh')} Синхронизировать</button>
      <button class="ghost band-unpair" type="button" data-unpair>Отключить браслет</button>
    </main>`;
  }

  function runSignal(page, button) {
    stopSignal?.();
    const hero = page.querySelector('.band-hero');
    const status = page.querySelector('[data-band-signal]');
    hero.classList.add('band-ringing');
    button.disabled = true;
    status.textContent = 'Браслет подаёт сигнал поиска.';
    const timer = setTimeout(() => {
      hero.classList.remove('band-ringing');
      button.disabled = false;
      status.textContent = 'Сигнал завершён.';
      stopSignal = undefined;
    }, 3200);
    stopSignal = () => {
      clearTimeout(timer);
      hero.classList.remove('band-ringing');
      button.disabled = false;
    };
  }

  function openInbox(inbox) {
    const now = new Date();
    const reminders = window.CurePlan.remindersForToday(S.data, now);
    const heading = '<h2>Напоминания на сегодня</h2>';
    if (!reminders.length) {
      inbox.innerHTML = heading + '<p class="mut">Пока нет напоминаний на сегодня.</p><button type="button" class="ghost" data-band-plan>Добавить в «Мой план»</button>';
      inbox.querySelector('[data-band-plan]').onclick = () => go('plan');
      return;
    }

    const timeNow = tm(now);
    let selected = reminders.findIndex(r => !r.done && r.time >= timeNow);
    if (selected < 0) selected = reminders.findIndex(r => !r.done);
    if (selected < 0) selected = 0;
    const privatePreview = S.data.s?.hide === true;
    let revealed = !privatePreview;
    inbox.innerHTML = heading + `<div class="band-display" aria-live="polite" aria-atomic="true">
        <span class="band-display-label">Экран браслета</span>
        <strong class="band-display-time"></strong>
        <p class="band-display-text"></p>
      </div>
      ${privatePreview ? '<button type="button" class="ghost band-reveal" data-band-reveal></button>' : ''}
      <ul class="band-reminders">
        ${reminders.map((r, i) => `<li><button type="button" class="band-reminder" data-band-index="${i}" aria-pressed="false">
          <time>${esc(r.time)}</time><span>${privatePreview ? 'Напоминание' : esc(r.text)}</span>
          ${r.done ? '<small>Готово</small>' : ''}
        </button></li>`).join('')}
      </ul>`;

    const reveal = inbox.querySelector('[data-band-reveal]');
    const choices = Array.from(inbox.querySelectorAll('[data-band-index]'));
    function updateDisplay() {
      const r = reminders[selected];
      inbox.querySelector('.band-display-time').textContent = r.time;
      inbox.querySelector('.band-display-text').textContent = revealed ? r.text : 'Текст скрыт';
      choices.forEach((button, index) => button.setAttribute('aria-pressed', String(index === selected)));
      if (reveal) {
        reveal.textContent = revealed ? 'Скрыть текст' : 'Показать текст';
        reveal.setAttribute('aria-pressed', String(revealed));
      }
    }
    choices.forEach((button, i) => {
      button.onclick = () => {
        selected = i;
        revealed = !privatePreview;
        updateDisplay();
      };
    });
    if (reveal) reveal.onclick = () => { revealed = !revealed; updateDisplay(); };
    updateDisplay();
  }

  function bind() {
    stopSignal?.();
    stopSignal = undefined;
    if (S.view !== 'device') return;
    const page = document.querySelector('.band-page');
    const find = page?.querySelector('[data-band-find]');
    if (!find) return;
    find.onclick = () => runSignal(page, find);
    const toggle = page.querySelector('[data-band-notifications]');
    const inbox = page.querySelector('#band-notifications');
    toggle.onclick = () => {
      const open = inbox.hidden;
      inbox.hidden = !open;
      toggle.setAttribute('aria-expanded', String(open));
      if (open) openInbox(inbox);
      else inbox.replaceChildren();
    };
  }

  window.CureBand = { render, bind };
})();
