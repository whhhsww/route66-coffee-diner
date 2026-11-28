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
  const clean = v => JSON.parse(JSON.stringify(v)); // прибрати undefined перед записом
  const toReview = d => {
    const x = d.data();
    const t = x.createdAt && x.createdAt.toDate ? x.createdAt.toDate() : new Date();
    return { id: d.id, name: x.name, rating: x.rating, text: x.text, hidden: !!x.hidden, reply: x.reply || '', date: t.toISOString() };
  };

  window.R66FB = {
    async getSite(name) {
      const s = await fs.getDoc(fs.doc(db, 'site', name));
      return s.exists() ? s.data() : null;
    },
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
