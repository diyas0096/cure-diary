(function planModule(){
  'use strict';
  const fields=[
    {key:'age',label:'Возраст',unit:'лет',icon:'user',min:1,max:120,step:1},
    {key:'pulse',label:'Обычный пульс',unit:'уд/мин',icon:'pulse',min:30,max:220,step:1},
    {key:'sleep',label:'Сон',unit:'часов',icon:'moon',min:.1,max:24,step:.5,precision:.1},
    {key:'steps',label:'Шаги',unit:'в день',icon:'steps',min:1,max:100000,step:500},
    {key:'water',label:'Вода',unit:'стаканов',icon:'water',min:1,max:40,step:1}
  ];
  const icon=name=>window.CurePulse.icon(name);
  const header=title=>window.CurePulse.header(title);
  const themes=()=>window.CurePulse.themeButton();
  let trail=[];
  function leave(){trail=[];}
  function route(){return trail.at(-1) || {page:'plan'};}
  function push(page,id){trail.push({page,id});render();}
  function back(){
    if(route().fromBand){window.CureBand.openInbox();return;}
    trail.pop();render();
  }
  function openReminder(id,from){
    if(!S.data?.plan?.reminders?.some(r=>r.id===id))return;
    if(from==='device'||from==='band'){
      trail=[{page:'detail',id,fromBand:true}];
      go('plan');
    }else push('detail',id);
  }
  function addReminder(){
    trail=[{page:'reminder',fromBand:true}];
    go('plan');
  }
  function localISO(date){
    return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
  }
  function oneTimeDate(time,date=new Date()){
    const next=new Date(date);
    next.setHours(+time.slice(0,2),+time.slice(3),0,0);
    if(Math.floor(next.getTime()/60000)<Math.floor(date.getTime()/60000))next.setDate(next.getDate()+1);
    return localISO(next);
  }
  const isDone=(item,date)=>item.once?Boolean(item.doneOn):item.doneOn===dk(date);
  function remindersForToday(data,date=new Date()){
    const today=localISO(date);
    return (data?.plan?.reminders??[]).filter(r=>!r.once || r.onDate===today)
      .map(r=>({id:r.id,time:r.time,text:r.text,done:isDone(r,date)})).sort((a,b)=>a.time.localeCompare(b.time));
  }
  function repeatText(item){
    if(!item.once)return 'Ежедневно';
    if(!item.onDate)return 'Один раз';
    const [y,m,d]=item.onDate.split('-').map(Number);
    return 'Один раз · '+new Date(y,m-1,d).toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'});
  }
  function pulseWeek(log,now){
    const readings=[];
    for(let i=0;i<7;i++){
      const date=new Date(now);date.setDate(date.getDate()-i);
      const row=log?.[dk(date)];
      if(Number.isFinite(row?.pulse))readings.push({n:row.pulse,demo:['demo','band'].includes(row.src?.pulse)});
    }
    const own=readings.filter(r=>!r.demo),used=own.length?own:readings;
    if(!used.length)return '';
    const mean=Math.round(used.reduce((total,r)=>total+r.n,0)/used.length);
    return `Средний пульс за 7 дней: ${mean} уд/мин${own.length?'':' · демо'}`;
  }
  const bubble=(name,color)=>`<span class="pl-bubble pl-${color}" aria-hidden="true">${icon(name)}</span>`;
  const colorFor={pulse:'red',age:'red',sleep:'purple',steps:'green',water:'blue'};
  const num=n=>Number.isFinite(n)?n.toLocaleString('ru-RU'):'—';
  function stats(data,now){
    const plan=data.plan??{},record=data.log?.[dk(now)]??{};
    const rows=fields.slice(2).map(f=>{
      const raw=record[f.key],value=raw==null?null:f.key==='water'?raw*4:raw,goal=plan[f.key];
      const label=f.key==='sleep'&&value!=null?hm(value):num(value);
      const target=num(goal)+(f.key==='water'?' стак.':f.key==='sleep'?' ч':'');
      const demo=['band','demo'].includes(record.src?.[f.key]);
      return `<div class="pl-metric pl-${colorFor[f.key]}">${bubble(f.icon,colorFor[f.key])}
        <div class="pl-track"><div><span>${f.label}${demo?' <small>· демо</small>':''}</span><strong>${label} / ${target}</strong></div>
        <progress aria-label="${f.label}, выполнено сегодня" max="${goal||1}" value="${Math.min(value??0,goal||0)}"></progress></div></div>`;
    }).join('');
    return `<div class="pl-tracks">${rows}</div><dl class="pl-baseline"><div><dt>Возраст</dt><dd>${num(plan.age)}</dd></div>
      <div><dt>Обычный пульс</dt><dd>${num(plan.pulse)} уд/мин</dd></div></dl>`;
  }
  function addButton(kind,title){
    return `<button type="button" class="pl-small" data-plan-open="${kind}" aria-label="${title}">${icon('plus')}</button>`;
  }
  const noteTitle=n=>n.title||n.text.split('\n').find(line=>line.trim())||'Заметка';
  const noteKind=n=>n.kind==='doctor'?'От врача':'Личная';
  function noteSubtitle(n){
    const time=Number(n.updatedAt);
    return noteKind(n)+(Number.isFinite(time)&&time>0?' · '+new Date(time).toLocaleDateString('ru-RU',{day:'numeric',month:'long'}):'');
  }
  function remRow(r){
    return `<button type="button" class="pl-card pl-row" ${r?`data-plan-detail="${esc(r.id)}"`:'data-plan-new="reminder"'}>
      ${bubble('time','blue')}<span class="pl-row-content pl-rem-preview">${r?`<b>${esc(r.time)}</b><span>${esc(r.text)}</span>`:'Добавить напоминание'}</span>${icon('right')}</button>`;
  }
  function noteRow(n){
    return `<button type="button" class="pl-card pl-row pl-note-row" ${n?`data-plan-edit-note="${esc(n.id)}"`:'data-plan-new="note"'}>
      ${bubble('note','purple')}<span class="pl-row-content"><b>${n?esc(noteTitle(n)):'Новая заметка'}</b>
      <small>${n?esc(noteSubtitle(n)):'Для себя или от врача'}</small></span>${icon('right')}</button>`;
  }
  function currentReminder(plan,now){
    const today=remindersForToday({plan},now);
    return today.find(r=>!r.done) || today[0] || (plan.reminders??[]).filter(r=>r.once&&!r.doneOn&&r.onDate>localISO(now)).sort((a,b)=>(a.onDate+a.time).localeCompare(b.onDate+b.time))[0];
  }
  function home(){
    const now=new Date(),data=S.data,plan=data.plan??{},notes=plan.notes??[],device=data.d;
    return `<div class="pl-main-header"><h1>Мой план</h1><div class="pl-tools">
      <button class="pl-bell" type="button" data-plan-list="inbox" aria-label="Уведомления">${icon('bell')}${currentReminder(plan,now)?'<i></i>':''}</button>${themes()}</div></div>
      <section class="pl-card pl-goals" data-plan-section="goals"><div class="pl-heading"><h2>Цели на день</h2><button type="button" class="pl-text" data-plan-open="goals">Настроить</button></div>
      <div data-plan-stats>${stats(data,now)}</div></section>
      <button type="button" class="pl-band" data-go="device"><svg class="pl-wave" viewBox="0 0 350 93" preserveAspectRatio="none" aria-hidden="true"><path d="M1 64 C29 52 36 89 94 80 S192 85 224 63 Q234 54 239 53 l11 0 6-13 7 30 8-37 7 20h10 Q317 41 349 49" fill="none" stroke="#B65967" stroke-width="1.8"/></svg>
      ${bubble('watch','watchface')}<span><b>Pulse Band</b><small>${device?.on?'Подключён · Заряд '+num(device.bat)+'%':'Отключён'}</small></span>${icon('right')}</button>
      <section class="pl-section"><div class="pl-heading"><h2>Напоминания</h2>${addButton('reminder','Добавить напоминание')}</div>
      <div data-plan-reminder-row>${remRow(currentReminder(plan,now))}</div><p class="pl-hint">Напоминания работают, пока приложение открыто.</p></section>
      <section class="pl-section"><div class="pl-heading"><h2>Заметки</h2><div class="pl-tools">${notes.length>1?`<button type="button" class="pl-text" data-plan-list="notes">Все (${notes.length})</button>`:''}${addButton('note','Добавить заметку')}</div></div>${noteRow(notes[0])}</section>`;
  }
  function saveButton(title){
    return `<button class="pl-primary" type="submit">${icon('check')}${title}</button>`;
  }
  function settings(){
    const plan=S.data.plan??{};
    const stepper=f=>`<div class="pl-step pl-${colorFor[f.key]}">${icon(f.icon)}<label for="goal-${f.key}"><b>${f.label}</b><small>${f.unit}</small></label>
      <button type="button" data-pl-step="-1" aria-label="Уменьшить: ${f.label}">${icon('minus')}</button>
      <input id="goal-${f.key}" type="number" name="${f.key}" min="${f.min}" max="${f.max}" step="${f.precision||1}" value="${esc(plan[f.key]??'')}" placeholder="—">
      <button type="button" data-pl-step="1" aria-label="Увеличить: ${f.label}">${icon('plus')}</button></div>`;
    const mean=pulseWeek(S.data.log,new Date());
    return `${header('Настроить план')}<form data-plan-form="goals" class="pl-form">
      <section><h2>Мои данные</h2><div class="pl-card pl-fields">${fields.slice(0,2).map(stepper).join('')}</div>${mean?`<p class="pl-hint">${mean}</p>`:''}</section>
      <section><h2>Цели на день</h2><div class="pl-card pl-fields">${fields.slice(2).map(stepper).join('')}</div></section>
      <p class="pl-hint">Можно ввести значение вручную, нажав на число.</p>${saveButton('Сохранить план')}</form>`;
  }
  const segment=(name,values,selected)=>`<div class="pl-segment">${values.map(([key,label])=>`<label><input type="radio" name="${name}" value="${key}" ${selected===key?'checked':''}><span>${label}</span></label>`).join('')}</div>`;
  function reminderEditor(item){
    return `${header('Напоминание')}<form data-plan-form="reminder" class="pl-form">
      <section><h2><label for="pl-rem-text">О чём напомнить?</label></h2><div class="pl-input">${icon('bell')}<textarea id="pl-rem-text" name="text" maxlength="250" required rows="1" placeholder="Выпить воды">${esc(item?.text??'')}</textarea></div></section>
      <section><h2><label for="pl-time">Время</label></h2><div class="pl-time"><input id="pl-time" type="time" name="time" required value="${esc(item?.time??'16:00')}">${icon('edit')}</div></section>
      <fieldset><legend>Повтор</legend>${segment('repeat',[['daily','Ежедневно'],['once','Один раз']],item?.once?'once':'daily')}</fieldset>
      <div class="pl-advice">${icon('time')}<span>Напоминания работают, только пока приложение открыто.</span></div>${saveButton('Сохранить напоминание')}</form>`;
  }
  function noteEditor(item){
    return `${header('Заметка')}<form data-plan-form="note" class="pl-form">
      <fieldset><legend>Источник</legend>${segment('kind',[['personal','Личная'],['doctor','От врача']],item?.kind??'personal')}</fieldset>
      <section><h2><label for="pl-notename">Заголовок</label></h2><div class="pl-input">${icon('note')}<input id="pl-notename" name="title" maxlength="100" value="${esc(item?.title??'')}" placeholder="Новая заметка"></div></section>
      <section><h2><label for="pl-notebody">Текст заметки</label></h2><textarea class="pl-note-text" id="pl-notebody" name="text" required maxlength="2000" placeholder="Запишите, что важно запомнить">${esc(item?.text??'')}</textarea></section>
      ${item?'<button type="button" class="pl-delete" data-plan-delete>Удалить заметку</button>':''}${saveButton('Сохранить заметку')}</form>`;
  }
  function listing(page){
    const isNote=page==='notes',items=S.data.plan?.[isNote?'notes':'reminders']??[];
    return `${header(isNote?'Заметки':'Уведомления')}<section class="pl-section pl-list"><div class="pl-heading"><h2>${isNote?'Все записи':'Напоминания'}</h2>${addButton(isNote?'note':'reminder',isNote?'Добавить заметку':'Добавить напоминание')}</div>
      ${items.length?items.map(item=>isNote?noteRow(item):`<button type="button" class="pl-card pl-row" data-plan-detail="${esc(item.id)}">${bubble('bell','blue')}<span class="pl-row-content"><b>${esc(item.text)}</b><small>${esc(item.time)} · ${isDone(item,new Date())?'Выполнено':esc(repeatText(item))}</small></span>${icon('right')}</button>`).join(''):`<p class="pl-hint">${isNote?'Пока нет заметок.':'Пока нет напоминаний.'}</p>`}</section>`;
  }
  function detail(item){
    if(!item)return listing('inbox');
    const done=isDone(item,new Date());
    return `${header('Напоминание')}<section class="pl-card pl-detail">${bubble('bell','blue')}<time>${esc(item.time)}</time><h2>${esc(item.text)}</h2><p>${esc(repeatText(item))}</p>
      <button type="button" class="pl-complete" data-plan-toggle="${esc(item.id)}" aria-pressed="${done}">${icon('check')}${done?'Выполнено':'Отметить выполненным'}</button></section>
      <button type="button" class="pl-primary" data-plan-edit-reminder="${esc(item.id)}">${icon('edit')}Изменить напоминание</button>
      <button type="button" class="pl-delete" data-plan-delete>Удалить напоминание</button>`;
  }
  function page(){
    const {page:view,id}=route(),plan=S.data.plan??{};
    let body;
    switch(view){
      case 'goals': body=settings(); break;
      case 'reminder': body=reminderEditor(plan.reminders?.find(r=>r.id===id));break;
      case 'note':body=noteEditor(plan.notes?.find(n=>n.id===id));break;
      case 'notes':case 'inbox':body=listing(view);break;
      case 'detail':body=detail(plan.reminders?.find(r=>r.id===id));break;
      default:body=home();
    }
    return `<main class="plan-page pulse-page" data-plan-page data-view="${view}" data-day="${dk(new Date())}">${body}</main>${tabs()}`;
  }
  function refreshToday(now=new Date()){
    const el=document.querySelector('[data-plan-page][data-view="plan"]');
    if(!el || !S.data)return;
    const statsPane=el.querySelector('[data-plan-stats]'),next=stats(S.data,now);
    if(statsPane._html!==next){statsPane.innerHTML=next;statsPane._html=next;}
    if(el.dataset.day!==dk(now)){
      el.dataset.day=dk(now);
      el.querySelector('[data-plan-reminder-row]').innerHTML=remRow(currentReminder(S.data.plan??{},now));
    }
  }
  async function persist(main,mutate,message,onSuccess){
    if(main.inert)return;
    main.inert=true;
    const user=S.user;
    try{
      S.data.plan??={};mutate(S.data.plan);
      if(await saveData() && user===S.user && main.isConnected){onSuccess();notifySaved(message);}
    }finally{main.inert=false;}
  }
  function storeForm(event,main){
    event.preventDefault();
    const form=event.target,values=new FormData(form),{page:kind,id}=route();
    if(kind==='goals')return persist(main,p=>{
      for(const f of fields){
        const input=form.elements.namedItem(f.key);
        if(input.value==='')delete p[f.key];else p[f.key]=input.valueAsNumber;
      }
    },'Цели сохранены',back);
    const text=String(values.get('text')??'').trim();
    if(!text){const input=form.elements.namedItem('text');input.setCustomValidity('Введите текст.');input.reportValidity();input.oninput=()=>input.setCustomValidity('');return;}
    const rem=kind==='reminder',collection=rem?'reminders':'notes';
    return persist(main,p=>{
      const items=p[collection]??=[],item=items.find(x=>x.id===id)??{id:crypto.randomUUID()};
      if(rem){
        const time=values.get('time'),once=values.get('repeat')==='once';
        if(once&&(!item.once||item.time!==time)){item.onDate=oneTimeDate(time);delete item.doneOn;}
        if(!once){delete item.onDate;if(item.once)delete item.doneOn;}
        Object.assign(item,{time,once,text});
      }else Object.assign(item,{text,title:String(values.get('title')??'').trim(),kind:values.get('kind'),updatedAt:Date.now()});
      if(!id)items.unshift(item);
    },rem?'Напоминание сохранено':'Заметка сохранена',back);
  }
  function bind(){
    const main=document.querySelector('[data-plan-page]');
    if(!main)return;
    main.addEventListener('submit',event=>storeForm(event,main));
    main.addEventListener('click',event=>{
      const b=event.target.closest('button');
      if(!b||main.inert)return;
      const d=b.dataset,here=route();
      if(b.hasAttribute('data-pulse-back'))return back();
      if(d.planOpen||d.planNew)return push(d.planOpen||d.planNew);
      if(d.planList)return push(d.planList);
      if(d.planDetail)return push('detail',d.planDetail);
      if(d.planEditReminder)return push('reminder',d.planEditReminder);
      if(d.planEditNote)return push('note',d.planEditNote);
      if(d.plStep){
        const input=b.closest('.pl-step').querySelector('input'), f=fields.find(f=>f.key===input.name);
        const value=(Number.isFinite(input.valueAsNumber)?input.valueAsNumber:0)+Number(d.plStep)*f.step;
        input.value=String(Math.min(f.max,Math.max(f.min,Math.round(value*10)/10)));return;
      }
      if(d.planToggle)return persist(main,p=>{
        const item=p.reminders.find(r=>r.id===d.planToggle);
        if(item)item.doneOn=isDone(item,new Date())?null:dk(new Date());
      },'Отметка обновлена',render);
      if(b.hasAttribute('data-plan-delete')){
        const key=here.page==='note'?'notes':'reminders',label=key==='notes'?'эту заметку':'это напоминание';
        if(!window.confirm('Удалить '+label+'?'))return;
        return persist(main,p=>{p[key]=p[key].filter(item=>item.id!==here.id);},'Запись удалена',back);
      }
    });
  }
  window.CurePlan={render:page,bind,remindersForToday,refreshToday,openReminder,addReminder,leave};
})();
