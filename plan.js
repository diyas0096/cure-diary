(() => {
  'use strict';

  const fields = [
    { key: 'age', label: 'Возраст, лет', min: 1, max: 120, step: 1 },
    { key: 'pulse', label: 'Обычный пульс, уд/мин', min: 30, max: 220, step: 1 },
    { key: 'sleep', label: 'Сон, ч в сутки', min: 0.1, max: 24, step: 0.1 },
    { key: 'steps', label: 'Шаги в день', min: 1, max: 100000, step: 1 },
    { key: 'water', label: 'Вода, стаканов по 250 мл', min: 1, max: 40, step: 1 }
  ];
  const types = { personal: 'Личная', doctor: 'От врача' };

  function remindersForToday(data, date = new Date()) {
    const todayKey = dk(date);
    return (data?.plan?.reminders ?? []).map(item => ({
      id: item.id, time: item.time, text: item.text, done: item.doneOn === todayKey
    })).sort((a, b) => a.time.localeCompare(b.time));
  }

  function pulseWeek(log, date) {
    const measurements = [];
    for (let i = 0; i < 7; i++) {
      const day = new Date(date);
      day.setDate(day.getDate() - i);
      const entry = log?.[dk(day)];
      if (!Number.isFinite(entry?.pulse)) continue;
      measurements.push({ value: entry.pulse, demo: ['demo', 'band'].includes(entry.src?.pulse) });
    }
    const own = measurements.filter(item => !item.demo);
    const used = own.length ? own : measurements;
    return {
      mean: used.length ? Math.round(used.reduce((sum, item) => sum + item.value, 0) / used.length) : null,
      demo: !own.length && used.length > 0
    };
  }

  function dailyProgress(key, label, unit, entry, goal) {
    const raw = entry[key];
    const hasValue = Number.isFinite(raw);
    const value = hasValue ? (key === 'water' ? raw * 4 : raw) : null;
    const display = hasValue ? value.toLocaleString('ru-RU', { maximumFractionDigits: 2 }) : '—';
    let detail = hasValue ? '' : 'Нет записи за сегодня';
    if (goal) detail = `Цель ${goal.toLocaleString('ru-RU')} ${unit}`;
    if (hasValue && ['band','demo'].includes(entry.src?.[key])) detail += detail ? ' · демо' : 'Демо';
    return `<div class="plan-stat"><h3>${label}</h3>
      <strong>${display}${hasValue ? ` <small>${unit}</small>` : ''}</strong>
      ${goal ? `<progress max="${goal}" value="${Math.min(value ?? 0, goal)}" aria-label="${label}, выполнено сегодня"></progress>` : ''}
      ${detail ? `<span class="mut">${detail}</span>` : ''}</div>`;
  }

  function goalsBody(data, date) {
    const plan = data.plan ?? {};
    const entry = data.log?.[dk(date)] ?? {};
    const weekly = pulseWeek(data.log, date);
    return `<div class="plan-stats">
      ${dailyProgress('sleep', 'Сон', 'ч', entry, plan.sleep)}
      ${dailyProgress('steps', 'Шаги', 'шаг.', entry, plan.steps)}
      ${dailyProgress('water', 'Вода', 'стак.', entry, plan.water)}
    </div>
    <dl class="plan-profile">
      <div><dt>Возраст, лет</dt><dd>${plan.age ?? '—'}</dd></div>
      <div><dt>Обычный пульс</dt><dd>${plan.pulse ? `${plan.pulse} <small>уд/мин</small>` : '—'}</dd></div>
      <div><dt>Пульс за 7 дней${weekly.demo ? ' · демо' : ''}</dt><dd>${weekly.mean === null ? '—' : `${weekly.mean} <small>уд/мин</small>`}</dd></div>
    </dl>`;
  }

  function actionButtons(editing, kind) {
    return `<div class="plan-actions">
      <button class="btn s" type="submit">Сохранить</button>
      <button class="ghost" type="button" data-plan-cancel>Отмена</button>
      ${editing && kind !== 'goals' ? '<button class="ghost plan-delete" type="button" data-plan-delete>Удалить</button>' : ''}
    </div>`;
  }

  function goalInputs(plan) {
    return `<div class="plan-fields">${fields.map(f => `<label>${f.label}
      <input name="${f.key}" type="number" min="${f.min}" max="${f.max}" step="${f.step}" inputmode="${f.step === 1 ? 'numeric' : 'decimal'}" value="${esc(plan[f.key] ?? '')}"></label>`).join('')}</div>`;
  }

  function reminderList(data, date) {
    const items = remindersForToday(data, date);
    if (!items.length) return '<p class="plan-empty">Добавьте первое ежедневное напоминание.</p>';
    return `<ul class="plan-list">${items.map(item => `<li class="${item.done ? 'plan-done' : ''}">
      <button type="button" class="plan-check" data-plan-toggle="${esc(item.id)}" aria-pressed="${item.done}" aria-label="${esc((item.done ? 'Снять отметку' : 'Отметить выполненным') + ' «' + item.text + '»')}">
        <span aria-hidden="true">${item.done ? '✓' : ''}</span></button>
      <div class="plan-item"><time>${esc(item.time)}</time><p>${esc(item.text)}</p>
        ${item.done ? '<small class="mut">Готово сегодня</small>' : ''}</div>
      <button type="button" class="ghost" data-plan-edit-reminder="${esc(item.id)}" aria-label="${esc('Изменить напоминание «' + item.text + '»')}">Изменить</button>
    </li>`).join('')}</ul>`;
  }

  function noteList(data) {
    const notes = data.plan?.notes ?? [];
    if (!notes.length) return '<p class="plan-empty">Здесь можно сохранить личную заметку или запись от врача.</p>';
    return `<ul class="plan-list">${notes.map(note => `<li><div class="plan-item">
      <span class="plan-note-kind">${types[note.kind] === types.doctor ? 'От врача' : 'Личная'}</span>
      <p>${esc(note.text)}</p></div>
      <button type="button" class="ghost" data-plan-edit-note="${esc(note.id)}" aria-label="Изменить заметку">Изменить</button>
    </li>`).join('')}</ul>`;
  }

  function entryForm(kind, item) {
    const reminding = kind === 'reminder';
    const textLabel = reminding ? 'Что нужно сделать' : 'Текст заметки';
    const title = reminding ? (item ? 'Изменить напоминание' : 'Новое напоминание') :
      (item ? 'Изменить заметку' : 'Новая заметка');
    const meta = reminding ? `<label>Время каждый день<input type="time" name="time" required value="${esc(item?.time ?? '')}"></label>` :
      `<label>Вид заметки<select name="kind"><option value="personal">Личная</option><option value="doctor" ${item?.kind === 'doctor' ? 'selected' : ''}>От врача</option></select></label>`;
    return `<form class="plan-form" data-plan-form="${kind}" data-id="${esc(item?.id ?? '')}" aria-label="${title}">
      <h3>${title}</h3>${meta}<label>${textLabel}<textarea name="text" rows="${reminding ? 2 : 4}" maxlength="${reminding ? 250 : 2000}" required>${esc(item?.text ?? '')}</textarea></label>
      ${actionButtons(!!item, kind)}</form>`;
  }

  function page() {
    const data = S.data, date = new Date();
    return `<main class="plan-page" data-plan-page data-date="${dk(date)}"><div class="top"><h1>Мой план</h1>
      <time class="mono">${date.toLocaleDateString('ru-RU',{day:'numeric',month:'long'})}</time></div>
      <section class="card plan-block" data-plan-section="goals"><div class="plan-head">
        <h2>Цели на день</h2><button type="button" class="ghost" data-plan-open="goals" aria-expanded="false">Настроить</button></div>
        <div data-plan-output>${goalsBody(data,date)}</div><div data-plan-editor></div></section>
      <div class="plan-columns">
        <section class="card plan-block" data-plan-section="reminder"><div class="plan-head"><h2>Напоминания</h2>
          <button type="button" class="plan-add" data-plan-open="reminder" aria-label="Добавить напоминание" aria-expanded="false">${ic('plus')}</button></div>
          <div data-plan-editor></div><div data-plan-output>${reminderList(data,date)}</div>
          <button type="button" class="ghost plan-band-link" data-go="device">${ic('watch')} Мой браслет ${ic('next')}</button></section>
        <section class="card plan-block" data-plan-section="note"><div class="plan-head"><h2>Заметки</h2>
          <button type="button" class="plan-add" data-plan-open="note" aria-label="Добавить заметку" aria-expanded="false">${ic('plus')}</button></div>
          <div data-plan-editor></div><div data-plan-output>${noteList(data)}</div></section>
      </div></main>${tabs()}`;
  }

  function refreshToday(now = new Date()) {
    const main = document.querySelector('[data-plan-page]');
    if (!main || !S.data) return;
    const key = dk(now);
    if (main.dataset.date !== key) {
      main.dataset.date = key;
      main.querySelector('.top time').textContent = now.toLocaleDateString('ru-RU',{day:'numeric',month:'long'});
      main.querySelector('[data-plan-section="reminder"] [data-plan-output]').innerHTML = reminderList(S.data,now);
    }
    const goals = main.querySelector('[data-plan-section="goals"] [data-plan-output]');
    const html = goalsBody(S.data,now);
    if (goals.renderedGoals !== html) {
      goals.innerHTML = html;
      goals.renderedGoals = html;
    }
  }

  function bindPlan() {
    const main = document.querySelector('[data-plan-page]');
    if (!main) return;
    let saving = false;
    function closeForm(section) {
      section.querySelector('[data-plan-editor]').replaceChildren();
      section.querySelector('[data-plan-open]').setAttribute('aria-expanded','false');
    }
    function showForm(section, kind, item) {
      const editor = section.querySelector('[data-plan-editor]');
      section.querySelector('[data-plan-open]').setAttribute('aria-expanded','true');
      editor.innerHTML = kind === 'goals'
        ? `<form class="plan-form" data-plan-form="goals" aria-label="Настроить личные цели"><h3>Личные цели</h3>${goalInputs(S.data.plan ?? {})}${actionButtons(false,kind)}</form>`
        : entryForm(kind,item);
      editor.querySelector('input,select,textarea').focus();
    }
    async function persist(section, mutate, message, focusId) {
      if (saving) return;
      saving = true;
      main.inert = true;
      const owner = S.user;
      try {
        S.data.plan ??= {};
        mutate(S.data.plan);
        const ok = await saveData();
        if (!main.isConnected || S.user !== owner || !ok) return;
        closeForm(section);
        const output = section.querySelector('[data-plan-output]');
        const kind = section.dataset.planSection, date = new Date();
        if (kind === 'goals') output.innerHTML = goalsBody(S.data,date);
        if (kind === 'reminder') output.innerHTML = reminderList(S.data,date);
        if (kind === 'note') output.innerHTML = noteList(S.data);
        main.inert = false;
        const focus = focusId && Array.from(output.querySelectorAll('[data-plan-toggle]')).find(button => button.dataset.planToggle === focusId);
        (focus || section.querySelector('[data-plan-open]')).focus({preventScroll:true});
        notifySaved(message);
      } finally {
        saving = false;
        main.inert = false;
      }
    }

    main.addEventListener('click', async event => {
      const button = event.target.closest('button'), section = button?.closest('[data-plan-section]');
      if (!section || saving) return;
      const kind = section.dataset.planSection, plan = S.data.plan ?? {};
      if (button.hasAttribute('data-plan-open')) {
        showForm(section,kind);
      } else if (button.hasAttribute('data-plan-cancel')) {
        closeForm(section);
        section.querySelector('[data-plan-open]').focus();
      } else if (button.hasAttribute('data-plan-edit-reminder') || button.hasAttribute('data-plan-edit-note')) {
        const item = kind === 'reminder' ? plan.reminders.find(r => r.id === button.dataset.planEditReminder)
          : plan.notes.find(n => n.id === button.dataset.planEditNote);
        if (item) showForm(section,kind,item);
      } else if (button.hasAttribute('data-plan-toggle')) {
        const id = button.dataset.planToggle, todayKey = dk(new Date());
        await persist(section,p => {
          const item = p.reminders.find(r => r.id === id);
          item.doneOn = item.doneOn === todayKey ? null : todayKey;
        },'Отметка обновлена',id);
      } else if (button.hasAttribute('data-plan-delete')) {
        const id = button.form.dataset.id, isReminder = kind === 'reminder';
        if (!window.confirm(isReminder ? 'Удалить это напоминание?' : 'Удалить эту заметку?')) return;
        const key = isReminder ? 'reminders' : 'notes';
        await persist(section,p => { p[key] = p[key].filter(item => item.id !== id); },
          isReminder ? 'Напоминание удалено' : 'Заметка удалена');
      }
    });
    main.addEventListener('submit', async event => {
      event.preventDefault();
      const form = event.target, kind = form.dataset.planForm;
      if (!kind || saving) return;
      const section = form.closest('[data-plan-section]');
      if (kind === 'goals') {
        await persist(section,p => {
          for (const field of fields) {
            const input = form.elements.namedItem(field.key);
            if (input.value === '') delete p[field.key];
            else p[field.key] = input.valueAsNumber;
          }
        },'Цели сохранены');
        return;
      }
      const textInput = form.elements.namedItem('text'), text = textInput.value.trim();
      if (!text) {
        textInput.setCustomValidity('Введите текст.');
        textInput.reportValidity();
        textInput.addEventListener('input',() => textInput.setCustomValidity(''),{once:true});
        return;
      }
      const key = kind === 'reminder' ? 'reminders' : 'notes';
      const id = form.dataset.id || crypto.randomUUID();
      const changes = kind === 'reminder' ? { time: form.elements.time.value, text } :
        { kind: form.elements.kind.value, text };
      await persist(section,p => {
        p[key] ??= [];
        const existing = p[key].find(item => item.id === id);
        if (existing) Object.assign(existing,changes);
        else p[key].push({id,...changes});
      },kind === 'reminder' ? 'Напоминание сохранено' : 'Заметка сохранена');
    });
  }

  window.CurePlan = { render: page, bind: bindPlan, remindersForToday, refreshToday };
})();
