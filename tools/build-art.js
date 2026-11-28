// Генератор ретро-графіки Route 66: логотип-щит, жерстяна табличка, круглі значки, стакани.
//   node tools/build-art.js
// Щит — форма з макета клієнта (ROUTE 66.pdf), кольори — ретро-Америка.
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'public', 'assets', 'retro');
fs.mkdirSync(OUT, { recursive: true });

/* ---------- палітра ---------- */
const RED = '#b5212b', RED_D = '#8a1820', NAVY = '#1f2c5c', CREAM = '#f3e6c6', INK = '#1b1512', MUSTARD = '#e8a32e', AMBER = '#d4741f', WHITE = '#fffaf0';

/* ---------- шрифти (вбудовані підмножини, щоб SVG однаково виглядав скрізь) ---------- */
const b64 = f => fs.readFileSync(path.join(__dirname, 'fonts', f)).toString('base64');
const FONTS = `<style>@font-face{font-family:R66Script;src:url(data:font/woff2;base64,${b64('lobster-sub.woff2')}) format('woff2')}@font-face{font-family:R66Head;font-weight:700;src:url(data:font/woff2;base64,${b64('oswald-sub.woff2')}) format('woff2')}.s{font-family:R66Script,Lobster,cursive}.h{font-family:R66Head,Oswald,'Arial Narrow',Arial,sans-serif;font-weight:700}</style>`;

/* ---------- геометрія ---------- */
// Щит 200×205 (як у макеті клієнта: увігнутий верх, «плечі», гострий низ)
const SHIELD = 'M0,38 L36,2 Q68,30 100,4 Q132,30 164,2 L200,38 C186,48 176,58 178,74 C180,96 200,110 200,140 C200,178 150,180 122,188 C110,191 104,196 100,203 C96,196 90,191 78,188 C50,180 0,178 0,140 C0,110 20,96 22,74 C24,58 14,48 0,38 Z';
function star(cx, cy, r, fill, rot = -90, sx = 1) {
  const p = [];
  for (let i = 0; i < 10; i++) {
    const a = (rot + i * 36) * Math.PI / 180, rr = i % 2 ? r * 0.42 : r;
    p.push(`${(cx + Math.cos(a) * rr * sx).toFixed(2)},${(cy + Math.sin(a) * rr).toFixed(2)}`);
  }
  return `<polygon points="${p.join(' ')}" fill="${fill}"/>`;
}
let uid = 0;
// Щит у ретро-кольорах. Повертає <g>, вписаний у 200×205, з трансформацією.
function shieldGroup(tx, ty, s, opts = {}) {
  const id = 'sh' + (++uid);
  const ring = opts.ring !== false;
  return `<g transform="translate(${tx},${ty}) scale(${s})">
  <clipPath id="${id}"><path d="${SHIELD}"/></clipPath>
  ${opts.shadow ? `<path d="${SHIELD}" transform="translate(5,7)" fill="rgba(0,0,0,.28)"/>` : ''}
  <path d="${SHIELD}" fill="${CREAM}"/>
  <g clip-path="url(#${id})">
    <rect x="-5" y="-5" width="210" height="61" fill="${NAVY}"/>
    <rect x="-5" y="56" width="210" height="6" fill="${RED}"/>
  </g>
  ${ring ? `<path d="${SHIELD}" transform="translate(11,11.3) scale(.89)" fill="none" stroke="${RED}" stroke-width="3.2"/>` : ''}
  <path d="${SHIELD}" fill="none" stroke="${INK}" stroke-width="10" stroke-linejoin="round"/>
  ${star(31, 40, 5.5, WHITE)}${star(44, 40, 5.5, WHITE)}${star(156, 40, 5.5, WHITE)}${star(169, 40, 5.5, WHITE)}
  <text class="s" x="100" y="46" font-size="21" text-anchor="middle" fill="${CREAM}">Coffee Diner</text>
  <text class="h" x="100" y="104" font-size="35" text-anchor="middle" letter-spacing="3" fill="${INK}">ROUTE</text>
  <text class="h" x="100" y="176" font-size="80" text-anchor="middle" fill="${RED}" stroke="${INK}" stroke-width="3.5" paint-order="stroke" letter-spacing="2">66</text>
</g>`;
}
const svg = (w, h, body, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"${extra}><defs>${FONTS}</defs>${body}</svg>\n`;

// фільтри «потертості» для жерстяних речей
const GRUNGE = (id, seed = 3) => `
<filter id="${id}spk" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="1.4" numOctaves="2" seed="${seed}"/><feColorMatrix type="matrix" values="0 0 0 0 .95  0 0 0 0 .91  0 0 0 0 .82  -24 0 0 0 8.1"/></filter>
<filter id="${id}wear" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".022 .05" numOctaves="4" seed="${seed + 4}"/><feColorMatrix type="matrix" values="0 0 0 0 .94  0 0 0 0 .89  0 0 0 0 .78  -16 0 0 0 5.55"/></filter>
<filter id="${id}dirt" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".012" numOctaves="3" seed="${seed + 9}"/><feColorMatrix type="matrix" values="0 0 0 0 .32  0 0 0 0 .18  0 0 0 0 .08  0 0 0 -1.6 1.05"/></filter>`;

/* =====================================================================
   1. ЛОГОТИП (шапка сайту, футер, QR, favicon)
   ===================================================================== */
fs.writeFileSync(path.join(ROOT, 'public', 'assets', 'logo.svg'), svg(216, 221, shieldGroup(8, 8, 1)).replace(' width="216" height="221"', ''));

/* =====================================================================
   2. ЖЕРСТЯНА ТАБЛИЧКА (як на референсі: прапор, сонячні промені, щит)
   ===================================================================== */
{
  const W = 420, H = 600;
  let b = `<defs>${GRUNGE('p', 5)}
    <clipPath id="plate"><rect x="10" y="10" width="400" height="580" rx="18"/></clipPath>
    <clipPath id="burst"><circle cx="210" cy="318" r="196"/></clipPath>
    <radialGradient id="vig" cx="50%" cy="48%" r="70%"><stop offset="55%" stop-color="#3a1d0a" stop-opacity="0"/><stop offset="100%" stop-color="#3a1d0a" stop-opacity=".55"/></radialGradient>
    <radialGradient id="rivet" cx="35%" cy="35%" r="70%"><stop offset="0" stop-color="#fff"/><stop offset=".45" stop-color="#b9b2a6"/><stop offset="1" stop-color="#4a4038"/></radialGradient>
  </defs>
  <rect x="10" y="10" width="400" height="580" rx="18" fill="${CREAM}"/>
  <g clip-path="url(#plate)">`;
  // смуги
  for (let i = 0; i < 13; i++) b += `<rect x="0" y="${(10 + i * 44.7).toFixed(1)}" width="420" height="44.7" fill="${i % 2 ? CREAM : RED}"/>`;
  // синє поле з зірками
  b += `<rect x="0" y="0" width="420" height="232" fill="${NAVY}"/>`;
  for (let r = 0; r < 5; r++) for (let c = 0; c < 8; c++) {
    const x = 36 + c * 50 + (r % 2 ? 25 : 0), y = 38 + r * 42;
    if (x < 400) b += star(x, y, 13, WHITE);
  }
  // сонячні промені
  b += `<g clip-path="url(#burst)">`;
  const N = 28;
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2;
    const p = (a, r) => `${(210 + Math.cos(a) * r).toFixed(1)},${(318 + Math.sin(a) * r).toFixed(1)}`;
    b += `<polygon points="210,318 ${p(a0, 260)} ${p(a1, 260)}" fill="${i % 2 ? MUSTARD : AMBER}"/>`;
  }
  b += `<circle cx="210" cy="318" r="196" fill="none" stroke="${INK}" stroke-width="5"/></g>`;
  // чорні зірки довкола
  [[-150, 172], [-128, 182], [-52, 182], [-30, 172], [195, 178], [-15, 186]].forEach(([deg, r]) => {
    const a = deg * Math.PI / 180; b += star(210 + Math.cos(a) * r, 318 + Math.sin(a) * r, 14, INK);
  });
  // щит
  b += shieldGroup(62, 168, 1.48, { shadow: true });
  // стрічка
  b += `<g transform="translate(0,518)">
    <polygon points="30,0 70,0 70,44 30,44 44,22" fill="${RED_D}"/><polygon points="390,0 350,0 350,44 390,44 376,22" fill="${RED_D}"/>
    <rect x="58" y="-8" width="304" height="46" fill="${RED}" stroke="${INK}" stroke-width="3"/>
    <text class="h" x="210" y="24" font-size="23" text-anchor="middle" letter-spacing="2" fill="${CREAM}">КАВА · ДЕСЕРТИ · ХОТ-ДОГИ</text></g>`;
  // потертості
  b += `<rect width="420" height="600" fill="url(#vig)"/>
    <rect width="420" height="600" filter="url(#pdirt)" opacity=".55"/>
    <rect width="420" height="600" filter="url(#pwear)" opacity=".6"/>
    <rect width="420" height="600" filter="url(#pspk)" opacity=".55"/>
  </g>
  <rect x="10" y="10" width="400" height="580" rx="18" fill="none" stroke="#2a1a10" stroke-width="5"/>
  <rect x="18" y="18" width="384" height="564" rx="13" fill="none" stroke="#000" stroke-opacity=".25" stroke-width="2"/>`;
  [[34, 34], [386, 34], [34, 566], [386, 566]].forEach(([x, y]) => { b += `<circle cx="${x}" cy="${y}" r="7" fill="url(#rivet)" stroke="#2a1a10" stroke-width="1"/>`; });
  fs.writeFileSync(path.join(OUT, 'sign.svg'), svg(W, H, b));
}

/* =====================================================================
   3. КРУГЛІ РЕТРО-ЗНАЧКИ (замість емодзі в «Про нас»)
   ===================================================================== */
const ICONS = {
  coffee: `<path d="M-30,-6 h50 v10 c0,22 -12,34 -25,34 c-13,0 -25,-12 -25,-34 z" fill="${CREAM}"/>
    <path d="M20,0 c16,0 16,24 -2,24" fill="none" stroke="${CREAM}" stroke-width="6"/>
    <path d="M-38,40 h66" stroke="${CREAM}" stroke-width="6" stroke-linecap="round"/>
    <path d="M-16,-16 c-6,-8 6,-12 0,-22 M0,-16 c-6,-8 6,-12 0,-22" fill="none" stroke="${CREAM}" stroke-width="4" stroke-linecap="round"/>`,
  hotdog: `<g transform="rotate(-14)"><rect x="-44" y="-4" width="88" height="26" rx="13" fill="${MUSTARD}"/>
    <rect x="-50" y="-14" width="100" height="16" rx="8" fill="${CREAM}"/>
    <path d="M-38,-6 l8,-6 l8,6 l8,-6 l8,6 l8,-6 l8,6 l8,-6 l8,6 l8,-6" fill="none" stroke="${MUSTARD}" stroke-width="3.5" stroke-linejoin="round"/>
    <rect x="-44" y="10" width="88" height="20" rx="10" fill="${CREAM}"/></g>`,
  waffle: `<rect x="-34" y="-30" width="68" height="60" rx="12" fill="${CREAM}"/>
    <g fill="${RED}">${[-22, -6, 10].map(x => [-18, -2, 14].map(y => `<rect x="${x}" y="${y}" width="12" height="12" rx="2"/>`).join('')).join('')}</g>
    <circle cx="22" cy="-30" r="9" fill="${WHITE}"/><circle cx="12" cy="-34" r="7" fill="${WHITE}"/>`,
  road: `<path d="M-14,-38 h28 l26,76 h-80 z" fill="${INK}"/><path d="M0,-34 v10 M0,-14 v14 M0,10 v20" stroke="${MUSTARD}" stroke-width="5"/>
    <path d="M-14,-38 l-26,76 M14,-38 l26,76" stroke="${CREAM}" stroke-width="4"/>`
};
function roundBadge(name, icon, label) {
  const ringId = 'ring' + name;
  const b = `<defs><path id="${ringId}" d="M100,100 m-74,0 a74,74 0 1,1 148,0 a74,74 0 1,1 -148,0"/></defs>
  <circle cx="100" cy="100" r="96" fill="${INK}"/>
  <circle cx="100" cy="100" r="90" fill="${RED}"/>
  <circle cx="100" cy="100" r="62" fill="${NAVY}" stroke="${CREAM}" stroke-width="4"/>
  <text class="h" font-size="15" letter-spacing="2.6" fill="${CREAM}"><textPath href="#${ringId}" startOffset="25%" text-anchor="middle">${label}</textPath></text>
  ${star(100, 176, 7, CREAM)}${star(28, 104, 6, CREAM)}${star(172, 104, 6, CREAM)}
  <g transform="translate(100,100) scale(.78)">${icon}</g>
  <circle cx="100" cy="100" r="96" fill="none" stroke="${INK}" stroke-width="3"/>`;
  fs.writeFileSync(path.join(OUT, 'badge-' + name + '.svg'), svg(200, 200, b));
}
roundBadge('coffee', ICONS.coffee, '★ СВІЖА КАВА ★');
roundBadge('food', ICONS.hotdog, '★ ХОТ-ДОГИ ★');
roundBadge('dessert', ICONS.waffle, '★ ДЕСЕРТИ ★');
roundBadge('road', ICONS.road, '★ ROUTE 66 ★');

/* =====================================================================
   4. СТАКАНИ (3D-мокапи): Stars & Stripes, Old Glory, Sunburst
   ===================================================================== */
// стакан: верх y=52 (x 40..260), низ y=360 (x 74..226). Циліндрична проєкція через sin.
const CUP = { top: 52, bot: 360, xt0: 40, xt1: 260, xb0: 74, xb1: 226 };
const halfAt = y => { const t = (y - CUP.top) / (CUP.bot - CUP.top); return (110 + (76 - 110) * t); };
const sag = y => 6 + ((y - CUP.top) / (CUP.bot - CUP.top)) * 6; // «посмішка» горизонтальних ліній
const xAt = (th, y) => 150 + Math.sin(th) * halfAt(y);
const yAt = (th, y) => y + Math.cos(th) * sag(y);
const BODY = `M${CUP.xt0},${CUP.top} Q150,${CUP.top + 12} ${CUP.xt1},${CUP.top} L${CUP.xb1},${CUP.bot} Q150,${CUP.bot + 14} ${CUP.xb0},${CUP.bot} Z`;
function hband(y0, y1, fill) { // горизонтальна смуга по поверхні стакана
  const pts = [];
  for (let i = 0; i <= 24; i++) { const th = -Math.PI / 2 + (i / 24) * Math.PI; pts.push(`${xAt(th, y0).toFixed(1)},${yAt(th, y0).toFixed(1)}`); }
  for (let i = 24; i >= 0; i--) { const th = -Math.PI / 2 + (i / 24) * Math.PI; pts.push(`${xAt(th, y1).toFixed(1)},${yAt(th, y1).toFixed(1)}`); }
  return `<polygon points="${pts.join(' ')}" fill="${fill}"/>`;
}
function vstripe(th0, th1, fill) {
  const p = [[th0, CUP.top - 8], [th1, CUP.top - 8], [th1, CUP.bot + 10], [th0, CUP.bot + 10]];
  return `<polygon points="${p.map(([t, y]) => `${xAt(t, Math.min(Math.max(y, CUP.top), CUP.bot)).toFixed(1)},${y}`).join(' ')}" fill="${fill}"/>`;
}
function cupStars(y, count, r, fill, offset = 0) { // зірки, «загорнуті» на стакан
  let s = '';
  for (let i = 0; i < count; i++) {
    const th = -Math.PI / 2 + ((i + 0.5 + offset) / count) * Math.PI;
    if (Math.abs(th) > 1.45) continue;
    s += star(xAt(th, y), yAt(th, y), r, fill, -90, Math.cos(th));
  }
  return s;
}
function curvePath(id, y) { // лінія для тексту вздовж стакана
  const p = [];
  for (let i = 0; i <= 20; i++) { const th = -1.15 + (i / 20) * 2.3; p.push(`${xAt(th, y).toFixed(1)},${yAt(th, y).toFixed(1)}`); }
  return `<path id="${id}" d="M${p.join(' L')}" fill="none"/>`;
}
function cupMockup(name, design) {
  const id = 'cup' + name;
  const b = `<defs>
    <clipPath id="${id}"><path d="${BODY}"/></clipPath>
    <linearGradient id="${id}sh" x1="0" x2="1"><stop offset="0" stop-color="#000" stop-opacity=".38"/><stop offset=".18" stop-color="#000" stop-opacity=".06"/><stop offset=".34" stop-color="#fff" stop-opacity=".32"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset=".8" stop-color="#000" stop-opacity=".1"/><stop offset="1" stop-color="#000" stop-opacity=".45"/></linearGradient>
    <linearGradient id="${id}top" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".25"/><stop offset=".06" stop-color="#000" stop-opacity="0"/></linearGradient>
    <filter id="${id}blur"><feGaussianBlur stdDeviation="6"/></filter>
    ${curvePath(id + 't1', 86)}${curvePath(id + 't2', 337)}
  </defs>
  <ellipse cx="150" cy="370" rx="92" ry="11" fill="#000" opacity=".22" filter="url(#${id}blur)"/>
  <g clip-path="url(#${id})">${design(id)}
    <rect x="0" y="0" width="300" height="400" fill="url(#${id}sh)"/>
    <rect x="0" y="${CUP.top}" width="300" height="320" fill="url(#${id}top)"/>
  </g>
  <ellipse cx="150" cy="${CUP.top}" rx="112" ry="13" fill="#f7f6f2" stroke="#d8d5cd" stroke-width="2"/>
  <ellipse cx="150" cy="${CUP.top + 1}" rx="103" ry="9" fill="#e4e1d9"/>
  <ellipse cx="150" cy="${CUP.top + 3}" rx="98" ry="6.5" fill="#d6d2c8"/>`;
  fs.writeFileSync(path.join(OUT, 'cup-' + name + '.svg'), svg(300, 400, b));
}
const SH = (y, w) => shieldGroup(150 - w / 2, y, w / 200);

// A. Stars & Stripes — вертикальні смуги як у макеті клієнта + синя смуга з зірками
cupMockup('stars', id => {
  let d = `<rect width="300" height="400" fill="${CREAM}"/>`;
  const n = 18; for (let i = 0; i < n; i += 2) d += vstripe(-Math.PI / 2 + (i / n) * Math.PI, -Math.PI / 2 + ((i + 1) / n) * Math.PI, RED);
  d += hband(40, 112, NAVY) + hband(112, 118, CREAM) + hband(118, 123, RED);
  d += cupStars(70, 9, 9, WHITE) + cupStars(96, 9, 7, WHITE, 0.5);
  d += hband(334, 372, NAVY) + cupStars(350, 11, 6, WHITE, 0.25);
  d += SH(150, 120);
  return d;
});
// B. Old Glory — прапор, загорнутий навколо стакана
cupMockup('flag', id => {
  let d = `<rect width="300" height="400" fill="${CREAM}"/>`;
  for (let i = 0; i < 12; i++) { const y = 150 + i * 20; d += hband(y, y + 10, RED); }
  d += hband(40, 150, NAVY);
  d += cupStars(68, 8, 8, WHITE) + cupStars(92, 8, 8, WHITE, 0.5) + cupStars(116, 8, 8, WHITE) + cupStars(140, 8, 7, WHITE, 0.5);
  d += SH(128, 128);
  return d;
});
// C. Sunburst — ретро-промені, як на табличці
cupMockup('sunburst', id => {
  let d = `<rect width="300" height="400" fill="${CREAM}"/>`;
  const cx = 150, cy = 222, N = 30;
  for (let i = 0; i < N; i += 2) {
    const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2;
    d += `<polygon points="${cx},${cy} ${cx + Math.cos(a0) * 320},${cy + Math.sin(a0) * 320} ${cx + Math.cos(a1) * 320},${cy + Math.sin(a1) * 320}" fill="${MUSTARD}" opacity=".85"/>`;
  }
  d += hband(40, 110, NAVY) + hband(110, 116, RED);
  d += `<text class="h" font-size="19" letter-spacing="3" fill="${CREAM}"><textPath href="#${id}t1" startOffset="50%" text-anchor="middle">★ COFFEE DINER ★</textPath></text>`;
  d += hband(320, 380, RED) + hband(314, 320, NAVY);
  d += `<text class="h" font-size="15" letter-spacing="2.5" fill="${CREAM}"><textPath href="#${id}t2" startOffset="50%" text-anchor="middle">ROUTE 66 · USA</textPath></text>`;
  d += SH(160, 124);
  return d;
});
console.log('Готово:', fs.readdirSync(OUT).join(', '));
