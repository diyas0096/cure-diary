(() => {
  'use strict';

  let activeRead = null;

  function leave() {
    activeRead?.abort();
    activeRead = null;
    S.imp = null;
  }

  function isoDay(date) {
    const pad = n => String(n).padStart(2, '0');
    return date.getFullYear() + '-' + pad(date.getMonth()+1) + '-' + pad(date.getDate());
  }

  function weekOffset(date, now = new Date()) {
    const ordinal = d => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000;
    return Math.max(0, Math.floor((ordinal(now) - ordinal(date)) / 7));
  }

  function firstWeek() {
    let weeks = 52;
    for (const key of Object.keys(S.data.log || {})) {
      const date = pdate(key);
      if (date) weeks = Math.max(weeks, weekOffset(date));
    }
    return weeks;
  }

  function selectedDays(preview) {
    if (!preview.from || !preview.to || preview.from>preview.to) return [];
    return preview.rows.filter(r => {
      const day = isoDay(r.date);
      return day >= preview.from && day <= preview.to;
    });
  }

  function rowsTable(rows) {
    const head = ['Дата','Пульс в покое','Сон','Шаги','Вода, л'];
    return '<div class="import-table"><table class="tbl" data-import-preview><thead><tr>' +
      head.map(label => '<th scope="col">'+label+'</th>').join('') + '</tr></thead><tbody>' +
      rows.slice(0,5).map(r => '<tr><td>'+r.date.toLocaleDateString('ru-RU')+'</td><td>'+(r.pulse??'—')+
        '</td><td>'+(r.sleep==null?'—':hm(r.sleep))+'</td><td>'+(r.steps==null?'—':ru(r.steps))+
        '</td><td>'+(r.water??'—')+'</td></tr>').join('') + '</tbody></table></div>';
  }

  function datesAndTable(preview) {
    if (!preview.rows.length) {
      return '<p data-import-summary>Нет подходящих записей за сегодня или прошедшие дни.</p>'+ (preview.source==='apple'?'<p class="mut">Cure ищет шаги, сон, воду и отдельно записанный пульс в покое. Обычные замеры пульса в этот показатель не входят.</p>':'');
    }
    const rows = selectedDays(preview);
    const count = new Set(rows.map(r=>isoDay(r.date))).size;
    const summary = !preview.from || !preview.to || preview.from > preview.to
      ? 'Проверьте даты начала и конца периода.' : 'Дней в выбранном периоде: '+count;
    return '<p data-import-summary aria-live="polite">'+summary+'</p>' +
      (rows.length ? rowsTable(rows) : '') +
      (rows.length>5 ? '<p class="mut">Показаны первые 5 строк.</p>' : '');
  }

  function previewMarkup(p) {
    if (!p) return '';
    const name = '<b class="import-name">'+esc(p.name)+'</b>';
    if (p.error) return '<section class="card import-box">'+name+'<p role="alert" data-import-error>'+esc(p.error)+'</p></section>';
    const cancel = '<button type="button" class="btn s o" data-cancel>Отмена</button>';
    if (p.loading) return '<section class="card import-box">'+name+
      '<p role="status">Читаем файл на устройстве <span data-progress-text>'+p.percent+'%</span></p>'+
      '<progress data-import-progress value="'+p.percent+'" max="100" aria-label="Чтение файла"></progress>'+cancel+'</section>';
    const dateFields = p.rows.length ? '<div class="import-dates"><label>С <input type="date" data-import-from min="'+p.min+
      '" max="'+p.max+'" value="'+p.from+'"></label><label>По <input type="date" data-import-to min="'+p.min+
      '" max="'+p.max+'" value="'+p.to+'"></label></div>' : '';
    const skip = p.skip || p.bad ? '<p class="mut">Пропущено строк: '+(p.skip||0)+' · некорректных значений: '+(p.bad||0)+'</p>' : '';
    return '<section class="card import-box" aria-label="Предпросмотр">'+name+dateFields+
      '<div data-import-results>'+datesAndTable(p)+'</div>'+skip+
      (p.skippedRecords?'<p class="mut">Пропущено неподходящих значений Apple Health: '+p.skippedRecords+'</p>':'')+
      (p.rows.length ? '<p class="mut">При импорте совпадающие показатели за выбранные даты будут заменены. '+
        (S.data.s?.cloud?'После сохранения дневник обновится и в вашей облачной копии.':'Дневник сохранится на этом устройстве.')+'</p>':'')+
      '<div class="chips">'+(p.rows.length?'<button type="button" class="btn s" data-doimp>Импортировать</button>':'')+cancel+'</div></section>';
  }

  function screen() {
    const demoDays = Object.values(S.data.log || {}).filter(r => Object.values(r.src || {}).includes('demo')).length;
    return '<main>'+hdr(['Импорт данных','prof'])+'<div class="card import-box"><h2>Загрузить данные</h2>'+
      '<p><b>Apple Health.</b> В распакованной папке выберите основной XML с данными здоровья. Обычно он называется export.xml. Файл export_cda.xml и маршруты GPX содержат другие данные.</p>'+
      '<p><b>Excel или CSV.</b> Используйте колонки «Дата», «Пульс», «Сон», «Шаги», «Вода».</p>'+
      '<input type="file" id="xf" hidden accept=".xml,.xlsx,.xls,.csv"><div class="chips">'+
      '<button type="button" class="btn s" data-pick>'+ic('upload')+' Выбрать файл</button>'+
      '<button type="button" class="btn s o" data-tpl>Скачать шаблон Excel</button></div>'+
      '<p class="mut">XML читается частями на вашем устройстве. Перед сохранением можно выбрать даты и проверить результат.</p></div>'+
      previewMarkup(S.imp)+'<div class="card import-box"><b>Демо-данные</b>'+
      '<p>Добавить примерные значения за последние 30 дней.'+(demoDays?' Дней с демоданными: '+demoDays+'.':'')+'</p>'+
      '<div class="chips"><button class="btn s" data-demo>Заполнить 30 дней</button>'+
      (demoDays?'<button class="btn s o" data-undemo>Удалить демо</button>':'')+'</div></div></main>';
  }

  async function readFile(file) {
    if (!file) return;
    leave();
    const controller = new AbortController();
    activeRead = controller;
    const owner = S.user;
    const current = () => activeRead===controller && S.view==='data' && owner===S.user;
    S.imp = {name:file.name,loading:true,percent:0};
    render();
    try {
      const ext = file.name.toLowerCase().split('.').pop();
      let result, source;
      if (!file.size) throw Error('Файл пуст. Выберите основной XML или заполненную таблицу.');
      if (ext==='gpx') throw Error('GPX содержит маршрут тренировки. Вернитесь из workout-routes в основную папку и выберите XML с данными здоровья.');
      if (ext==='zip') throw Error('Сначала распакуйте ZIP, затем выберите основной XML с данными здоровья.');
      if (ext==='xml' || (!file.name.includes('.') && (await file.slice(0,256).text()).trimStart().startsWith('<'))) {
        source='apple';
        result=await window.CureAppleHealth.read(file,{
          signal:controller.signal,
          onProgress(percent) {
            if (!current()) return;
            S.imp.percent=percent;
            const meter=$('[data-import-progress]'), label=$('[data-progress-text]');
            if(meter) meter.value=percent;
            if(label) label.textContent=percent+'%';
          }
        });
      } else if (['xlsx','xls','csv'].includes(ext)) {
        source='xlsx';
        if(file.size>3e6) throw Error('Для таблицы действует предел 3 МБ. Уберите лишние строки или листы.');
        if(!window.XLSX) throw Error('Библиотека Excel недоступна. Проверьте, что папка vendor лежит рядом с Cure.html.');
        try { result=parseSheet(await file.arrayBuffer()); }
        catch { throw Error('Не удалось прочитать таблицу. Выберите файл .xlsx, .xls или .csv с колонкой «Дата».'); }
      } else {
        throw Error('Выберите файл Apple Health (.xml) или таблицу .xlsx, .xls, .csv.');
      }
      if (!current()) return;
      if(result.err) throw Error(result.err);
      const today=isoDay(new Date());
      const rows=(result.rows || []).filter(row=>isoDay(row.date)<=today);
      const min=rows.length?isoDay(rows[0].date):'', max=rows.length?isoDay(rows[rows.length-1].date):'';
      S.imp={name:file.name,source,rows,min,max,from:min,to:max,skip:result.skip,bad:result.bad,skippedRecords:result.skippedRecords};
    } catch(error) {
      if (!current()) return;
      S.imp={name:file.name,error:error.message || 'Не удалось прочитать файл.'};
    } finally {
      if(current()){activeRead=null;render();}
    }
  }

  async function apply() {
    const p=S.imp;
    if(!p?.rows?.length || p.saving) return;
    const rows=selectedDays(p);
    if(!rows.length) return;
    p.saving=true;
    const owner=S.user;
    const main=$('main');
    main.inert=true;
    try {
      const log=S.data.log??={};
      for(const row of rows) {
        const day=log[dk(row.date)]??={};
        day.src??={};
        for(const key of Object.keys(FLD)) {
          if(row[key]==null) continue;
          day[key]=row[key];
          day.src[key]=p.source;
        }
      }
      if(!await saveData() || owner!==S.user || S.imp!==p) return;
      const last=rows[rows.length-1];
      S.off=weekOffset(last.date);
      const focusRows=p.source==='apple'?[last]:rows.filter(row=>weekOffset(row.date)===S.off);
      S.metric=Object.keys(FLD).find(key=>focusRows.some(row=>row[key]!=null)) || 'pulse';
      S.tbl=false;
      const count=new Set(rows.map(r=>dk(r.date))).size;
      go('dyn');
      notifySaved('Загружено дней: '+count);
    } finally {
      p.saving=false;
      main.inert=false;
    }
  }

  function bind() {
    $('[data-pick]').onclick=()=>$('#xf').click();
    $('#xf').onchange=e=>readFile(e.target.files[0]);
    const cancel=$('[data-cancel]');
    if(cancel) cancel.onclick=()=>{leave();render()};
    const applyButton=$('[data-doimp]');
    if(applyButton) applyButton.onclick=apply;
    const from=$('[data-import-from]'), to=$('[data-import-to]');
    if(from && to) {
      const update=()=>{
        Object.assign(S.imp,{from:from.value,to:to.value});
        $('[data-import-results]').innerHTML=datesAndTable(S.imp);
        applyButton.disabled=!from.value || !to.value || !selectedDays(S.imp).length;
      };
      from.onchange=to.onchange=update;
    }
  }

  window.CureImport={screen,bind,leave,weekOffset,firstWeek,isoDay};
})();