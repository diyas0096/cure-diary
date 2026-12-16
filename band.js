(function bandModule() {
  'use strict';

  let inboxOpen = false;
  let selectedId = null;
  let revealedId = null;
  const icon = (name, size) => window.CurePulse.icon(name, size);

  function modelName(device = S.data?.d) {
    return device?.name && device.name !== 'Cure Band 4F2A' ? device.name : 'Pulse Band';
  }

  function lastSync(stamp) {
    const date = new Date(stamp);
    if (!stamp || !Number.isFinite(date.getTime())) return '—';
    if (date.toDateString() === new Date().toDateString()) return tm(stamp);
    return date.toLocaleString('ru-RU', {day:'numeric', month:'short', hour:'2-digit', minute:'2-digit'});
  }

  function readings(paired) {
    const metrics = [
      ['pulse', 'Пульс', 'pulse', value => `${ru(value)} уд/мин`],
      ['sleep', 'Сон', 'moon', hm],
      ['steps', 'Шаги', 'steps', ru]
    ];
    return `<section class="band-today" aria-labelledby="band-today"><h2 id="band-today">Сегодня</h2>
      <ul class="band-metrics">${metrics.map(([key,label,glyph,format]) => {
        const values = paired ? series(key) : [];
        const current = values[values.length - 1];
        return `<li class="band-${key}"><span class="band-glyph">${icon(glyph,19)}</span>
          <strong>${label}</strong><span class="band-trend" title="Динамика за неделю">${spark(values)}</span>
          <b>${Number.isFinite(current) ? format(current) : '—'}</b></li>`;
      }).join('')}</ul></section>`;
  }

  function controls(paired) {
    if (!paired) {
      if (S.scan === 1) return '<p class="band-scanning" role="status"><span class="spin"></span>Поиск виртуального браслета…</p>';
      if (S.scan === 2) return `<button class="band-primary" data-pair>${icon('bt')} Подключить Pulse Band</button>`;
      return `<button class="band-primary" data-scan>${icon('bt')} Подключить браслет</button>`;
    }
    return `<button class="band-primary" data-band-find>${icon('signal')} Найти браслет</button>
      <button class="band-unpair" data-unpair>Отключить браслет</button>
      <dialog class="band-dialog" aria-labelledby="band-signal-title">
        <div class="band-rings"><span>${icon('signal',45)}</span></div>
        <h2 id="band-signal-title">Браслет подаёт сигнал</h2>
        <p>Экран ${esc(modelName())} мигает.<br>Остановите сигнал, когда найдёте его.</p>
        <button class="band-primary" type="button" data-band-stop autofocus>Остановить сигнал</button>
      </dialog>`;
  }

  function dashboard() {
    const device = S.data.d;
    const paired = Boolean(device?.on);
    const battery = Math.round(Math.min(100,Math.max(0, Number(device?.bat) || 0)));
    const syncText = paired ? lastSync(device.sync) : '—';
    return `<main class="band-page pulse-page">
      <div class="band-heading"><button class="band-circle" aria-label="Назад" data-pulse-back>${icon('back')}</button>
        <h1>Мой браслет</h1>
        ${paired ? `<button class="band-bell" aria-label="Уведомления" title="Уведомления" data-band-notifications>${icon('bell')}</button>` : ''}
        ${window.CurePulse.themeButton()}</div>
      <div class="band-product"><img class="band-photo" src="assets/pulse-band.png" alt="Виртуальный фитнес-браслет Pulse Band" width="350" height="232">
        <div class="band-product-info"><div class="band-model"><h2>${esc(modelName(device))}</h2>
          <span class="band-status${paired?' is-paired':''}">${paired?'Подключён':'Отключён'}</span></div>
          <p>Виртуальный браслет</p>
          <div class="band-state">
            <span class="band-charge" aria-label="Заряд ${paired ? battery+'%' : 'неизвестен'}"><i aria-hidden="true"><b style="width:${paired?battery:0}%"></b></i>
              ${paired?battery+'%':'—'}</span>
            <button type="button" ${paired?'data-sync':'disabled'} aria-label="Синхронизировать. Последняя синхронизация: ${syncText}" title="Синхронизировать">
              ${icon('refresh',20)} <span>Синхронизация</span><strong>${syncText}</strong></button>
          </div></div></div>
      ${readings(paired)}<div class="band-controls">${controls(paired)}</div></main>`;
  }

  function inboxMarkup() {
    const now = new Date();
    const reminders = window.CurePlan.remindersForToday(S.data, now);
    const privatePreview = S.data.s?.hide === true;
    if (!reminders.some(item=>item.id===selectedId)) {
      const t = tm(now);
      selectedId = (reminders.find(item=>!item.done && item.time>=t) || reminders.find(item=>!item.done) || reminders[0])?.id || null;
      revealedId = null;
    }
    return `<main class="band-page pulse-page band-inbox">
      <div class="band-inbox-bar">${window.CurePulse.header('Уведомления')}<button type="button" class="band-circle" data-band-add aria-label="Добавить напоминание">${icon('plus',20)}</button></div>
      <section><div class="band-inbox-heading"><h2>Напоминания</h2><time>${now.toLocaleDateString('ru-RU',{day:'numeric',month:'long'})}</time></div>
        ${reminders.length?`<ul class="band-alerts">${reminders.map((item,index)=>{
          const selected = selectedId===item.id;
          const revealed = !privatePreview || (selected && revealedId===item.id);
          const state = item.done?'Выполнено':item.once?'Один раз':'Ежедневно';
          return `<li><button type="button" class="band-alert" data-band-index="${index}" aria-pressed="${selected}">
            <span class="band-glyph">${icon('bell',19)}</span><span class="band-alert-label">
              <strong${selected?' class="band-display-text"':''}>${revealed?esc(item.text):(selected?'Текст скрыт':'Напоминание')}</strong>
              <small><time${selected?' class="band-display-time"':''}>${esc(item.time)}</time> · ${state}</small></span>${icon('right',18)}</button>
            ${selected && privatePreview?`<div class="band-alert-actions"><button type="button" data-band-reveal aria-pressed="${revealed}">${revealed?'Скрыть текст':'Показать текст'}</button>
              ${revealed?'<button type="button" data-band-details>Подробнее</button>':''}</div>`:''}</li>`;
        }).join('')}</ul>`:'<p class="band-inbox-empty">Пока нет напоминаний на сегодня.</p>'}
      </section><p class="band-footnote">Напоминания работают, пока приложение открыто.</p>
      <button class="band-primary" type="button" data-band-plan>${icon('back')} Вернуться в план</button>
    </main>`;
  }

  function openInbox() {
    inboxOpen = true;
    selectedId = null;
    revealedId = null;
    if (S.view === 'device') render();
    else go('device',{resumeDevice:true});
  }

  function bind() {
    if (S.view !== 'device') {
      inboxOpen=false;
      selectedId=revealedId=null;
      return;
    }
    const main = document.querySelector('main.band-page');
    if (!main) return;
    const back = main.querySelector('[data-pulse-back]');
    if (back) back.onclick = () => {
      if (inboxOpen) {inboxOpen=false; selectedId=revealedId=null; render();}
      else go(S.deviceBack || 'prof');
    };
    if (!inboxOpen) {
      const find = main.querySelector('[data-band-find]');
      if (find) {
        const dialog=main.querySelector('.band-dialog');
        find.onclick=()=>dialog.showModal();
        dialog.querySelector('[data-band-stop]').onclick=()=>dialog.close();
        dialog.onclose=()=>{if(find.isConnected)find.focus();};
        main.querySelector('[data-band-notifications]').onclick=openInbox;
      }
      return;
    }

    main.querySelector('[data-band-plan]').onclick=()=>go('plan');
    main.querySelector('[data-band-add]').onclick=()=>window.CurePlan.addReminder();
    const reminders=window.CurePlan.remindersForToday(S.data,new Date());
    main.querySelectorAll('[data-band-index]').forEach(button=>{
      button.onclick=()=>{
        const item=reminders[Number(button.dataset.bandIndex)];
        if (!item) return;
        if (S.data.s?.hide !== true) {
          window.CurePlan.openReminder(item.id,'device');
          return;
        }
        selectedId=item.id;
        revealedId=null;
        render();
        document.querySelector('[data-band-reveal]')?.focus({preventScroll:true});
      };
    });
    const reveal=main.querySelector('[data-band-reveal]');
    if (reveal) reveal.onclick=()=>{
      revealedId = revealedId===selectedId ? null : selectedId;
      render();
      document.querySelector('[data-band-reveal]')?.focus({preventScroll:true});
    };
    const detail=main.querySelector('[data-band-details]');
    if (detail) detail.onclick=()=>window.CurePlan.openReminder(selectedId,'device');
  }

  window.CureBand = {render:()=>inboxOpen?inboxMarkup():dashboard(),bind,openInbox,modelName};
})();
