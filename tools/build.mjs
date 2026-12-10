// Renders every picture in assets/ with headless Chrome and writes README.md from tools/profile.json.
//   node tools/build.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TOOLS = path.join(ROOT, 'tools');
const P = JSON.parse(fs.readFileSync(path.join(TOOLS, 'profile.json'), 'utf8'));
const U = P.username;
const ASSETS = path.join(ROOT, 'assets');
const WORK = path.join(TOOLS, '_render');
const CHROME = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find(p => fs.existsSync(p));
if (!CHROME) throw new Error('needs Chrome or Edge');
for (const d of [ASSETS, WORK]) { fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true }); }

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const repoUrl = it => `https://github.com/${U}/${it.repo}`;
const total = P.sections.reduce((a, s) => a + s.items.length, 0);

function rng(seed) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- shared look ---------- */
const CSS = `
*{box-sizing:border-box}
html,body{margin:0;background:transparent}
body{font-family:'Inter','Segoe UI Variable Display','Segoe UI Variable Text','Segoe UI',system-ui,sans-serif;-webkit-font-smoothing:antialiased}
#s{display:inline-block}
.ic{display:inline-grid;place-items:center;border-radius:28%;flex:none}
.ic svg{width:62%;height:62%}
/* headline */
.head{width:900px;padding:4px 2px 10px}
.head h1{margin:0;font-size:46px;line-height:1.08;font-weight:600;letter-spacing:-.034em;color:#86868b;text-wrap:balance}
.head h1 b{color:#1d1d1f;font-weight:inherit}
.dark .head h1{color:#8d96a0}.dark .head h1 b{color:#f0f6fc}
/* section header */
.sh{width:900px;padding:8px 2px}
.sh h2{margin:0;display:flex;align-items:center;gap:10px;font-size:25px;font-weight:600;letter-spacing:-.02em;color:#1d1d1f}
.sh h2 .n{color:#a1a1a6;font-weight:500;margin-left:2px}
.sh p{margin:6px 0 0;font-size:16px;color:#6e6e73}
.dark .sh h2{color:#f0f6fc}.dark .sh h2 .n{color:#656c76}.dark .sh p{color:#9198a1}
/* hero widget */
.hero{width:900px;padding:34px 38px 30px;border-radius:30px;background:#1c1c1e;color:#f5f5f7}
.hero .t{display:flex;align-items:baseline;gap:12px}
.hero .t b{font-size:40px;font-weight:600;letter-spacing:-.03em}
.hero .t span{font-size:21px;color:#8e8e93}
.hero .ok{margin-top:12px;display:flex;align-items:center;gap:9px;font-size:17px;color:#d1d1d6}
.hero .ok i{width:18px;height:18px;border-radius:50%;background:#30d158;display:grid;place-items:center}
.bar{margin-top:24px;display:flex;gap:4px;height:118px;padding:4px;border-radius:12px;border:1px solid #3a3a3c}
.seg{position:relative;border-radius:8px;border:1.5px solid var(--c);box-shadow:0 0 14px -2px var(--c),inset 0 0 22px -8px var(--c);
  background:radial-gradient(circle,rgba(255,255,255,.07) 1.1px,transparent 1.3px) 0 0/11px 11px;overflow:hidden}
.seg i{position:absolute;width:4px;height:4px;border-radius:50%;background:var(--c);box-shadow:0 0 6px var(--c)}
.lg{margin-top:26px;display:grid;grid-template-columns:repeat(3,1fr);column-gap:44px;row-gap:16px}
.lg div{display:flex;align-items:center;gap:12px;font-size:19px;color:#e5e5ea}
.lg div em{margin-left:auto;font-style:normal;color:#8e8e93}
/* card */
.wg{width:600px;height:322px;padding:22px 24px;border-radius:26px;background:#1c1c1e;color:#f5f5f7;
  display:grid;grid-template-columns:1fr 1.25fr;grid-template-rows:auto minmax(0,1fr);gap:0 24px}
.wh{grid-column:1/-1;display:flex;align-items:center;gap:11px;height:32px;margin-bottom:14px}
.wh h3{margin:0;font-size:26px;font-weight:600;letter-spacing:-.02em}
.wl{display:flex;flex-direction:column;min-height:0}
.ws{margin:0;font-size:20px;line-height:27px;color:#9a9aa0;display:-webkit-box;-webkit-line-clamp:5;-webkit-box-orient:vertical;overflow:hidden}
.lang{margin-top:auto;display:flex;align-items:center;gap:9px;font-size:18px;color:#9a9aa0}
.lang i{width:11px;height:11px;border-radius:50%}
.pv{margin:0;border-radius:14px;overflow:hidden;position:relative;background:#0e0e10}
.pv img{width:100%;height:100%;object-fit:cover;object-position:left top;display:block}
`;

const ICONS = {
  block: '<svg viewBox="0 0 24 24" fill="none" stroke="#1c1c1e" stroke-width="2.4" stroke-linejoin="round"><path d="M12 3 4 7.5v9L12 21l8-4.5v-9z"/><path d="M4 7.5 12 12l8-4.5M12 12v9"/></svg>',
  window: '<svg viewBox="0 0 24 24" fill="none" stroke="#1c1c1e" stroke-width="2.4" stroke-linejoin="round"><rect x="3.5" y="4.5" width="17" height="15" rx="3"/><path d="M3.5 9h17"/><circle cx="7" cy="6.8" r=".6" fill="#1c1c1e"/></svg>',
};
const icon = (s, size) => `<span class="ic" style="width:${size}px;height:${size}px;background:${s.color}">${ICONS[s.icon]}</span>`;

/* original preview art for projects without a screenshot */
const ART = {
  weapon: c => `<div style="position:absolute;inset:0;background:radial-gradient(120% 90% at 30% 20%,#2a1a3a,#0e0b14)"></div>
    <svg viewBox="0 0 100 100" style="position:absolute;left:8%;top:14%;width:44%;filter:drop-shadow(0 0 10px ${c}88)">
      <path d="M78 10 90 10 90 22 46 66 34 54z" fill="#dfe8f0"/><path d="M78 10 90 10 90 22 84 28 72 16z" fill="#fff"/>
      <path d="M30 58 42 70 36 76 24 64z" fill="${c}"/><path d="M33 67 20 80 16 84 22 90 26 86 39 73z" fill="#7a4a2a"/>
      <circle cx="17" cy="87" r="5" fill="${c}"/></svg>
    <div style="position:absolute;right:5%;top:16%;width:58%;padding:9px 11px;white-space:nowrap;border-radius:6px;background:#120a1ecc;border:2px solid #3b1f6b;font:600 12px/1.55 Consolas,monospace;color:#c9c9d6">
      <div style="color:${c};font-size:15px">Custom Weapon</div><div>◆ Ability on hit</div><div>◆ Right-click power</div><div style="color:#7b7b8f">Cooldown 8s</div></div>`,
  zone: c => {
    const r = rng('zone');
    let dots = '';
    for (let i = 0; i < 9; i++) dots += `<i style="position:absolute;left:${30 + r() * 48}%;top:${24 + r() * 52}%;width:7px;height:7px;border-radius:50%;background:${['#ff5f57', '#4aa8ff', '#30d158'][i % 3]};box-shadow:0 0 8px currentColor"></i>`;
    return `<div style="position:absolute;inset:0;background:radial-gradient(circle at 55% 52%,transparent 134px,${c}24 136px),linear-gradient(#ffffff0d 1px,transparent 1px) 0 0/16px 16px,linear-gradient(90deg,#ffffff0d 1px,transparent 1px) 0 0/16px 16px,#0f1310"></div>
      <div style="position:absolute;left:55%;top:52%;width:92%;aspect-ratio:1;transform:translate(-50%,-50%);border-radius:50%;border:2px solid ${c};box-shadow:0 0 18px ${c},inset 0 0 18px ${c}55"></div>
      <div style="position:absolute;left:60%;top:56%;width:46%;aspect-ratio:1;transform:translate(-50%,-50%);border-radius:50%;border:2px dashed #ffffffaa"></div>${dots}
      <div style="position:absolute;left:10px;top:10px;padding:3px 9px;border-radius:6px;background:#000a;font:600 13px Consolas,monospace;color:${c}">ZONE 3 · 01:42</div>`;
  },
  glass: c => `<div style="position:absolute;inset:0;background:#0b1020"></div>
    <div style="position:absolute;left:-10%;top:-20%;width:70%;height:90%;border-radius:50%;background:#7a5cff;filter:blur(30px);opacity:.8"></div>
    <div style="position:absolute;right:-15%;bottom:-25%;width:75%;height:90%;border-radius:50%;background:${c};filter:blur(34px);opacity:.75"></div>
    <div style="position:absolute;left:30%;top:30%;width:40%;height:40%;border-radius:50%;background:#ff5fa8;filter:blur(30px);opacity:.55"></div>
    <div style="position:absolute;left:50%;bottom:16%;transform:translateX(-50%);display:flex;align-items:center;gap:12px;padding:10px 16px;border-radius:999px;
      background:rgba(255,255,255,.16);border:1px solid rgba(255,255,255,.35);box-shadow:inset 0 1px 0 rgba(255,255,255,.5),0 8px 24px #0006;backdrop-filter:blur(14px);font:600 15px 'Segoe UI',sans-serif;color:#fff;white-space:nowrap">
      <i style="width:13px;height:13px;border-radius:50%;background:#ff453a;box-shadow:0 0 10px #ff453a"></i>00:42
      <span style="width:1px;height:16px;background:#fff6"></span><span style="opacity:.85">1440p · 60</span>
      <span style="width:22px;height:22px;border-radius:6px;background:#fff3;display:grid;place-items:center">■</span></div>`,
};

function page(body, dark = false) {
  return `<!DOCTYPE html><html class="${dark ? 'dark' : ''}"><head><meta charset="utf-8"><style>${CSS}</style></head><body><div id="s">${body}</div></body></html>`;
}
/* render HTML at a fixed size, at 2x, with a clear background */
function shot(name, html, w, h) {
  const f = path.join(WORK, `${name}.html`);
  fs.writeFileSync(f, html, 'utf8');
  execFileSync(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=2',
    `--window-size=${w},${h}`, '--default-background-color=00000000', '--virtual-time-budget=2000',
    `--user-data-dir=${path.join(WORK, 'profile')}`, `--screenshot=${path.join(ASSETS, `${name}.png`)}`, pathToFileURL(f).href], { stdio: 'ignore' });
  if (!fs.existsSync(path.join(ASSETS, `${name}.png`))) throw new Error(`render failed: ${name}`);
  process.stdout.write(`${name} `);
}

/* headline */
const headLines = Math.ceil((P.lead.length + P.rest.length + 1) / 40);
for (const mode of ['light', 'dark']) {
  shot(`head-${mode}`, page(`<div class="head"><h1><b>${esc(P.lead)}</b> ${esc(P.rest)}</h1></div>`, mode === 'dark'), 904, headLines * 50 + 18);
}

/* hero widget */
{
  const segs = P.sections.map(s => {
    const r = rng(`hero-${s.id}`);
    let dots = '';
    for (let x = 6; x < 100; x += 4.2) for (let y = 8; y < 95; y += 9.5) if (r() > 0.68) dots += `<i style="left:calc(${x}% - 2px);top:calc(${y}% - 2px);opacity:${(0.45 + r() * 0.55).toFixed(2)}"></i>`;
    return `<div class="seg" style="--c:${s.color};flex:${s.items.length}">${dots}</div>`;
  }).join('');
  const lg = P.sections.map(s => `<div>${icon(s, 22)}${esc(s.title)}<em>${s.items.length}</em></div>`).join('');
  shot('hero', page(`<div class="hero"><div class="t"><b>${total} projects</b><span>across ${P.sections.length} kinds of thing</span></div>`
    + `<div class="ok"><i><svg width="11" height="11" viewBox="0 0 12 12"><path d="M2.5 6.2 5 8.5l4.5-5" stroke="#1c1c1e" stroke-width="2" fill="none"/></svg></i>Minecraft plugins, PvP tools and GPU toys.</div>`
    + `<div class="bar">${segs}</div><div class="lg" style="grid-template-columns:repeat(${Math.min(3, P.sections.length)},1fr)">${lg}</div></div>`), 900, 346);
}

/* section headers */
for (const s of P.sections) for (const mode of ['light', 'dark']) {
  shot(`s-${s.id}-${mode}`, page(`<div class="sh"><h2>${icon(s, 24)}${esc(s.title)}<span class="n">${s.items.length}</span></h2><p>${esc(s.line)}</p></div>`, mode === 'dark'), 904, 84);
}

/* cards */
for (const s of P.sections) for (const it of s.items) {
  const pv = it.preview.startsWith('art:')
    ? ART[it.preview.slice(4)](s.color)
    : `<img src="${pathToFileURL(path.join(TOOLS, it.preview)).href}" alt="">`;
  const lc = P.langColors[it.lang] || '#8b949e';
  shot(it.id, page(`<article class="wg"><header class="wh">${icon(s, 26)}<h3>${esc(it.name)}</h3></header>`
    + `<div class="wl"><p class="ws">${esc(it.short)}</p><p class="lang"><i style="background:${lc}"></i>${esc(it.lang)}</p></div>`
    + `<figure class="pv">${pv}</figure></article>`), 600, 322);
}
fs.rmSync(WORK, { recursive: true, force: true });

/* README */
const themed = (stem, alt) =>
  `<picture><source media="(prefers-color-scheme: dark)" srcset="assets/${stem}-dark.png"><img src="assets/${stem}-light.png" alt="${esc(alt)}" width="100%"></picture>`;
const card = (s, it) => `<a href="${repoUrl(it)}"><img src="assets/${it.id}.png" alt="${esc(`${it.name}: ${it.short}`)}" width="100%"></a>`;
const parts = [
  themed('head', `${P.lead} ${P.rest}`),
  '',
  `<p>${P.links.map(l => `<a href="${esc(l.href.replace(/\{u\}/g, U))}">${esc(l.label)}</a>`).join(' &nbsp;·&nbsp; ')}</p>`,
  '',
  `<img src="assets/hero.png" alt="${esc(`${total} projects: ${P.sections.map(s => `${s.title} ${s.items.length}`).join(', ')}.`)}" width="100%">`,
];
for (const s of P.sections) {
  const rows = [];
  for (let i = 0; i < s.items.length; i += 2) rows.push(`<tr>${s.items.slice(i, i + 2).map(it => `<td width="50%" valign="top">${card(s, it)}</td>`).join('')}</tr>`);
  parts.push('', '<br>', '', themed(`s-${s.id}`, `${s.title}. ${s.line}`), '', '<table>', ...rows, '</table>', '',
    `<sub>Code: ${s.items.map(it => `<a href="${repoUrl(it)}">${esc(it.name)}</a>`).join(' &nbsp;·&nbsp; ')}</sub>`);
}
parts.push('');
fs.writeFileSync(path.join(ROOT, 'README.md'), parts.join('\n'), 'utf8');
console.log(`\nREADME.md written, ${fs.readdirSync(ASSETS).length} pictures in assets/`);
