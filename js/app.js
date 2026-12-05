/* Route 66 Coffee Diner — головна сторінка + режим власника (редагування прямо на сайті) */
(function () {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get: k => { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { v == null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v); } catch (e) {} }
  };

  let token = store.get('r66token');
  let editing = false, dirty = false;
  let settings = {}, menu = { categories: [] }, reviews = [], shown = 6;

  // Статична версія (GitHub Pages): сервера немає — читаємо JSON-файли напряму,
  // відгуки й редагування вимикаються.
  let STATIC = false;
  // Firebase: база меню/відгуків і вхід адміністратора (js/fb.js). Якщо недоступний — працюємо як раніше.
  let FB = null;
  function waitFB(ms = 20000) {
    if ('R66FB' in window) return Promise.resolve(window.R66FB);
    return new Promise(res => {
      const t = setTimeout(() => res(window.R66FB || null), ms);
      window.addEventListener('r66:fb-ready', () => { clearTimeout(t); res(window.R66FB || null); }, { once: true });
    });
  }
  const cacheGet = k => { try { return JSON.parse(localStorage.getItem('r66c_' + k)); } catch (e) { return null; } };
  const cacheSet = (k, v) => { try { localStorage.setItem('r66c_' + k, JSON.stringify(v)); } catch (e) {} };
  const STATIC_FILES = { menu: 'data/menu.json', settings: 'data/settings.json', reviews: null };
  async function load(path) {
    if (!STATIC) {
      try { return await api(path); }
      catch (e) { if (!(path in STATIC_FILES) || !/404|405|501|Failed to fetch|NetworkError|Load failed/i.test(e.message)) throw e; STATIC = true; }
    }
    const file = STATIC_FILES[path];
    if (!file) return [];
    const r = await fetch(file, { cache: 'no-cache' });
    if (!r.ok) throw new Error('Помилка ' + r.status);
    return r.json();
  }
  async function api(path, method = 'GET', body) {
    if (STATIC && method !== 'GET') throw new Error('На цій версії сайту зберігати зміни неможливо — потрібен сервер (див. README).');
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const r = await fetch('api/' + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (r.status === 401 && token && path !== 'login') { exitEdit(true); throw new Error('Сесія завершилась — увійдіть знову'); }
    if (!r.ok) throw new Error(d.error || 'Помилка ' + r.status);
    return d;
  }
  /* ---------- GitHub-режим: сайт на GitHub Pages, зміни зберігаються комітами ---------- */
  const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} };
  const GH_BRANCH = 'gh-pages';
  let ghToken = lsGet('r66gh') || store.get('r66gh');
  function ghRepo() {
    const m = location.hostname.match(/^([\w-]+)\.github\.io$/i);
    const first = location.pathname.split('/').filter(Boolean)[0];
    if (m && first) return m[1] + '/' + first;
    return settings.githubRepo || 'whhhsww/route66-coffee-diner';
  }
  async function gh(path, opt = {}) {
    const headers = { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + ghToken };
    if (opt.body) headers['Content-Type'] = 'application/json';
    const r = await fetch('https://api.github.com/repos/' + ghRepo() + path, { ...opt, headers, cache: 'no-store' });
    const d = await r.json().catch(() => ({}));
    if (r.status === 401) throw new Error('Ключ GitHub недійсний або прострочений');
    if (r.status === 403 || r.status === 404) throw new Error('Ключ не має доступу до ' + ghRepo() + ' (потрібно Contents: Read and write)');
    if (r.status === 409) throw new Error('Файл щойно змінився — оновіть сторінку і спробуйте ще раз');
    if (!r.ok) throw new Error(d.message || 'Помилка GitHub ' + r.status);
    return d;
  }
  const b64enc = str => btoa(unescape(encodeURIComponent(str)));
  const b64dec = str => decodeURIComponent(escape(atob(str.replace(/\s/g, ''))));
  async function ghRead(f) { const d = await gh('/contents/' + f + '?ref=' + GH_BRANCH); return JSON.parse(b64dec(d.content)); }
  async function ghWrite(f, value, message) {
    const { sha } = await gh('/contents/' + f + '?ref=' + GH_BRANCH);
    await gh('/contents/' + f, { method: 'PUT', body: JSON.stringify({ message, content: b64enc(JSON.stringify(value, null, 2) + '\n'), sha, branch: GH_BRANCH }) });
  }
  const saveFile = (path, f, value, msg) => FB ? FB.saveSite(path, value).catch(e => { throw new Error(FB.errorText(e)); }) : STATIC ? ghWrite(f, value, msg) : api(path, 'PUT', value);
  const savedText = () => (STATIC && !FB) ? 'Збережено ✓ Сайт оновиться приблизно за 1 хвилину' : 'Збережено ✓ Гості вже бачать зміни';

  let toastT;
  function toast(msg, bad) { const t = $('#toast'); t.textContent = msg; t.className = 'toast show' + (bad ? ' bad' : ''); clearTimeout(toastT); toastT = setTimeout(() => (t.className = 'toast'), 3000); }

  /* ---------- навігація ---------- */
  const burger = $('#burger'), nav = $('#nav');
  burger.addEventListener('click', () => { const o = nav.classList.toggle('open'); burger.setAttribute('aria-expanded', o); });
  $$('#nav a').forEach(a => a.addEventListener('click', () => { nav.classList.remove('open'); burger.setAttribute('aria-expanded', 'false'); }));
  const navObs = new IntersectionObserver(es => es.forEach(e => {
    if (e.isIntersecting) $$('#nav a').forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + e.target.id));
  }), { rootMargin: '-45% 0px -50% 0px' });
  ['menu', 'about', 'reviews', 'qr', 'contacts'].forEach(id => navObs.observe(document.getElementById(id)));

  // закрити мобільне меню тапом поза ним
  document.addEventListener('click', e => {
    if (nav.classList.contains('open') && !e.target.closest('#nav, #burger')) { nav.classList.remove('open'); burger.setAttribute('aria-expanded', 'false'); }
  });

  // кнопка «Меню» на телефоні: зʼявляється, коли гість прокрутив повз початок меню
  const toMenu = $('#toMenu');
  const onScroll = () => {
    const m = document.getElementById('menu');
    const past = window.scrollY > m.offsetTop + 600;
    const nearEnd = window.scrollY + window.innerHeight > document.getElementById('contacts').offsetTop + 40;
    toMenu.classList.toggle('show', past && !nearEnd && window.innerWidth <= 820);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  toMenu.addEventListener('click', e => { e.preventDefault(); document.getElementById('menu').scrollIntoView({ behavior: 'smooth' }); });


  /* ---------- налаштування ---------- */
  // лише безпечні адреси: http(s), файли сайту, картинки data: — ніяких javascript:
  const safeUrl = u => { u = String(u || '').trim(); return /^(https?:\/\/|assets\/|\.\/|data:image\/(jpeg|png|webp|gif);)/i.test(u) ? u : ''; };
  const num = p => (typeof p === 'number' ? p : esc(p));
  function link(v, base) { v = String(v).trim(); return /^https?:\/\//i.test(v) ? v : base + v.replace(/^@/, ''); }
  function applySettings() {
    const sec = settings.sections || {};
    ['about', 'style', 'reviews', 'qr'].forEach(k => {
      const off = sec[k] === false, el = document.getElementById(k);
      if (el && !(k === 'reviews' && STATIC && !FB)) el.hidden = off;
      $$('a[href="#' + k + '"]').forEach(a => { if (!(k === 'reviews' && STATIC && !FB)) a.hidden = off; });
    });
    const s = settings;
    if (window.R66colors) window.R66colors(s);
    setupMusic(s);
    $('#heroTag').textContent = s.tagline || '';
    $('#footTag').textContent = s.tagline || '';
    $('#aboutText').textContent = s.about || '';
    $('#heroHours').textContent = s.hours ? '🕗 ' + s.hours : '';
    const ann = $('#announce'); ann.textContent = s.announcement || ''; ann.hidden = !s.announcement;
    $('#cAddressRow').hidden = !s.address;
    const addr = $('#cAddress'); addr.textContent = s.address || '';
    if (safeUrl(s.mapUrl)) addr.href = safeUrl(s.mapUrl); else if (s.address) addr.href = 'https://www.google.com/maps/search/' + encodeURIComponent(s.address); else addr.removeAttribute('href');
    const ph = $('#cPhone'); ph.textContent = s.phone || ''; ph.href = 'tel:' + String(s.phone || '').replace(/[^\d+]/g, ''); $('#cPhoneRow').hidden = !s.phone;
    $('#cHours').textContent = s.hours || '';
    const soc = [];
    if (s.instagram) soc.push(`<a href="${esc(link(s.instagram, 'https://instagram.com/'))}" target="_blank" rel="noopener">📸 Instagram</a>`);
    if (s.telegram) soc.push(`<a href="${esc(link(s.telegram, 'https://t.me/'))}" target="_blank" rel="noopener">✈️ Telegram</a>`);
    if (s.facebook) soc.push(`<a href="${esc(link(s.facebook, 'https://facebook.com/'))}" target="_blank" rel="noopener">👍 Facebook</a>`);
    $('#socials').innerHTML = soc.join('') || '<span class="soon">Скоро тут будуть наші соцмережі</span>';
    $('#year').textContent = new Date().getFullYear();
    renderQR();
  }

  /* ---------- меню (перегляд) ---------- */
  const BADGES = { 'новинка': 'b-new', 'хіт': 'b-hit', 'сезон': 'b-season' };
  const cur = () => esc(menu.currency || '₴');
  const hasPrice = p => p !== null && p !== undefined && p !== '';
  function hl(text, q) {
    text = String(text || ''); const t = esc(text); if (!q) return t;
    const i = text.toLowerCase().indexOf(q); if (i < 0) return t;
    return esc(text.slice(0, i)) + '<mark>' + esc(text.slice(i, i + q.length)) + '</mark>' + esc(text.slice(i + q.length));
  }
  function itemHTML(it, q) {
    const vars = (it.variants || []).filter(Boolean);
    const single = vars.length <= 1 && !(vars[0] && vars[0].label);
    const badge = it.badge ? `<span class="badge ${BADGES[it.badge.toLowerCase()] || ''}">${esc(it.badge)}</span>` : '';
    let right = '', below = '';
    if (single) {
      const p = vars[0] && vars[0].price;
      right = hasPrice(p) ? `<span class="item-price">${num(p)} ${cur()}</span>` : '<span class="ask">ціну уточнюйте</span>';
    } else {
      below = `<div class="variants">${vars.map(v => `<span class="variant">${esc(v.label)} <b>${hasPrice(v.price) ? num(v.price) + ' ' + cur() : '—'}</b></span>`).join('')}</div>`;
    }
    const img = !it.image ? '' : /^photo:/.test(it.image) ? `<img class="item-img" data-photo="${esc(it.image.slice(6))}" alt="">` : (safeUrl(it.image) ? `<img class="item-img" src="${esc(safeUrl(it.image))}" alt="" loading="lazy">` : '');
    return `<div class="item">${img}<div class="item-body">
      <div class="item-top"><span class="item-name">${hl(it.name, q)}${badge}</span>${right ? '<span class="item-dots"></span>' + right : ''}</div>
      ${it.desc ? `<div class="item-desc">${hl(it.desc, q)}</div>` : ''}${below}</div></div>`;
  }

  /* ---------- меню (редагування) ---------- */
  const ed = (field, value, ph, cls = '', tag = 'span') => `<${tag} class="${cls}" contenteditable="plaintext-only" spellcheck="false" data-f="${field}" data-ph="${esc(ph)}">${esc(value)}</${tag}>`;
  function itemEditHTML(it, ci, ii) {
    const vars = it.variants && it.variants.length ? it.variants : [{ label: '', price: null }];
    const badges = ['', 'новинка', 'хіт', 'сезон'];
    return `<div class="item e-item${it.hidden ? ' is-off' : ''}" data-ci="${ci}" data-ii="${ii}">
      <div class="e-row">
        ${ed('name', it.name, 'Назва позиції', 'item-name')}
        <div class="ectl">
          ${it.hidden ? '<span class="e-off-tag">приховано</span>' : ''}
          <select class="e-badge" data-f="badge" title="Позначка">${badges.map(b => `<option value="${b}"${(it.badge || '') === b ? ' selected' : ''}>${b || '— позначка'}</option>`).join('')}</select>
          <button class="ebtn" data-act="itemUp" title="Вище">↑</button>
          <button class="ebtn" data-act="itemDown" title="Нижче">↓</button>
          <button class="ebtn" data-act="itemHide" title="${it.hidden ? 'Показати на сайті' : 'Сховати (немає в наявності)'}">${it.hidden ? '🚫' : '👁'}</button>
          <button class="ebtn" data-act="itemDel" title="Видалити позицію">🗑</button>
        </div>
      </div>
      ${ed('desc', it.desc || '', '+ опис (необовʼязково)', 'item-desc', 'div')}
      <div class="variants">
        ${vars.map((v, vi) => `<span class="e-var" data-vi="${vi}">
          <span class="v-l" contenteditable="plaintext-only" spellcheck="false" data-v="label" data-ph="обʼєм">${esc(v.label || '')}</span>
          <span class="v-p" contenteditable="plaintext-only" inputmode="numeric" data-v="price" data-ph="ціна">${hasPrice(v.price) ? v.price : ''}</span>₴
          ${vars.length > 1 ? '<button class="ebtn" data-act="delVar" title="Прибрати цей обʼєм">✕</button>' : ''}
        </span>`).join('')}
        <button class="add-var" data-act="addVar" type="button">+ обʼєм / ціна</button>
      </div>
    </div>`;
  }

  function renderMenu() {
    document.dispatchEvent(new CustomEvent('r66:menu', { detail: menu }));
    const q = editing ? '' : $('#menuSearch').value.trim().toLowerCase();
    let total = 0;
    const html = (menu.categories || []).map((c, ci) => {
      if (!editing && c.hidden) return '';
      const items = (c.items || []).map((it, ii) => ({ it, ii }))
        .filter(({ it }) => editing || (!it.hidden && (!q || (it.name + ' ' + (it.desc || '') + ' ' + c.name).toLowerCase().includes(q))));
      total += items.length;
      if (!items.length && !editing) return '';
      const head = editing
        ? `<div class="cat-head">
             <span class="cat-icon" contenteditable="plaintext-only" data-c="icon" title="Іконка (емодзі)">${esc(c.icon || '☕')}</span>
             <div><h3 contenteditable="plaintext-only" spellcheck="false" data-c="name" data-ph="Назва категорії">${esc(c.name)}</h3>
             <p contenteditable="plaintext-only" spellcheck="false" data-c="description" data-ph="+ підзаголовок">${esc(c.description || '')}</p></div>
             <div class="ectl">
               <button class="ebtn" data-act="catUp" title="Вище">↑</button>
               <button class="ebtn" data-act="catDown" title="Нижче">↓</button>
               <button class="ebtn" data-act="catHide" title="${c.hidden ? 'Показати категорію' : 'Сховати категорію'}">${c.hidden ? '🚫' : '👁'}</button>
               <button class="ebtn" data-act="catDel" title="Видалити категорію">🗑</button>
             </div></div>`
        : `<div class="cat-head"><span class="cat-icon">${esc(c.icon || '☕')}</span><div><h3>${esc(c.name)}</h3>${c.description ? `<p>${esc(c.description)}</p>` : ''}</div></div>`;
      const body = editing
        ? items.map(({ it, ii }) => itemEditHTML(it, ci, ii)).join('') + `<div class="add-item-row"><button class="btn btn-outline btn-sm" data-act="addItem" type="button">+ Додати позицію</button></div>`
        : items.map(({ it }) => itemHTML(it, q)).join('');
      return `<article class="cat${editing && c.hidden ? ' is-off' : ''}" id="cat-${esc(c.id)}" data-ci="${ci}">${head}<div class="items">${body}</div></article>`;
    }).join('');
    $('#menuList').innerHTML = html || (editing ? '<p class="loading">Меню порожнє — додайте категорію.</p>' : '');
    $('#menuEmpty').hidden = editing || total > 0;
    $('#chips').innerHTML = (menu.categories || []).filter(c => document.getElementById('cat-' + c.id))
      .map(c => `<button class="chip" data-cat="${esc(c.id)}">${esc(c.icon || '')} ${esc(c.name)}</button>`).join('');
    if (editing) $('#bulkCat').innerHTML = '<option value="all">усе меню</option>' + menu.categories.map((c, i) => `<option value="${i}">${esc(c.name)}</option>`).join('');
    observeCats();
  }
  $('#menuSearch').addEventListener('input', renderMenu);
  $('#chips').addEventListener('click', e => {
    const b = e.target.closest('.chip'); if (!b) return;
    document.getElementById('cat-' + b.dataset.cat).scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  let catObs;
  function observeCats() {
    if (catObs) catObs.disconnect();
    catObs = new IntersectionObserver(es => es.forEach(e => {
      if (!e.isIntersecting) return;
      const id = e.target.id.slice(4);
      // гортаємо лише смужку категорій вбік — не всю сторінку (scrollIntoView смикав сторінку і гальмував прокрутку)
      const bar = $('#chips');
      $$('.chip').forEach(c => {
        const on = c.dataset.cat === id;
        if (c.classList.contains('active') === on) return;
        c.classList.toggle('active', on);
        if (on && bar.scrollWidth > bar.clientWidth) bar.scrollTo({ left: c.offsetLeft - (bar.clientWidth - c.offsetWidth) / 2, behavior: 'smooth' });
      });
    }), { rootMargin: '-30% 0px -60% 0px' });
    $$('.cat').forEach(c => catObs.observe(c));
  }

  /* ---------- редагування: введення тексту ---------- */
  function setDirty(v) {
    dirty = v; $('#ebSave').disabled = !v;
    const st = $('#ebStatus');
    st.textContent = v ? 'Є незбережені зміни — натисніть «Зберегти зміни»' : 'Натисніть на будь-яку назву чи ціну, щоб змінити її';
    st.classList.toggle('dirty', v);
  }
  const where = el => {
    const c = el.closest('.cat'), i = el.closest('.e-item'), v = el.closest('.e-var');
    return { ci: c ? +c.dataset.ci : -1, ii: i ? +i.dataset.ii : -1, vi: v ? +v.dataset.vi : -1 };
  };
  const list = $('#menuList');
  list.addEventListener('input', e => {
    if (!editing) return;
    const el = e.target, { ci, ii, vi } = where(el), c = menu.categories[ci];
    if (!c) return;
    const val = el.tagName === 'SELECT' ? el.value : el.textContent.replace(/\s+/g, ' ').trim();
    if (el.dataset.c) c[el.dataset.c] = val;
    else if (el.dataset.f) { const it = c.items[ii]; if (val) it[el.dataset.f] = val; else delete it[el.dataset.f]; }
    else if (el.dataset.v) {
      const it = c.items[ii];
      if (!it.variants || !it.variants.length) it.variants = [{ label: '', price: null }];
      const v = it.variants[vi];
      if (el.dataset.v === 'price') { const n = parseInt(val.replace(/[^\d]/g, ''), 10); v.price = isNaN(n) ? null : n; }
      else v.label = val;
    }
    setDirty(true);
  });
  list.addEventListener('change', e => { if (e.target.tagName === 'SELECT') e.target.dispatchEvent(new Event('input', { bubbles: true })); });
  list.addEventListener('keydown', e => {
    if (!e.target.isContentEditable) return;
    if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); }
    if (e.target.dataset.v === 'price' && e.key.length === 1 && !/\d/.test(e.key) && !e.ctrlKey && !e.metaKey) e.preventDefault();
  });
  list.addEventListener('focusout', e => { // ціну показуємо «чисто» після редагування
    const el = e.target; if (el.dataset && el.dataset.v === 'price') { const n = parseInt(el.textContent.replace(/[^\d]/g, ''), 10); el.textContent = isNaN(n) ? '' : n; }
  });
  document.addEventListener('paste', e => { // вставляємо лише простий текст
    if (!e.target.isContentEditable) return;
    e.preventDefault(); document.execCommand('insertText', false, (e.clipboardData.getData('text/plain') || '').replace(/\s+/g, ' '));
  });

  /* ---------- редагування: кнопки ---------- */
  const swap = (arr, i, j) => { if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; };
  list.addEventListener('click', e => {
    if (!editing) return;
    const b = e.target.closest('[data-act]'); if (!b) return;
    const { ci, ii, vi } = where(b), c = menu.categories[ci], it = c && c.items[ii], act = b.dataset.act;
    let focus = null;
    switch (act) {
      case 'catUp': swap(menu.categories, ci, ci - 1); break;
      case 'catDown': swap(menu.categories, ci, ci + 1); break;
      case 'catHide': c.hidden = !c.hidden; break;
      case 'catDel': if (!confirm(`Видалити категорію «${c.name}» разом з усіма позиціями (${c.items.length})?`)) return; menu.categories.splice(ci, 1); break;
      case 'addItem': c.items.push({ name: '', variants: [{ label: '', price: null }] }); focus = [ci, c.items.length - 1]; break;
      case 'itemUp': swap(c.items, ii, ii - 1); break;
      case 'itemDown': swap(c.items, ii, ii + 1); break;
      case 'itemHide': it.hidden = !it.hidden; break;
      case 'itemDel': if (!confirm(`Видалити «${it.name || 'позицію'}» з меню?`)) return; c.items.splice(ii, 1); break;
      case 'addVar': if (!it.variants || !it.variants.length) it.variants = [{ label: '', price: null }]; it.variants.push({ label: '', price: null }); break;
      case 'delVar': it.variants.splice(vi, 1); break;
      default: return;
    }
    const y = window.scrollY;
    setDirty(true); renderMenu(); window.scrollTo(0, y);
    if (focus) { const el = $(`.e-item[data-ci="${focus[0]}"][data-ii="${focus[1]}"] .item-name`); if (el) { el.scrollIntoView({ block: 'center' }); el.focus(); } }
  });
  $('#addCat').addEventListener('click', () => {
    menu.categories.push({ id: 'cat' + Date.now().toString(36), name: 'Нова категорія', icon: '⭐', description: '', items: [] });
    setDirty(true); renderMenu();
    const h = $$('.cat h3').pop(); h.scrollIntoView({ block: 'center' }); h.focus(); document.execCommand('selectAll');
  });
  $('#bulkApply').addEventListener('click', () => {
    const pct = parseFloat($('#bulkPct').value); if (!pct) return toast('Вкажіть відсоток: 10 = +10%, -5 = знижка 5%', true);
    const sel = $('#bulkCat').value, cats = sel === 'all' ? menu.categories : [menu.categories[+sel]];
    if (!confirm(`Змінити ціни на ${pct > 0 ? '+' : ''}${pct}% (${sel === 'all' ? 'усе меню' : cats[0].name})?`)) return;
    cats.forEach(c => c.items.forEach(it => (it.variants || []).forEach(v => { if (hasPrice(v.price)) v.price = Math.max(0, Math.round(v.price * (1 + pct / 100))); })));
    setDirty(true); renderMenu(); toast('Ціни перераховано — не забудьте «Зберегти зміни»');
  });
  $('#ebSave').addEventListener('click', async () => {
    const empty = []; menu.categories.forEach(c => c.items.forEach(it => { if (!String(it.name || '').trim()) empty.push(c.name); }));
    if (empty.length) return toast(`Є позиція без назви в категорії «${empty[0]}»`, true);
    menu.categories.forEach(c => { if (!c.name.trim()) c.name = 'Без назви'; if (!c.id) c.id = 'cat' + Math.random().toString(36).slice(2, 8); });
    $('#ebSave').disabled = true;
    try { await saveFile('menu', 'data/menu.json', menu, 'Меню: зміни через сайт'); setDirty(false); toast(savedText()); }
    catch (err) { $('#ebSave').disabled = false; toast(err.message, true); }
  });

  /* ---------- вхід / вихід ---------- */
  const openModal = id => { const m = $(id); m.hidden = false; const f = m.querySelector('input:not([type=checkbox])'); if (f) setTimeout(() => f.focus(), 50); };
  const closeModal = m => { m.hidden = true; };
  $$('.modal').forEach(m => {
    m.addEventListener('click', e => { if (e.target === m || e.target.closest('[data-close]')) closeModal(m); });
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') $$('.modal').forEach(closeModal); });
  $('#ownerLogin').addEventListener('click', async () => {
    if (editing) return toast('Ви вже в режимі редагування');
    if (FB && FB.user() && await FB.isAdmin()) return enterEdit();
    openModal('#loginModal');
  });
  $('#loginForm').addEventListener('submit', async e => {
    e.preventDefault(); $('#loginErr').textContent = '';
    const btn = e.target.querySelector('button[type=submit]'); btn.disabled = true;
    try {
      if (!FB && !$('#ghToken').value.trim()) { $('#loginErr').textContent = 'Підключення до бази…'; FB = await waitFB(25000); $('#loginErr').textContent = ''; if (FB) fbLoginUI(); }
      if (FB) {
        const email = $('#ownerEmail').value.trim(), pass = $('#ownerPw').value;
        if (!email || !pass) throw new Error('Введіть пошту і пароль');
        try { await FB.login(email, pass); } catch (er) { throw new Error(FB.errorText(er)); }
        if (!(await FB.isAdmin())) { await FB.logout(); throw new Error('Цей акаунт не має прав адміністратора'); }
        $('#ownerPw').value = ''; closeModal($('#loginModal'));
        await enterEdit(); btn.disabled = false; return;
      }
      if (STATIC) {
        const t = $('#ghToken').value.trim();
        if (!t) throw new Error('Вставте ключ GitHub');
        ghToken = t; await ghRead('data/menu.json'); // перевірка доступу
        if ($('#ghRemember').checked) lsSet('r66gh', t); else store.set('r66gh', t);
        $('#ghToken').value = ''; closeModal($('#loginModal'));
        await enterEdit(); btn.disabled = false; return;
      }
      if (!$('#ownerPw').value) throw new Error('Введіть пароль');
      const r = await api('login', 'POST', { password: $('#ownerPw').value });
      token = r.token; store.set('r66token', token); store.set('r66default', r.isDefault ? '1' : '');
      $('#ownerPw').value = ''; closeModal($('#loginModal'));
      await enterEdit();
      if (r.isDefault) toast('⚠ Стоїть стандартний пароль — змініть його кнопкою «🔑 Пароль»', true);
    } catch (err) { if (STATIC) ghToken = null; $('#loginErr').textContent = err.message; }
    btn.disabled = false;
  });
  $('#ownerForgot').addEventListener('click', async () => {
    const email = $('#ownerEmail').value.trim(), msg = $('#loginErr');
    if (!email) return (msg.textContent = 'Впишіть пошту — надішлемо лист для зміни пароля');
    if (!FB) FB = await waitFB(25000);
    if (!FB) return (msg.textContent = 'Немає звʼязку з базою. Спробуйте ще раз');
    try { await FB.resetPassword(email); msg.textContent = ''; toast('Лист для зміни пароля надіслано на ' + email + ' (перевірте «Спам»)'); }
    catch (e) { msg.textContent = FB.errorText(e); }
  });
  async function enterEdit() {
    editing = true; document.body.classList.add('editing');
    $('#editBar').hidden = false; $('#editTools').hidden = false; $('#menuSearch').closest('.menu-tools').hidden = true;
    try {
      if (FB) {
        const [m2, s2, r2] = await Promise.all([FB.getSite('menu'), FB.getSite('settings'), FB.reviews(true)]);
        if (m2) menu = m2; if (s2) { settings = s2; applySettings(); }
        reviews = r2;
      }
      else if (STATIC) { [menu, settings] = await Promise.all([ghRead('data/menu.json'), ghRead('data/settings.json')]); reviews = []; applySettings(); }
      else [menu, reviews] = await Promise.all([api('menu'), api('reviews?all=1')]);
    } catch (err) { toast(FB ? FB.errorText(err) : err.message, true); if (STATIC || FB) { exitEdit(); return; } }
    setDirty(false); renderMenu(); renderReviews();
    document.getElementById('menu').scrollIntoView({ behavior: 'smooth' });
  }
  async function exitEdit(silent) {
    editing = false; token = null; store.set('r66token', null);
    if (STATIC) { ghToken = null; lsSet('r66gh', null); store.set('r66gh', null); }
    document.body.classList.remove('editing');
    $('#editBar').hidden = true; $('#editTools').hidden = true; $('#menuSearch').closest('.menu-tools').hidden = false;
    try {
      if (FB) { await FB.logout(); reviews = await FB.reviews(false); }
      else if (STATIC) menu = await load('menu'); else [menu, reviews] = await Promise.all([api('menu'), api('reviews')]);
    } catch (e) {}
    dirty = false; renderMenu(); renderReviews();
    if (silent === true) openModal('#loginModal');
  }
  $('#ebExit').addEventListener('click', () => {
    if (dirty && !confirm('Є незбережені зміни. Вийти без збереження?')) return;
    exitEdit(); toast('Ви вийшли з режиму редагування');
  });
  window.addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  /* ---------- контакти і тексти ---------- */
  $('#ebSettings').addEventListener('click', () => {
    const f = $('#settingsForm');
    [...f.elements].forEach(el => { if (!el.name) return; if (el.type === 'checkbox') el.checked = !!settings[el.name]; else el.value = settings[el.name] || ''; });
    openModal('#settingsModal');
  });
  $('#settingsForm').addEventListener('submit', async e => {
    e.preventDefault();
    const next = { ...settings };
    [...e.target.elements].forEach(el => { if (!el.name) return; next[el.name] = el.type === 'checkbox' ? el.checked : el.value.trim(); });
    next.siteUrl = (next.siteUrl || '').replace(/\/+$/, '');
    try { await saveFile('settings', 'data/settings.json', next, 'Налаштування: зміни через сайт'); settings = next; applySettings(); closeModal($('#settingsModal')); toast(savedText()); }
    catch (err) { toast(err.message, true); }
  });
  $('#ebPassword').addEventListener('click', async () => {
    if (FB && FB.user()) {
      try { await FB.resetPassword(FB.user().email); toast('Лист для зміни пароля надіслано на ' + FB.user().email); }
      catch (e) { toast(FB.errorText(e), true); }
      return;
    }
    openModal('#pwModal');
  });
  $('#pwForm').addEventListener('submit', async e => {
    e.preventDefault(); const f = e.target;
    if (f.new.value !== f.new2.value) return toast('Нові паролі не збігаються', true);
    try {
      const r = await api('password', 'POST', { old: f.old.value, new: f.new.value });
      token = r.token; store.set('r66token', token); store.set('r66default', '');
      f.reset(); closeModal($('#pwModal')); toast('Пароль змінено ✓');
    } catch (err) { toast(err.message, true); }
  });

  /* ---------- відгуки ---------- */
  const fmtDate = d => new Date(d).toLocaleDateString('uk-UA', { day: 'numeric', month: 'long', year: 'numeric' });
  const stars = n => '★'.repeat(n) + '☆'.repeat(5 - n);
  function plural(n) { const a = n % 10, b = n % 100; if (a === 1 && b !== 11) return 'відгук'; if (a >= 2 && a <= 4 && (b < 12 || b > 14)) return 'відгуки'; return 'відгуків'; }
  function renderReviews() {
    const pub = reviews.filter(r => !r.hidden), n = pub.length;
    const avg = n ? pub.reduce((s, r) => s + r.rating, 0) / n : 0;
    $('#avgScore').textContent = n ? avg.toFixed(1).replace('.', ',') : '—';
    $('#avgStars').style.setProperty('--pct', (avg / 5 * 100) + '%');
    $('#avgCount').textContent = n ? `${n} ${plural(n)} гостей` : 'Ще немає відгуків — будьте першим!';
    $('#heroRating').textContent = n ? `★ ${avg.toFixed(1).replace('.', ',')} · ${n} ${plural(n)}` : '★ Залиште перший відгук';
    const listR = editing ? reviews : pub;
    $('#reviewList').innerHTML = listR.length ? listR.slice(0, editing ? listR.length : shown).map(r => `
      <article class="review${r.hidden ? ' is-off' : ''}" data-id="${esc(r.id)}"><div class="review-top"><span class="avatar">${esc((r.name || '?').trim().charAt(0).toUpperCase())}</span>
      <div><div class="review-name">${esc(r.name)}${r.hidden ? ' <span class="e-off-tag">прихований</span>' : ''}</div><div class="review-date">${fmtDate(r.date)}</div></div>
      <span class="review-stars" aria-label="Оцінка ${r.rating} з 5">${stars(r.rating)}</span></div><p>${esc(r.text)}</p>
      ${r.reply ? `<div class="review-reply"><b>Route 66 відповідає:</b> ${esc(r.reply)}</div>` : ''}
      ${editing ? `<div class="r-ctl">${FB ? '<button class="btn btn-outline btn-sm" data-rev="reply">Відповісти</button>' : ''}<button class="btn btn-outline btn-sm" data-rev="toggle">${r.hidden ? 'Опублікувати' : 'Сховати'}</button><button class="btn btn-outline btn-sm" data-rev="del">Видалити</button></div>` : ''}
      </article>`).join('')
      : '<div class="no-reviews"><b>Ваш відгук може бути першим</b>Розкажіть, як вам кава та атмосфера Route 66.</div>';
    $('#moreReviews').hidden = editing || n <= shown;
  }
  $('#moreReviews').addEventListener('click', () => { shown += 6; renderReviews(); });
  $('#reviewList').addEventListener('click', async e => {
    const b = e.target.closest('[data-rev]'); if (!b || !editing) return;
    const id = b.closest('.review').dataset.id, r = reviews.find(x => x.id === id);
    try {
      if (FB) {
        if (b.dataset.rev === 'reply') {
          const t = prompt('Відповідь закладу на відгук «' + r.name + '» (порожньо — прибрати відповідь):', r.reply || '');
          if (t === null) return;
          await FB.setReview(id, { reply: t.trim().slice(0, 600) }); r.reply = t.trim().slice(0, 600); toast('Відповідь збережено');
        } else if (b.dataset.rev === 'del') {
          if (!confirm(`Видалити відгук від «${r.name}» назавжди?`)) return;
          await FB.deleteReview(id); reviews = reviews.filter(x => x.id !== id); toast('Відгук видалено');
        } else {
          await FB.setReview(id, { hidden: !r.hidden }); r.hidden = !r.hidden; toast(r.hidden ? 'Відгук приховано' : 'Відгук опубліковано');
        }
        renderReviews(); return;
      }
      if (b.dataset.rev === 'del') {
        if (!confirm(`Видалити відгук від «${r.name}» назавжди?`)) return;
        await api('reviews/' + id, 'DELETE'); reviews = reviews.filter(x => x.id !== id); toast('Відгук видалено');
      } else {
        await api('reviews/' + id, 'PATCH', { hidden: !r.hidden }); r.hidden = !r.hidden; toast(r.hidden ? 'Відгук приховано' : 'Відгук опубліковано');
      }
      renderReviews();
    } catch (err) { toast(err.message, true); }
  });
  // момент, коли гість уперше побачив форму: бот, що надсилає миттєво, відсіюється
  let formSeenAt = Date.now(), formSeen = false;
  new IntersectionObserver(es => { if (es[0].isIntersecting && !formSeen) { formSeen = true; formSeenAt = Date.now(); } }, { threshold: .2 }).observe($('#reviewForm'));
  $('#reviewForm').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target, msg = $('#reviewMsg'), btn = f.querySelector('button');
    const data = { name: f.name.value.trim(), rating: +(f.querySelector('input[name=rating]:checked') || {}).value || 0, text: f.text.value.trim(), website: f.website.value };
    msg.className = 'form-msg err';
    if (data.name.length < 2) return (msg.textContent = 'Вкажіть, будь ласка, імʼя.');
    if (!data.rating) return (msg.textContent = 'Поставте оцінку зірочками.');
    if (data.text.length < 5) return (msg.textContent = 'Напишіть кілька слів про ваш візит.');
    // захист від ботів: пастка, «людський» час заповнення, частота, посилання
    if (data.website) { f.reset(); msg.className = 'form-msg ok'; msg.textContent = 'Дякуємо за відгук! ❤'; return; }
    if (Date.now() - formSeenAt < 4000) return (msg.textContent = 'Зачекайте кілька секунд і надішліть ще раз.');
    const lastSent = +(cacheGet('lastReview') || 0);
    if (Date.now() - lastSent < 60000) return (msg.textContent = 'Відгук уже надіслано. Наступний — через хвилину.');
    if (/(https?:\/\/|www\.)/i.test(data.text + ' ' + data.name)) return (msg.textContent = 'Посилання у відгуках не дозволені.');
    btn.disabled = true; msg.className = 'form-msg'; msg.textContent = 'Надсилаємо…';
    if (FB) {
      try {
        await FB.addReview(data); cacheSet('lastReview', Date.now());
        f.reset(); msg.className = 'form-msg ok'; msg.textContent = 'Дякуємо за відгук! ❤ Його вже бачать усі.';
        // одразу показуємо відгук у списку, навіть якщо перечитати базу не вдасться
        reviews.unshift({ id: 'new' + Date.now(), name: data.name, rating: data.rating, text: data.text, hidden: false, date: new Date().toISOString() });
        renderReviews();
        FB.reviews(editing).then(list => { reviews = list; renderReviews(); }).catch(() => {});
      } catch (err) { msg.className = 'form-msg err'; msg.textContent = FB.errorText(err); }
      btn.disabled = false; return;
    }
    try {
      const r = await api('reviews', 'POST', data);
      f.reset(); msg.className = 'form-msg ok';
      msg.textContent = r.pending ? 'Дякуємо! Відгук зʼявиться після перевірки.' : 'Дякуємо за відгук! ❤';
      reviews = await api(editing ? 'reviews?all=1' : 'reviews'); renderReviews();
    } catch (err) { msg.className = 'form-msg err'; msg.textContent = err.message; }
    btn.disabled = false;
  });

  /* ---------- QR-код ---------- */
  let qrTarget = '#menu';
  function baseUrl() {
    const s = (settings.siteUrl || '').trim().replace(/\/+$/, '');
    if (s) return /^https?:\/\//i.test(s) ? s + '/' : 'https://' + s + '/';
    return location.origin + location.pathname.replace(/index\.html$/, '');
  }
  window.R66qr = () => { try { renderQR(); } catch (e) {} }; // QR-бібліотека вантажиться асинхронно
  if (window.qrcode) window.R66qr(); else { const ql = document.getElementById('qrLib'); if (ql) ql.addEventListener('load', window.R66qr); }
  function renderQR() {
    const url = baseUrl() + qrTarget;
    const a = $('#qrLink'); a.textContent = url; a.href = url;
    const cv = $('#qrCanvas'), ctx = cv.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
    if (typeof qrcode !== 'function') { ctx.fillStyle = '#b84a0e'; ctx.font = '28px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('Немає інтернету для QR', 300, 300); return; }
    const qr = qrcode(0, 'H'); qr.addData(unescape(encodeURIComponent(url))); qr.make();
    const n = qr.getModuleCount(), cell = Math.floor(cv.width / (n + 4)), off = Math.floor((cv.width - cell * n) / 2);
    ctx.fillStyle = '#1c1410';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) ctx.fillRect(off + c * cell, off + r * cell, cell, cell);
    ctx.fillStyle = '#b84a0e';
    [[0, 0], [0, n - 7], [n - 7, 0]].forEach(([r, c]) => ctx.fillRect(off + (c + 2) * cell, off + (r + 2) * cell, cell * 3, cell * 3));
    const logo = new Image();
    logo.onload = () => { const s = cell * Math.round(n * 0.22), x = (cv.width - s) / 2; ctx.fillStyle = '#fff'; ctx.fillRect(x - cell, x - cell, s + cell * 2, s + cell * 2); ctx.drawImage(logo, x + s * 0.06, x, s * 0.88, s * 0.97); };
    logo.src = 'assets/logo.svg?v=mxaiuvvv';
  }
  $$('.qchip').forEach(b => b.addEventListener('click', () => { $$('.qchip').forEach(x => x.classList.toggle('active', x === b)); qrTarget = b.dataset.target; renderQR(); }));
  $('#qrDownload').addEventListener('click', () => {
    const cv = $('#qrCanvas'), out = document.createElement('canvas'), pad = 60;
    out.width = cv.width + pad * 2; out.height = cv.height + pad * 2 + 90;
    const c = out.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, out.width, out.height);
    c.drawImage(cv, pad, pad); c.fillStyle = '#b84a0e'; c.font = 'bold 40px Oswald, Arial'; c.textAlign = 'center';
    c.fillText('ROUTE 66 COFFEE DINER', out.width / 2, out.height - 60);
    const a = document.createElement('a'); a.download = 'route66-qr.png'; a.href = out.toDataURL('image/png'); a.click();
  });
  $('#qrPrint').addEventListener('click', () => window.print());
  $('#qrShare').addEventListener('click', async () => {
    const url = $('#qrLink').href;
    try {
      if (navigator.share) await navigator.share({ title: 'Route 66 Coffee Diner', url });
      else { await navigator.clipboard.writeText(url); $('#qrShare').textContent = 'Скопійовано ✓'; setTimeout(() => ($('#qrShare').textContent = 'Поділитися'), 2000); }
    } catch (e) { /* скасовано */ }
  });

  function fbLoginUI() {
    ['#ownerEmail', '#ownerPw', '#loginHint', '#ownerForgot'].forEach(s => ($(s).hidden = false)); $('#ghLogin').hidden = true;
    $('#loginHint').textContent = 'Увійдіть поштою і паролем адміністратора.';
  }
  window.addEventListener('r66:fb-ready', () => { if (!FB && window.R66FB) { FB = window.R66FB; fbLoginUI(); } });
  /* ---------- музика сайту (вмикає гість кнопкою 🎵): файл, посилання на mp3 або YouTube ---------- */
  const ytId = u => { const m = String(u).match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/))([\w-]{11})/); return m ? m[1] : ''; };
  const music = new Audio(); music.loop = true; music.preload = 'none'; music.volume = 0.6;
  let musicVol = 60, musicSrc = '', musicReady = '', yt = null, ytOn = false, ytFor = '';
  const musicOn = () => (yt ? ytOn : !music.paused);
  const touchDev = matchMedia('(pointer: coarse)').matches;
  let gainNode = null;
  function applyVol() {
    music.volume = musicVol / 100;
    if (gainNode) gainNode.gain.value = musicVol / 100;
    if (yt && yt.setVolume) try { yt.setVolume(musicVol); } catch (e) {}
  }
  function iosGain() { // викликається в момент дотику
    if (gainNode || !/^blob:/.test(music.src)) return;
    music.volume = 0.5; const ignored = music.volume !== 0.5; music.volume = musicVol / 100;
    if (!ignored) return;
    try { const C = window.AudioContext || window.webkitAudioContext, ctx = new C(); gainNode = ctx.createGain(); ctx.createMediaElementSource(music).connect(gainNode); gainNode.connect(ctx.destination); gainNode.gain.value = musicVol / 100; ctx.resume(); } catch (e) { gainNode = null; }
  }
  // на телефоні YouTube вмикається лише дотиком по самому плеєру — кладемо невидимий плеєр точно на кнопку
  function placeYT() {
    const box = document.getElementById('ytMusic'), b = $('#musicBtn');
    if (!box || !touchDev || box.classList.contains('splash')) return;
    if (b.hidden || !yt) { box.classList.remove('over'); return; }
    const r = b.getBoundingClientRect();
    box.classList.add('over'); Object.assign(box.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
  }
  addEventListener('resize', () => setTimeout(placeYT, 100));
  let splashOn = false;
  const splashSeen = () => { try { return sessionStorage.getItem('r66splash') === '1'; } catch (e) { return false; } };
  function closeSplash() {
    const s = document.getElementById('enterSplash'); if (!s || !splashOn) return;
    splashOn = false; try { sessionStorage.setItem('r66splash', '1'); } catch (e) {}
    s.classList.add('out'); setTimeout(() => s.remove(), 450);
    const box = document.getElementById('ytMusic'); if (box) { box.classList.remove('splash'); box.removeAttribute('style'); const fr = box.querySelector('iframe'); if (fr) fr.removeAttribute('style'); }
    document.documentElement.style.overflow = '';
    placeYT();
  }
  // невидимий плеєр YouTube точно на кнопці «Торкніться» (дотик потрапляє прямо в плеєр); ставимо, щойно плеєр готовий
  function splashPlayer() {
    const s = document.getElementById('enterSplash'), box = document.getElementById('ytMusic');
    if (!touchDev || !splashOn || !s || !yt || !box || !yt.playVideo) return; // на ПК клік по заставці вмикає музику сам
    const r = s.querySelector('.es-tap').getBoundingClientRect();
    box.classList.remove('over'); box.classList.add('splash');
    Object.assign(box.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
  }
  // музику справді чути (браузер міг увімкнути YouTube без звуку — це не рахується)
  function audible() {
    if (yt && yt.getPlayerState) { try { return yt.getPlayerState() === 1 && !yt.isMuted(); } catch (e) { return false; } }
    return !music.paused;
  }
  function showSplash() {
    if (splashOn || splashSeen() || userStopped() || audible() || document.body.classList.contains('editing')) return;
    splashOn = true;
    const s = document.createElement('div'); s.id = 'enterSplash';
    s.innerHTML = '<div class="es-in"><div class="es-top"><img src="assets/logo.svg" alt="" width="110" height="114"><b>ROUTE 66</b><i>Coffee Diner</i></div><span class="es-tap">' + (touchDev ? 'Торкніться' : 'Натисніть') + ', щоб увійти</span><small>🎵 з музикою</small></div>';
    document.body.appendChild(s); document.documentElement.style.overflow = 'hidden';
    splashPlayer();
    s.addEventListener('click', () => {
      setStopped(false);
      if (yt && yt.playVideo) { muteVideo(); yt.unMute(); yt.setVolume(musicVol); yt.playVideo(); ytOn = true; musicUI(); }
      else startMusic(false);
      closeSplash();
    });
    setTimeout(closeSplash, 20000); // не тримати заставку вічно
  }
  // дотик по невидимому плеєру: сторінка втрачає фокус — закриваємо заставку
  // після дотику плеєр має «дозвіл» від гостя — команда play вже не блокується
  addEventListener('blur', () => { if (!splashOn) return; setTimeout(() => { try { if (yt && yt.getPlayerState() !== 1) { muteVideo(); yt.unMute(); yt.playVideo(); } } catch (e) {} }, 150); setTimeout(() => { if (splashOn) closeSplash(); }, 900); });
  function musicUI() {
    const b = $('#musicBtn'), on = musicOn();
    b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
    b.setAttribute('aria-label', on ? 'Вимкнути музику' : 'Увімкнути музику');
    $('.mb-txt', b).textContent = on ? 'Вимкнути музику' : 'Увімкнути музику';
    $('.mb-short', b).textContent = on ? 'Стоп' : 'Музика';
    requestAnimationFrame(placeYT);
  }
  music.addEventListener('play', () => { musicUI(); closeSplash(); }); music.addEventListener('pause', musicUI);
  // YouTube: невидимий плеєр готується заздалегідь, щоб натискання одразу вмикало звук (вимога телефонів)
  function prepareYT(id) {
    if (ytFor === id) return; ytFor = id;
    const make = () => {
      let box = document.getElementById('ytMusic');
      if (!box) { box = document.createElement('div'); box.id = 'ytMusic'; box.innerHTML = '<div id="ytMusicP"></div>'; document.body.appendChild(box); }
      if (yt) { try { yt.destroy(); } catch (e) {} box.innerHTML = '<div id="ytMusicP"></div>'; }
      yt = new YT.Player('ytMusicP', { width: 200, height: 200, videoId: id,
        playerVars: { playsinline: 1, controls: 0, loop: 1, playlist: id, rel: 0, origin: location.origin },
        events: { onReady: e => { e.target.setVolume(musicVol); placeYT(); autoMusic(); if (splashOn) splashPlayer(); else setTimeout(showSplash, 1500); },
          onStateChange: e => {
            const was = ytOn;
            ytOn = (e.data === 1 || e.data === 3) && !e.target.isMuted(); if (e.data === 0) { e.target.playVideo(); ytOn = true; }
            if (e.data === 1 && !e.target.isMuted()) { setStopped(false); muteVideo(); closeSplash(); }
            if (e.data === 2 && was && touchDev && !document.hidden) setStopped(true);
            musicUI();
          },
          onError: () => { ytOn = false; musicUI(); toast('Це відео з YouTube не можна вбудувати — спробуйте інше посилання або файл MP3'); } } });
    };
    if (window.YT && YT.Player) return make();
    const prev = window.onYouTubeIframeAPIReady; window.onYouTubeIframeAPIReady = () => { prev && prev(); make(); };
    if (!document.getElementById('ytApi')) { const s = document.createElement('script'); s.id = 'ytApi'; s.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(s); }
  }
  function setupMusic(s) {
    const b = $('#musicBtn'), src = String(s.music || '').trim();
    b.hidden = !src; b.title = s.musicTitle ? '🎵 ' + s.musicTitle : 'Музика';
    musicVol = Math.max(5, Math.min(100, +s.musicVolume || 60)); applyVol();
    if (src === musicSrc) return;
    musicSrc = src; musicReady = ''; music.pause();
    if (yt && yt.pauseVideo) try { yt.pauseVideo(); } catch (e) {}
    const id = ytId(src);
    if (src) showSplash(); // заставка одразу при вході (телефон і ПК), без очікування
    if (id) prepareYT(id);
    else {
      yt = null; ytFor = ''; const box = document.getElementById('ytMusic'); if (box) box.classList.remove('over');
      if (/^audio:/.test(src)) {
        if (FB) { b.classList.add('loading'); FB.loadAudio(src.slice(6)).then(u => { if (musicSrc !== src) return; music.src = u; musicReady = src; b.classList.remove('loading'); autoMusic(); setTimeout(showSplash, 300); }).catch(() => b.classList.remove('loading')); }
      } else if (src) { music.preload = 'auto'; music.src = src; musicReady = src; autoMusic(); setTimeout(showSplash, 300); }
    }
    musicUI();
  }
  function muteVideo() { const av = document.getElementById('aboutVideo'); if (av && !av.muted) av.muted = true; } // відео з Instagram і музика не грають разом
  // гість натиснув «Стоп» — більше сама не вмикається (до закриття вкладки)
  const userStopped = () => { try { return sessionStorage.getItem('r66musicOff') === '1'; } catch (e) { return false; } };
  const setStopped = v => { try { v ? sessionStorage.setItem('r66musicOff', '1') : sessionStorage.removeItem('r66musicOff'); } catch (e) {} };
  async function startMusic(auto) {
    const b = $('#musicBtn');
    if (!musicSrc || musicOn()) return true;
    if (ytId(musicSrc)) {
      if (!yt || !yt.playVideo) { if (!auto) toast('Музика ще завантажується, спробуйте за секунду'); return false; }
      muteVideo(); yt.unMute(); yt.playVideo();
      if (!auto) { ytOn = true; musicUI(); setTimeout(() => { try { const st = yt.getPlayerState(); if (st !== 1 && st !== 3) { ytOn = false; musicUI(); } } catch (e) {} }, 2500); }
      return true;
    }
    try {
      if (musicReady !== musicSrc) {
        if (/^audio:/.test(musicSrc)) { if (!FB) throw new Error('немає звʼязку'); b.classList.add('loading'); music.src = await FB.loadAudio(musicSrc.slice(6)); }
        else music.src = musicSrc;
        musicReady = musicSrc;
      }
      muteVideo(); iosGain();
      await music.play(); b.classList.remove('loading'); return true;
    } catch (e) { b.classList.remove('loading'); if (!auto) toast('Музика не відтворюється — потрібен файл MP3 або посилання на YouTube'); return false; }
  }
  // за замовчуванням музика увімкнена: пробуємо одразу, а якщо браузер не дав — при першому дотику/кліку будь-де
  function autoMusic() { if (musicSrc && !userStopped() && !musicOn()) startMusic(true); }
  function firstTouch(e) {
    if (e.target.closest && e.target.closest('#musicBtn, #avSound, #aboutVideo, .modal, input, textarea, select')) return;
    if (!musicSrc || userStopped() || musicOn()) return;
    startMusic(true);
  };
  ['click', 'keydown', 'touchend'].forEach(t => document.addEventListener(t, firstTouch, true));
  $('#musicBtn').addEventListener('click', async () => {
    if (musicOn()) {
      setStopped(true);
      if (yt && ytOn) { yt.pauseVideo(); ytOn = false; musicUI(); } else music.pause();
      return;
    }
    setStopped(false);
    if (ytId(musicSrc)) return startMusic(false);
    startMusic(false);
  });
  { const av = document.getElementById('aboutVideo'); if (av) av.addEventListener('volumechange', () => {
    if (av.muted) return;
    if (!music.paused) music.pause();
    if (yt && ytOn) { yt.pauseVideo(); ytOn = false; musicUI(); }
  }); }
  /* ---------- старт ---------- */
  (async () => {
    // миттєвий показ: меню з копії в браузері (або з файлу сайту), не чекаючи бази — база потім тихо оновить
    // порівняння без урахування порядку полів (база віддає поля в іншому порядку, ніж копія)
    const stable = v => JSON.stringify(v, (k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.keys(x).sort().reduce((o, key) => ((o[key] = x[key]), o), {}) : x));
    let painted = "";
    const paint = (mm, ss) => {
      const key = stable([mm || menu, ss || settings]); if (key === painted) return;
      painted = key; if (ss) settings = ss; if (mm) menu = mm;
      applySettings(); renderMenu();
    };
    {
      const boot = window.R66_BOOT || {}; // меню й налаштування, вшиті в сторінку при публікації
      const cm = cacheGet('menu') || boot.menu, cs = cacheGet('settings') || boot.settings;
      if (cm && cs) paint(cm, cs);
      else {
        const sj = u => fetch(u, { cache: 'no-cache' }).then(x => (x.ok ? x.json() : null)).catch(() => null);
        Promise.all([cm || sj('data/menu.json'), cs || sj('data/settings.json')]).then(([mm, ss]) => { if (mm && !painted) paint(mm, ss); });
      }
    }
    FB = await waitFB();
    let m, s, r;
    if (FB) {
      // меню і налаштування з бази; якщо база недоступна — з кешу браузера, потім із файлів сайту
      const get = async name => {
        try { const v = await FB.getSite(name); if (v) { cacheSet(name, v); return v; } } catch (e) { const c = cacheGet(name); if (c) return c; }
        return load(name);
      };
      fbLoginUI();
      [m, s, r] = await Promise.allSettled([get('menu'), get('settings'), FB.reviews(false)]);
    } else {
      // спершу меню — воно ж визначає, чи є сервер (STATIC)
      [m] = await Promise.allSettled([load('menu')]);
      [s, r] = await Promise.allSettled([load('settings'), load('reviews')]);
    }
    if (STATIC && !FB) {
      // без сервера відгуки не зберегти — ховаємо все, що з ними повʼязано
      ['#reviews', '#heroRating', '#ebPassword', '#ownerPw', '#loginHint', '#ownerEmail', '#ownerForgot'].forEach(s => ($(s).hidden = true));
      $$('a[href="#reviews"], .qchip[data-target="#reviews"]').forEach(a => (a.hidden = true));
      $('#ghLogin').hidden = false;
      token = null;
    }
    if (r.status === 'fulfilled') reviews = r.value;
    if (m.status === 'fulfilled' || s.status === 'fulfilled') paint(m.status === 'fulfilled' ? m.value : null, s.status === 'fulfilled' ? s.value : null);
    else if (!painted) $('#menuList').innerHTML = '<p class="loading">Не вдалося завантажити меню. Оновіть сторінку.</p>';
    if (!painted) { applySettings(); renderMenu(); }
    // зміни з адмінки — одразу на всіх відкритих сторінках, без перезавантаження
    if (FB && FB.watchSite) ['menu', 'settings'].forEach(name => FB.watchSite(name, v => {
      if (editing) return; cacheSet(name, v);
      name === 'menu' ? paint(v, null) : paint(null, v);
    }));
    renderReviews();
    if (FB) {
      if (/^#(admin|owner)$/.test(location.hash)) {
        history.replaceState(null, '', location.pathname);
        const u = await new Promise(res => { const off = FB.onAuth(x => { off(); res(x); }); });
        if (u && await FB.isAdmin()) await enterEdit().catch(() => {}); else openModal('#loginModal');
      } else if (location.hash.length > 1) { const t = document.querySelector(location.hash); if (t) setTimeout(() => t.scrollIntoView(), 50); }
    }
    else if (STATIC) {
      $('#ghRepoName').textContent = ghRepo().split('/')[1];
      if (/^#(admin|owner)$/.test(location.hash)) { history.replaceState(null, '', location.pathname); if (ghToken) await enterEdit().catch(() => {}); else openModal('#loginModal'); }
      else if (ghToken) await enterEdit().catch(() => {});
      else if (location.hash.length > 1) { const t = document.querySelector(location.hash); if (t) setTimeout(() => t.scrollIntoView(), 50); }
    }
    else if (location.hash === '#admin' || location.hash === '#owner') {
      history.replaceState(null, '', location.pathname);
      if (token) await enterEdit().catch(() => {}); else openModal('#loginModal');
    } else if (token) { await enterEdit().catch(() => {}); }
    else if (location.hash) { const t = document.querySelector(location.hash); if (t) setTimeout(() => t.scrollIntoView(), 50); }
  })();
})();

/* ---------- відео в «Про нас»: грає, коли видно; кнопка звуку ---------- */
(function () {
  'use strict';
  const v = document.getElementById('aboutVideo'), btn = document.getElementById('avSound');
  if (!v) return;
  new IntersectionObserver(es => {
    if (es[0].isIntersecting) { if (!v.src && v.dataset.src) v.src = v.dataset.src; v.play().catch(() => {}); } else v.pause();
  }, { threshold: 0.35 }).observe(v);
  const sync = () => {
    if (!btn) return;
    btn.textContent = v.muted ? '🔇' : '🔊';
    btn.setAttribute('aria-pressed', String(!v.muted));
    btn.setAttribute('aria-label', v.muted ? 'Увімкнути звук' : 'Вимкнути звук');
  };
  v.addEventListener('volumechange', sync);
  if (btn) btn.addEventListener('click', () => {
    v.muted = !v.muted;
    if (!v.muted) v.play().catch(() => {});
  });
})();

/* ---------- відео закладу фоном за меню: вантажиться і грає, лише коли меню на екрані ---------- */
(function () {
  'use strict';
  const v = document.getElementById('menuBg'), sec = document.getElementById('menu');
  if (!v || !sec) return;
  // Кадр із відео стоїть фоном завжди (CSS), тож навіть без автозапуску фон видно.
  // Телефони в режимі енергозбереження/«менше руху» блокують автозапуск — тоді пробуємо
  // запустити відео при першому дотику до екрана.
  let loaded = false, inView = false;
  v.addEventListener('playing', () => v.classList.add('on'));
  const tryPlay = () => { if (!loaded) { v.src = v.dataset.src; loaded = true; } v.play().catch(() => {}); };
  const onTouch = () => { if (inView) tryPlay(); if (!v.paused) { removeEventListener('touchstart', onTouch); removeEventListener('click', onTouch); } };
  addEventListener('touchstart', onTouch, { passive: true });
  addEventListener('click', onTouch);
  new IntersectionObserver(es => {
    inView = es[0].isIntersecting;
    if (inView) tryPlay(); else if (loaded) v.pause();
  }, { rootMargin: '300px 0px' }).observe(sec);
})();

