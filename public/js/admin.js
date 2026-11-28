/* Route 66 Coffee Diner — адмін-панель (Firebase: вхід поштою, меню, відгуки, налаштування) */
(function () {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clone = v => JSON.parse(JSON.stringify(v));
  const hasPrice = p => p !== null && p !== undefined && p !== '';
  const BADGES = ['новинка', 'хіт', 'сезон'];
  const SECTIONS = [
    { id: 'about', name: 'Про нас', hint: 'Опис закладу, переваги і відео' },
    { id: 'style', name: 'Фірмовий стиль', hint: 'Ретро-табличка і стакани' },
    { id: 'reviews', name: 'Відгуки', hint: 'Відгуки гостей і форма для нового відгуку' },
    { id: 'qr', name: 'QR-код', hint: 'QR-код меню для столиків' }
  ];

  let FB = null, menu = null, saved = null, settings = {}, reviews = [], gallery = [];
  let curCat = 0, editRef = null, dirty = false;

  let tt;
  function toast(msg, bad) { const t = $('#toast'); t.textContent = msg; t.className = 'toast show' + (bad ? ' bad' : ''); clearTimeout(tt); tt = setTimeout(() => (t.className = 'toast'), 3200); }
  const errText = e => (FB && FB.errorText ? FB.errorText(e) : (e && e.message) || 'Помилка');
  const fetchJSON = url => fetch(url + '?t=' + Date.now(), { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null);

  /* ---------- підключення і вхід ---------- */
  function waitFB() {
    if ('R66FB' in window) return Promise.resolve(window.R66FB);
    return new Promise(res => {
      const t = setTimeout(() => res(window.R66FB || null), 8000);
      window.addEventListener('r66:fb-ready', () => { clearTimeout(t); res(window.R66FB || null); }, { once: true });
    });
  }
  (async () => {
    FB = await waitFB();
    if (!FB) { $('#fbState').textContent = 'Немає звʼязку з базою. Перевірте інтернет і оновіть сторінку.'; return; }
    $('#fbState').textContent = '';
    const u = await new Promise(res => { const off = FB.onAuth(x => { off(); res(x); }); });
    if (u && await FB.isAdmin()) start(); else if (u) await FB.logout();
  })();

  $('#loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('#loginErr'); err.textContent = '';
    if (!FB) return (err.textContent = 'Немає звʼязку з базою');
    const email = $('#lEmail').value.trim(), pass = $('#lPass').value;
    if (!email || !pass) return (err.textContent = 'Введіть пошту і пароль');
    const btn = e.target.querySelector('button[type=submit]'); btn.disabled = true;
    try {
      await FB.login(email, pass);
      if (!(await FB.isAdmin())) { await FB.logout(); throw new Error('Цей акаунт не має прав адміністратора'); }
      $('#lPass').value = '';
      await start();
    } catch (er) { err.textContent = er.code ? errText(er) : er.message; }
    btn.disabled = false;
  });
  $('#forgot').addEventListener('click', async () => {
    const email = $('#lEmail').value.trim();
    if (!email) return ($('#loginErr').textContent = 'Впишіть пошту, і ми надішлемо лист для зміни пароля');
    try { await FB.resetPassword(email); $('#loginErr').textContent = ''; toast('Якщо така пошта є, лист для зміни пароля вже надіслано'); }
    catch (e) { $('#loginErr').textContent = errText(e); }
  });
  $('#logout').addEventListener('click', async () => {
    if (dirty && !confirm('Є незбережені зміни в меню. Вийти без збереження?')) return;
    dirty = false; await FB.logout(); location.reload();
  });
  window.addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  async function start() {
    $('#loginView').hidden = true; $('#appView').hidden = false;
    $('#userEmail').textContent = FB.user() ? FB.user().email : '';
    const [m, s, r, g] = await Promise.all([
      FB.getSite('menu').catch(() => null),
      FB.getSite('settings').catch(() => null),
      FB.reviews(true).catch(e => { toast('Відгуки: ' + errText(e), true); return []; }),
      fetchJSON('assets/dishes/index.json')
    ]);
    menu = m || await fetchJSON('data/menu.json') || { currency: '₴', categories: [] };
    settings = s || await fetchJSON('data/settings.json') || {};
    reviews = r || []; gallery = g || [];
    saved = clone(menu);
    renderAll();
  }

  /* ---------- вкладки ---------- */
  function go(tab) {
    $$('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === tab));
    $$('.pane').forEach(p => (p.hidden = p.id !== 'pane-' + tab));
    $('#side').classList.remove('open');
    window.scrollTo(0, 0);
  }
  $$('.tab').forEach(t => t.addEventListener('click', () => go(t.dataset.tab)));
  $('#sideToggle').addEventListener('click', () => $('#side').classList.toggle('open'));
  $$('[data-go]').forEach(b => b.addEventListener('click', () => { go(b.dataset.go); if (b.dataset.new === 'item') openItem(null); }));

  function renderAll() { renderOverview(); renderCats(); renderItems(); renderReviews(); fillSettings(); renderSections(); }

  /* ---------- огляд ---------- */
  function renderOverview() {
    const items = menu.categories.flatMap(c => c.items || []);
    const pub = reviews.filter(r => !r.hidden);
    const avg = pub.length ? (pub.reduce((s, r) => s + r.rating, 0) / pub.length).toFixed(1).replace('.', ',') : '—';
    const cards = [
      [items.length, 'страв у меню'], [menu.categories.length, 'категорій'],
      [items.filter(i => i.hidden).length, 'немає в наявності'],
      [reviews.length, 'відгуків'], [avg, 'середня оцінка'], [reviews.filter(r => !r.reply).length, 'без відповіді']
    ];
    $('#statCards').innerHTML = cards.map(([n, t]) => `<div class="card"><b>${esc(n)}</b><span>${t}</span></div>`).join('');
    $('#lastReviews').innerHTML = reviews.slice(0, 4).map(r => `<div class="mini-rev"><b>${esc(r.name)}</b> <span class="st">${'★'.repeat(r.rating)}</span><br>${esc(r.text.slice(0, 140))}</div>`).join('') || '<p class="muted">Відгуків поки немає.</p>';
    const noReply = reviews.filter(r => !r.reply && !r.hidden).length;
    $('#revCount').textContent = noReply; $('#revCount').hidden = !noReply;
  }

  /* ---------- меню: категорії ---------- */
  function setDirty(v) { dirty = v; $('#saveBar').hidden = !v; if (v) renderOverview(); }
  function renderCats() {
    if (curCat >= menu.categories.length) curCat = Math.max(0, menu.categories.length - 1);
    $('#catList').innerHTML = menu.categories.map((c, i) => `
      <li class="cat-li${i === curCat ? ' active' : ''}${c.hidden ? ' off' : ''}" data-i="${i}">
        <span>${esc(c.icon || '☕')}</span><span class="nm">${esc(c.name)}</span><span class="cnt">${(c.items || []).length}</span>
        <button class="icon-btn" data-cat="up" title="Вище">↑</button><button class="icon-btn" data-cat="down" title="Нижче">↓</button>
      </li>`).join('') || '<li class="muted">Категорій немає</li>';
    $('#bulkCat').innerHTML = '<option value="all">Усе меню</option>' + menu.categories.map((c, i) => `<option value="${i}">${esc(c.name)}</option>`).join('');
    const c = menu.categories[curCat];
    $('#catEdit').innerHTML = c ? `
      <label>Іконка<input data-ce="icon" value="${esc(c.icon || '')}" maxlength="4"></label>
      <label>Назва категорії<input data-ce="name" value="${esc(c.name)}" maxlength="50"></label>
      <label class="desc">Підзаголовок<input data-ce="description" value="${esc(c.description || '')}" maxlength="120"></label>
      <div class="acts">
        <button class="icon-btn" data-cact="hide" title="${c.hidden ? 'Показати на сайті' : 'Сховати з сайту'}">${c.hidden ? '🚫' : '👁'}</button>
        <button class="icon-btn" data-cact="del" title="Видалити категорію">🗑</button>
      </div>` : '';
  }
  $('#catList').addEventListener('click', e => {
    const li = e.target.closest('.cat-li'); if (!li) return;
    const i = +li.dataset.i, b = e.target.closest('[data-cat]');
    if (b) {
      const j = b.dataset.cat === 'up' ? i - 1 : i + 1;
      if (j < 0 || j >= menu.categories.length) return;
      [menu.categories[i], menu.categories[j]] = [menu.categories[j], menu.categories[i]];
      curCat = j; setDirty(true);
    } else curCat = i;
    $('#mSearch').value = ''; renderCats(); renderItems();
  });
  $('#catEdit').addEventListener('input', e => {
    const k = e.target.dataset.ce; if (!k) return;
    menu.categories[curCat][k] = e.target.value; setDirty(true);
    const li = $(`.cat-li[data-i="${curCat}"]`);
    if (li) { li.children[0].textContent = menu.categories[curCat].icon || '☕'; li.querySelector('.nm').textContent = menu.categories[curCat].name; }
  });
  $('#catEdit').addEventListener('click', e => {
    const b = e.target.closest('[data-cact]'); if (!b) return;
    const c = menu.categories[curCat];
    if (b.dataset.cact === 'hide') { c.hidden = !c.hidden; toast(c.hidden ? 'Категорію сховано з сайту' : 'Категорію показано'); }
    else {
      if (!confirm(`Видалити категорію «${c.name}» разом з усіма стравами (${(c.items || []).length})?`)) return;
      menu.categories.splice(curCat, 1); curCat = 0;
    }
    setDirty(true); renderCats(); renderItems();
  });
  $('#addCat').addEventListener('click', () => {
    const name = prompt('Назва нової категорії:', 'Нова категорія'); if (!name) return;
    menu.categories.push({ id: 'cat' + Date.now().toString(36), name: name.trim(), icon: '⭐', description: '', items: [] });
    curCat = menu.categories.length - 1; setDirty(true); renderCats(); renderItems();
  });

  /* ---------- меню: страви ---------- */
  const priceTags = it => (it.variants || []).map(v => `<span>${esc(v.label || 'ціна')} <b>${hasPrice(v.price) ? v.price + ' ₴' : '—'}</b></span>`).join('');
  function itemRow(it, ci, ii, showCat) {
    const img = it.image ? `style="background-image:url('${esc(it.image)}')"` : '';
    return `<div class="it${it.hidden ? ' off' : ''}" data-ci="${ci}" data-ii="${ii}">
      <div class="th" ${img}>${it.image ? '' : '🍽'}</div>
      <div><div class="nm">${esc(it.name || '(без назви)')}${it.badge ? `<span class="tag">${esc(it.badge)}</span>` : ''}${it.hidden ? '<span class="tag gray">немає</span>' : ''}</div>
        ${showCat ? `<div class="found-in">${esc(menu.categories[ci].name)}</div>` : ''}
        ${it.desc ? `<div class="ds">${esc(it.desc)}</div>` : ''}
        <div class="pr">${priceTags(it)}</div></div>
      <div class="acts">
        <button class="icon-btn" data-it="edit" title="Редагувати">✏️</button>
        <button class="icon-btn" data-it="hide" title="${it.hidden ? 'Є в наявності' : 'Немає в наявності'}">${it.hidden ? '🚫' : '👁'}</button>
        <button class="icon-btn" data-it="up" title="Вище">↑</button>
        <button class="icon-btn" data-it="down" title="Нижче">↓</button>
        <button class="icon-btn" data-it="dup" title="Дублювати">⧉</button>
        <button class="icon-btn" data-it="del" title="Видалити">🗑</button>
      </div></div>`;
  }
  function renderItems() {
    const q = $('#mSearch').value.trim().toLowerCase();
    $('#catEdit').hidden = !!q;
    if (q) {
      const rows = [];
      menu.categories.forEach((c, ci) => (c.items || []).forEach((it, ii) => { if ((it.name + ' ' + (it.desc || '')).toLowerCase().includes(q)) rows.push(itemRow(it, ci, ii, true)); }));
      $('#itemList').innerHTML = rows.join('') || '<p class="empty">Нічого не знайдено</p>';
      return;
    }
    const c = menu.categories[curCat];
    $('#itemList').innerHTML = c ? ((c.items || []).map((it, ii) => itemRow(it, curCat, ii, false)).join('') || '<p class="empty">У цій категорії ще немає страв. Натисніть «+ Нова страва».</p>') : '<p class="empty">Створіть першу категорію</p>';
  }
  $('#mSearch').addEventListener('input', renderItems);
  $('#itemList').addEventListener('click', e => {
    const b = e.target.closest('[data-it]'), row = e.target.closest('.it'); if (!row) return;
    const ci = +row.dataset.ci, ii = +row.dataset.ii, list = menu.categories[ci].items, it = list[ii];
    const act = b ? b.dataset.it : 'edit';
    if (act === 'edit') return openItem({ ci, ii });
    if (act === 'hide') { it.hidden = !it.hidden; toast(it.hidden ? '«' + it.name + '» — немає в наявності' : '«' + it.name + '» знову в меню'); }
    if (act === 'up' && ii > 0) [list[ii - 1], list[ii]] = [list[ii], list[ii - 1]];
    if (act === 'down' && ii < list.length - 1) [list[ii + 1], list[ii]] = [list[ii], list[ii + 1]];
    if (act === 'dup') list.splice(ii + 1, 0, Object.assign(clone(it), { name: it.name + ' (копія)' }));
    if (act === 'del') { if (!confirm(`Видалити «${it.name}» з меню?`)) return; list.splice(ii, 1); }
    setDirty(true); renderItems(); renderCats();
  });
  $('#addItem').addEventListener('click', () => openItem(null));

  /* ---------- вікно страви ---------- */
  const f = $('#itemForm');
  function varRow(v = { label: '', price: null }) {
    return `<div class="var-row"><input data-v="label" placeholder="обʼєм, напр. 250 мл" value="${esc(v.label || '')}"><input data-v="price" type="number" min="0" step="1" placeholder="ціна, ₴" value="${hasPrice(v.price) ? v.price : ''}"><button class="icon-btn" type="button" data-delvar title="Прибрати">✕</button></div>`;
  }
  function setPhoto(src) {
    f.image.value = src || '';
    const p = $('#photoPrev');
    p.style.backgroundImage = src ? `url("${src.replace(/"/g, '%22')}")` : '';
    p.innerHTML = src ? '' : '<span>без фото</span>';
  }
  function openItem(ref) {
    if (!menu.categories.length) return toast('Спочатку створіть категорію', true);
    editRef = ref;
    const it = ref ? menu.categories[ref.ci].items[ref.ii] : { name: '', variants: [{ label: '', price: null }] };
    $('#itemTitle').textContent = ref ? 'Редагувати страву' : 'Нова страва';
    f.name.value = it.name || ''; f.desc.value = it.desc || ''; f.badge.value = it.badge || ''; f.hidden.checked = !!it.hidden;
    f.cat.innerHTML = menu.categories.map((c, i) => `<option value="${i}">${esc(c.icon || '')} ${esc(c.name)}</option>`).join('');
    f.cat.value = String(ref ? ref.ci : curCat);
    $('#varRows').innerHTML = (it.variants && it.variants.length ? it.variants : [{}]).map(varRow).join('');
    setPhoto(it.image || '');
    $('#delItem').hidden = !ref; $('#itemErr').textContent = '';
    $('#itemModal').hidden = false; setTimeout(() => f.name.focus(), 50);
  }
  $('#addVar').addEventListener('click', () => $('#varRows').insertAdjacentHTML('beforeend', varRow()));
  $('#varRows').addEventListener('click', e => {
    if (!e.target.closest('[data-delvar]')) return;
    if ($$('.var-row').length > 1) e.target.closest('.var-row').remove();
    else $$('.var-row input').forEach(i => (i.value = ''));
  });
  f.image.addEventListener('input', () => setPhoto(f.image.value.trim()));
  $('#clearPhoto').addEventListener('click', () => setPhoto(''));
  $('#pickPhoto').addEventListener('click', () => {
    $('#gallery').innerHTML = gallery.map(n => `<button type="button" data-src="assets/dishes/${esc(n)}" title="${esc(n)}"><img src="assets/dishes/${esc(n)}" alt="" loading="lazy"></button>`).join('') || '<p class="muted">Галерея порожня</p>';
    $('#galleryModal').hidden = false;
  });
  $('#gallery').addEventListener('click', e => { const b = e.target.closest('[data-src]'); if (!b) return; setPhoto(b.dataset.src); $('#galleryModal').hidden = true; });
  f.addEventListener('submit', e => {
    e.preventDefault();
    const name = f.name.value.trim();
    if (!name) return ($('#itemErr').textContent = 'Вкажіть назву страви');
    const variants = $$('.var-row').map(r => {
      const label = r.querySelector('[data-v=label]').value.trim(), pv = r.querySelector('[data-v=price]').value;
      return { label, price: pv === '' ? null : Math.max(0, Math.round(+pv)) };
    }).filter((v, i, a) => v.label || hasPrice(v.price) || a.length === 1);
    if (!variants.length) variants.push({ label: '', price: null });
    const item = ref => Object.assign(ref || {}, { name, variants });
    const it = item(editRef ? menu.categories[editRef.ci].items[editRef.ii] : null);
    const setOpt = (k, v) => { if (v) it[k] = v; else delete it[k]; };
    setOpt('desc', f.desc.value.trim()); setOpt('badge', f.badge.value); setOpt('image', f.image.value.trim()); setOpt('hidden', f.hidden.checked);
    const toCat = +f.cat.value;
    if (editRef) {
      if (toCat !== editRef.ci) { menu.categories[editRef.ci].items.splice(editRef.ii, 1); menu.categories[toCat].items.push(it); }
    } else (menu.categories[toCat].items = menu.categories[toCat].items || []).push(it);
    curCat = toCat; $('#itemModal').hidden = true;
    setDirty(true); renderCats(); renderItems();
    toast('Готово. Не забудьте «Зберегти зміни»');
  });
  $('#delItem').addEventListener('click', () => {
    if (!editRef) return;
    const it = menu.categories[editRef.ci].items[editRef.ii];
    if (!confirm(`Видалити «${it.name}» з меню?`)) return;
    menu.categories[editRef.ci].items.splice(editRef.ii, 1);
    $('#itemModal').hidden = true; setDirty(true); renderCats(); renderItems();
  });
  $$('.modal').forEach(m => m.addEventListener('click', e => { if (e.target === m || e.target.closest('[data-close]')) m.hidden = true; }));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') $$('.modal').forEach(m => (m.hidden = true)); });

  /* ---------- масова зміна цін ---------- */
  $('#bulkApply').addEventListener('click', () => {
    const pct = parseFloat($('#bulkPct').value); if (!pct) return toast('Вкажіть відсоток: 10 = +10%, -5 = знижка 5%', true);
    const sel = $('#bulkCat').value, cats = sel === 'all' ? menu.categories : [menu.categories[+sel]];
    if (!confirm(`Змінити ціни на ${pct > 0 ? '+' : ''}${pct}% (${sel === 'all' ? 'усе меню' : cats[0].name})? Ціни округлюються до гривні.`)) return;
    cats.forEach(c => (c.items || []).forEach(it => (it.variants || []).forEach(v => { if (hasPrice(v.price)) v.price = Math.max(0, Math.round(v.price * (1 + pct / 100))); })));
    $('#bulkPct').value = ''; setDirty(true); renderItems(); toast('Ціни перераховано. Натисніть «Зберегти зміни»');
  });

  /* ---------- збереження меню ---------- */
  $('#saveMenu').addEventListener('click', async () => {
    const bad = menu.categories.find(c => !String(c.name || '').trim());
    if (bad) return toast('Є категорія без назви', true);
    menu.categories.forEach(c => { if (!c.id) c.id = 'cat' + Math.random().toString(36).slice(2, 8); c.items = c.items || []; });
    const btn = $('#saveMenu'); btn.disabled = true;
    try { await FB.saveSite('menu', menu); saved = clone(menu); setDirty(false); toast('Збережено ✓ Гості вже бачать нове меню'); }
    catch (e) { toast('Не збережено: ' + errText(e), true); }
    btn.disabled = false;
  });
  $('#discard').addEventListener('click', () => {
    if (!confirm('Скасувати всі незбережені зміни в меню?')) return;
    menu = clone(saved); setDirty(false); renderCats(); renderItems(); renderOverview();
  });

  /* ---------- відгуки ---------- */
  const fmt = d => new Date(d).toLocaleString('uk-UA', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  function renderReviews() {
    const fl = $('#revFilter').value;
    const list = reviews.filter(r => fl === 'all' || (fl === 'visible' && !r.hidden) || (fl === 'hidden' && r.hidden) || (fl === 'noreply' && !r.reply));
    $('#revList').innerHTML = list.map(r => `
      <article class="rev${r.hidden ? ' off' : ''}" data-id="${esc(r.id)}">
        <div class="rev-top"><b>${esc(r.name)}</b><span class="st">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</span>${r.hidden ? '<span class="tag gray">приховано</span>' : ''}<span class="dt">${fmt(r.date)}</span></div>
        <p>${esc(r.text)}</p>
        <div class="reply-box"><label class="small">Відповідь закладу (видно під відгуком на сайті)<textarea maxlength="600" placeholder="Дякуємо, що завітали!">${esc(r.reply || '')}</textarea></label></div>
        <div class="acts">
          <button class="btn btn-sm" data-r="reply">Зберегти відповідь</button>
          <button class="btn btn-sec btn-sm" data-r="toggle">${r.hidden ? 'Показати на сайті' : 'Сховати'}</button>
          <button class="btn btn-sec btn-sm" data-r="del">Видалити</button>
        </div>
      </article>`).join('') || '<p class="empty">Відгуків немає.</p>';
  }
  $('#revFilter').addEventListener('change', renderReviews);
  $('#revReload').addEventListener('click', async () => {
    try { reviews = await FB.reviews(true); renderReviews(); renderOverview(); toast('Оновлено'); } catch (e) { toast(errText(e), true); }
  });
  $('#revList').addEventListener('click', async e => {
    const b = e.target.closest('[data-r]'); if (!b) return;
    const card = b.closest('.rev'), id = card.dataset.id, r = reviews.find(x => x.id === id);
    b.disabled = true;
    try {
      if (b.dataset.r === 'reply') { const t = card.querySelector('textarea').value.trim().slice(0, 600); await FB.setReview(id, { reply: t }); r.reply = t; toast(t ? 'Відповідь опубліковано' : 'Відповідь прибрано'); }
      if (b.dataset.r === 'toggle') { await FB.setReview(id, { hidden: !r.hidden }); r.hidden = !r.hidden; toast(r.hidden ? 'Відгук сховано' : 'Відгук знову на сайті'); }
      if (b.dataset.r === 'del') { if (!confirm(`Видалити відгук від «${r.name}» назавжди?`)) { b.disabled = false; return; } await FB.deleteReview(id); reviews = reviews.filter(x => x.id !== id); toast('Відгук видалено'); }
      renderReviews(); renderOverview();
    } catch (er) { toast(errText(er), true); b.disabled = false; }
  });

  /* ---------- налаштування і розділи ---------- */
  function fillSettings() {
    [...$('#settingsForm').elements].forEach(el => { if (el.name) el.value = settings[el.name] || ''; });
  }
  async function saveSettings(next, msg) {
    try { await FB.saveSite('settings', next); settings = next; toast(msg); } catch (e) { toast('Не збережено: ' + errText(e), true); }
  }
  $('#saveSettings').addEventListener('click', () => {
    const next = Object.assign({}, settings);
    [...$('#settingsForm').elements].forEach(el => { if (el.name) next[el.name] = el.value.trim(); });
    next.siteUrl = (next.siteUrl || '').replace(/\/+$/, '');
    saveSettings(next, 'Контакти і тексти збережено ✓');
  });
  function renderSections() {
    const sec = settings.sections || {};
    $('#sectionToggles').innerHTML = SECTIONS.map(s => `
      <label class="toggle"><input type="checkbox" data-sec="${s.id}" ${sec[s.id] === false ? '' : 'checked'}><div><b>${s.name}</b><span>${s.hint}</span></div></label>`).join('');
  }
  $('#saveSections').addEventListener('click', () => {
    const sections = {}; $$('[data-sec]').forEach(i => (sections[i.dataset.sec] = i.checked));
    saveSettings(Object.assign({}, settings, { sections }), 'Розділи сайту збережено ✓');
  });

  /* ---------- резервна копія, пароль ---------- */
  $('#exportAll').addEventListener('click', () => {
    const data = { savedAt: new Date().toISOString(), menu, settings, reviews };
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = 'route66-backup-' + new Date().toISOString().slice(0, 10) + '.json'; a.click();
  });
  $('#importMenu').addEventListener('change', async e => {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return;
    try {
      const d = JSON.parse(await file.text()); const m = d.menu || d;
      if (!Array.isArray(m.categories)) throw new Error('У файлі немає меню');
      if (!confirm('Замінити поточне меню меню з файлу? Потім натисніть «Зберегти зміни».')) return;
      menu = m; curCat = 0; setDirty(true); renderCats(); renderItems(); go('menu');
    } catch (er) { toast('Не вдалося прочитати файл: ' + er.message, true); }
  });
  $('#resetPass').addEventListener('click', async () => {
    try { await FB.resetPassword(FB.user().email); toast('Лист надіслано на ' + FB.user().email); } catch (e) { toast(errText(e), true); }
  });
})();
