(() => {
  'use strict';

  const icons = {
    moon: 'M20.5 14A9 9 0 0 1 10 3a9.2 9.2 0 1 0 10.5 11Z',
    sun: 'M16.2 12a4.2 4.2 0 1 1-8.4 0 4.2 4.2 0 1 1 8.4 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
    bell: 'M5 11a7 7 0 0 1 14 0c0 4 2 4.5 2 6H3c0-1.5 2-2 2-6M10 20q2 2 4 0M12 2v2',
    back: 'M20 12H4m7-7-7 7 7 7',
    right: 'M9 6l6 6-6 6',
    pulse: 'M2 12h5l3-8 4 16 3-8h5',
    steps: 'M4.5 12.5C2 8 4.5 2 7 2c3 0 3 7 2 10Z M5 15l4-.4c.8 4.2-4 5-4 .4Z M15 16c-2-5-.6-10 2-10 3.5 0 4 7 2 10.5Z M15 18.5l4 .5c-.2 4.6-5 3.5-4-.5Z',
    water: 'M12 2C9 7 4.5 10 4.5 14.5a7.5 7.5 0 0 0 15 0C19.5 10 15 7 12 2ZM8 14q0 3 3 4',
    check: 'M4 12l5 5L20 6',
    plus: 'M5 12H19M12 5v14',
    minus: 'M5 12H19',
    refresh: 'M21 3v6h-6M3 21v-6h6M4 9a8.5 8.5 0 0 1 15-3l2 3M3 15l2 3a8.5 8.5 0 0 0 15-3',
    watch: 'M8 5l1-3h6l1 3M8 19l1 3h6l1-3M10 5h4q5 0 5 5v4q0 5-5 5h-4q-5 0-5-5v-4q0-5 5-5ZM8 12h2l1.4-2.5 1.6 5 1-2.5h2',
    signal: 'M9 9a4 4 0 0 0 0 6M15 9a4 4 0 0 1 0 6M6 6a8 8 0 0 0 0 12M18 6a8 8 0 0 1 0 12M12 11v2',
    note: 'M5 4q0-1 1-1h12q1 0 1 1v12l-5 5H6q-1 0-1-1ZM14 21v-5h5M9 8h6M9 12h5',
    edit: 'M4 16L16 4q2-2 4 0t0 4L8 20l-5 1ZM14 6l4 4',
    time: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
    user: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0',
    bt: 'M5 6l13 12-6 4V2l6 4L5 18',
    close: 'M6 6l12 12M18 6L6 18'
  };

  function icon(name, size = 22) {
    if (!icons[name]) return '';
    return '<svg class="pulse-icon" aria-hidden="true" focusable="false" width="'+size+'" height="'+size+
      '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[name]+'"/></svg>';
  }

  const key = 'cure.appearance';
  const root = document.documentElement;
  const systemTheme = window.matchMedia?.('(prefers-color-scheme: dark)');

  function theme() {
    return root.getAttribute('data-theme') || (systemTheme?.matches ? 'dark' : 'light');
  }

  function themeButton() {
    return '<div class="pulse-theme" role="group" aria-label="Тема оформления">'+
      [['light','sun','Светлая тема'],['dark','moon','Тёмная тема']].map(([value,name,label])=>
        '<button type="button" data-pulse-theme="'+value+'" aria-label="'+label+'" title="'+label+'" aria-pressed="'+(value===theme())+'">'+icon(name,20)+'</button>'
      ).join('')+'</div>';
  }

  function updateThemeControls() {
    const value = theme();
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content',value==='dark'?'#1c171a':'#f7f2e9');
    for (const button of document.querySelectorAll('[data-pulse-theme]')) {
      button.setAttribute('aria-pressed',String(button.dataset.pulseTheme===value));
    }
  }

  function header(title) {
    return '<header class="pulse-header"><button class="pulse-back" type="button" data-pulse-back aria-label="Назад">'+icon('back')+
      '</button><h2>'+title+'</h2></header>';
  }

  try {
    const saved = localStorage.getItem(key);
    if (saved==='dark' || saved==='light') root.setAttribute('data-theme',saved);
  } catch {}
  updateThemeControls();
  systemTheme?.addEventListener('change',updateThemeControls);
  document.addEventListener('click', event => {
    const button=event.target.closest?.('[data-pulse-theme]');
    if(!button) return;
    const value=button.dataset.pulseTheme;
    if(value!=='dark' && value!=='light')return;
    root.setAttribute('data-theme',value);
    try {localStorage.setItem(key,value)} catch {}
    updateThemeControls();
  });
  window.CurePulse = {icon, themeButton, header};
})();
