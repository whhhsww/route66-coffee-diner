// Route 66 Coffee Diner — підключення до Firebase (база, вхід адміністратора, захист від ботів)
// Конфігурація вебзастосунку Firebase публічна за задумом: захист даних — у правилах бази (firestore.rules)
// та в App Check (reCAPTCHA), а не в секретності цих рядків.
const V = '13.3.0';
const base = `https://www.gstatic.com/firebasejs/${V}/`;

const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyAObeaXIE1-78WpsAjRPUuHdo4iZ-IpCA4',
  authDomain: 'sswws-bb591.firebaseapp.com',
  projectId: 'sswws-bb591',
  storageBucket: 'sswws-bb591.firebasestorage.app',
  messagingSenderId: '574981225538',
  appId: '1:574981225538:web:c14bf21c2df942300fc1db'
};
// Ключ reCAPTCHA Enterprise для App Check (невидима перевірка на бота). Порожньо — перевірка вимкнена.
const RECAPTCHA_SITE_KEY = '6LdGOzcuAAAAAALsb1D2_NpIjLmsqstNkgcFKeI5';

try {
  const [{ initializeApp }, fs, au] = await Promise.all([
    import(base + 'firebase-app.js'),
    import(base + 'firebase-firestore.js'),
    import(base + 'firebase-auth.js')
  ]);
  const app = initializeApp(FIREBASE_CONFIG);
  if (RECAPTCHA_SITE_KEY) {
    const ac = await import(base + 'firebase-app-check.js');
    const appCheck = ac.initializeAppCheck(app, { provider: new ac.ReCaptchaEnterpriseProvider(RECAPTCHA_SITE_KEY), isTokenAutoRefreshEnabled: true });
    window.R66AppCheck = () => ac.getToken(appCheck).then(t => !!t.token).catch(e => { console.warn('App Check', e); return false; });
  }
  const db = fs.getFirestore(app);
  const auth = au.getAuth(app);
  auth.languageCode = 'uk'; // лист «змінити пароль» — українською
  const clean = v => JSON.parse(JSON.stringify(v)); // прибрати undefined перед записом
  const toReview = d => {
    const x = d.data();
    const t = x.createdAt && x.createdAt.toDate ? x.createdAt.toDate() : new Date();
    return { id: d.id, name: x.name, rating: x.rating, text: x.text, hidden: !!x.hidden, reply: x.reply || '', date: t.toISOString() };
  };

  // фото з бази: id незмінний (нове фото = новий id), тож кеш у браузері вічний
  const photoMem = {}, photoWait = {};
  function getPhoto(id) {
    if (photoMem[id]) return Promise.resolve(photoMem[id]);
    try { const c = localStorage.getItem('r66p_' + id); if (c) return Promise.resolve(photoMem[id] = c); } catch (e) {}
    return photoWait[id] || (photoWait[id] = fs.getDoc(fs.doc(db, 'photos', id)).then(s => {
      const d = s.exists() ? s.data().data : '';
      if (d) { photoMem[id] = d; try { localStorage.setItem('r66p_' + id, d); } catch (e) {} }
      return d;
    }).catch(() => ''));
  }
  function hydrate(rootEl) {
    const list = [];
    if (rootEl.matches && rootEl.matches('[data-photo]')) list.push(rootEl);
    if (rootEl.querySelectorAll) list.push(...rootEl.querySelectorAll('[data-photo]'));
    list.forEach(el => {
      const id = el.dataset.photo; if (!id || el.dataset.photoDone === id) return;
      el.dataset.photoDone = id;
      getPhoto(id).then(d => { if (!d || el.dataset.photo !== id) return; if (el.tagName === 'IMG') el.src = d; else el.style.backgroundImage = 'url("' + d + '")'; });
    });
  }
  new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => n.nodeType === 1 && hydrate(n)))).observe(document.documentElement, { childList: true, subtree: true });
  if (document.body) hydrate(document.body); else addEventListener('DOMContentLoaded', () => hydrate(document.body));

  window.R66FB = {
    async getSite(name) {
      const s = await fs.getDoc(fs.doc(db, 'site', name));
      return s.exists() ? s.data() : null;
    },
    // живе оновлення: зміни з адмінки одразу приходять усім відкритим сторінкам
    watchSite(name, cb) { return fs.onSnapshot(fs.doc(db, 'site', name), s => { if (s.exists() && !s.metadata.hasPendingWrites) cb(s.data()); }, () => {}); },
    saveSite(name, data) { return fs.setDoc(fs.doc(db, 'site', name), clean(data)); },
    async reviews(all) {
      const col = fs.collection(db, 'reviews');
      const q = all
        ? fs.query(col, fs.orderBy('createdAt', 'desc'), fs.limit(500))
        : fs.query(col, fs.where('hidden', '==', false), fs.orderBy('createdAt', 'desc'), fs.limit(80));
      return (await fs.getDocs(q)).docs.map(toReview);
    },
    addReview(r) {
      return fs.addDoc(fs.collection(db, 'reviews'), {
        name: String(r.name).trim().slice(0, 40),
        rating: Math.max(1, Math.min(5, Math.round(+r.rating || 0))),
        text: String(r.text).trim().slice(0, 600),
        hidden: false,
        createdAt: fs.serverTimestamp()
      });
    },
    setReview(id, patch) { return fs.updateDoc(fs.doc(db, 'reviews', id), clean(patch)); },
    deleteReview(id) { return fs.deleteDoc(fs.doc(db, 'reviews', id)); },
    async savePhoto(data) {
      const ref = fs.doc(fs.collection(db, 'photos'));
      await fs.setDoc(ref, { data, createdAt: fs.serverTimestamp() });
      photoMem[ref.id] = data; try { localStorage.setItem('r66p_' + ref.id, data); } catch (e) {}
      return ref.id;
    },
    getPhoto,
    // музика: зберегти файл шматками / зібрати назад у Blob
    async saveAudio(file, onProgress) {
      const buf = new Uint8Array(await file.arrayBuffer()), CH = 900000, n = Math.ceil(buf.length / CH);
      const ref = fs.doc(fs.collection(db, 'audio'));
      for (let i = 0; i < n; i++) {
        await fs.setDoc(fs.doc(db, 'audio', ref.id, 'parts', String(i)), { d: fs.Bytes.fromUint8Array(buf.subarray(i * CH, (i + 1) * CH)) });
        onProgress && onProgress((i + 1) / n);
      }
      await fs.setDoc(ref, { parts: n, type: file.type || 'audio/mpeg', size: buf.length, name: String(file.name || '').slice(0, 120), createdAt: fs.serverTimestamp() });
      return ref.id;
    },
    async loadAudio(id, onProgress) {
      const meta = await fs.getDoc(fs.doc(db, 'audio', id));
      if (!meta.exists()) throw new Error('Музику не знайдено');
      const m = meta.data(), parts = [];
      for (let i = 0; i < m.parts; i++) {
        const p = await fs.getDoc(fs.doc(db, 'audio', id, 'parts', String(i)));
        parts.push(p.data().d.toUint8Array()); onProgress && onProgress((i + 1) / m.parts);
      }
      return URL.createObjectURL(new Blob(parts, { type: m.type || 'audio/mpeg' }));
    },
    hydrate,
    login(email, pass) { return au.signInWithEmailAndPassword(auth, email, pass); },
    logout() { return au.signOut(auth); },
    resetPassword(email) { return au.sendPasswordResetEmail(auth, email); },
    onAuth(cb) { return au.onAuthStateChanged(auth, cb); },
    user() { return auth.currentUser; },
    async isAdmin() {
      const u = auth.currentUser; if (!u) return false;
      try { return (await fs.getDoc(fs.doc(db, 'admins', u.uid))).exists(); } catch (e) { return false; }
    },
    errorText(e) {
      const c = (e && e.code) || '';
      if (/invalid-credential|wrong-password|user-not-found|invalid-email/.test(c)) return 'Невірна пошта або пароль';
      if (/too-many-requests/.test(c)) return 'Забагато спроб. Спробуйте за кілька хвилин';
      if (/permission-denied/.test(c)) return 'Немає доступу (перевірте вхід або вміст)';
      if (/network|unavailable/.test(c)) return 'Немає звʼязку з сервером. Перевірте інтернет';
      return (e && e.message) || 'Помилка';
    }
  };
} catch (e) {
  console.warn('Firebase недоступний', e);
  window.R66FB = null;
}
window.dispatchEvent(new Event('r66:fb-ready'));
