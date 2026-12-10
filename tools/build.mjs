// Builds the profile README from the site page in tools/site (winchxyz.github.io's widget and cards,
// MIT) filled with tools/profile.json and live GitHub numbers. Every picture is photographed from
// that page in headless Chrome; the LED widget is recorded as it scans and becomes an animated WebP.
//   node tools/build.mjs              (add --shoot to re-screenshot live sites first)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openBrowser } from './cdp.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TOOLS = path.join(ROOT, 'tools');
const SITE = path.join(TOOLS, 'site');
const P = JSON.parse(fs.readFileSync(path.join(TOOLS, 'profile.json'), 'utf8'));
const U = P.username;
const ASSETS = path.join(ROOT, 'assets');
const WORK = path.join(TOOLS, '_render');
const LINUX = process.platform === 'linux';
const CHROME = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].find(p => fs.existsSync(p));
if (!CHROME) throw new Error('needs Chrome, Chromium or Edge');
const PY = LINUX ? 'python3' : 'python';
for (const d of [ASSETS, WORK]) { fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true }); }
fs.mkdirSync(path.join(SITE, 'p'), { recursive: true });

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmt = n => n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n);
const day = iso => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- live data from GitHub (cached, so a failed fetch still builds) ---------- */
const CACHE = path.join(TOOLS, 'data.json');
async function fetchData() {
  let token = process.env.GITHUB_TOKEN;
  if (!token) {
    try { token = execFileSync(LINUX ? 'gh' : 'C:/Program Files/GitHub CLI/gh.exe', ['auth', 'token'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { /* unauthenticated is fine */ }
  }
  const api = async p => {
    const r = await fetch(`https://api.github.com/${p}`, { headers: { 'User-Agent': 'profile-readme-build', Accept: 'application/vnd.github+json', ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
    if (!r.ok) throw new Error(`${r.status} on ${p}`);
    return r.json();
  };
  const hidden = new Set([U, ...(P.hide || [])].map(s => s.toLowerCase()));
  /* the public list only: a private repo never reaches the README, whoever runs the build */
  const repos = (await (await fetch(`https://api.github.com/users/${U}/repos?per_page=100&type=owner`, { headers: { 'User-Agent': 'profile-readme-build' } })).json())
    .filter(r => !r.fork && !r.private && !hidden.has(r.name.toLowerCase()));
  const data = { at: new Date().toISOString(), repos: {} };
  for (const r of repos) {
    const [langs, rel] = await Promise.all([api(`repos/${U}/${r.name}/languages`), api(`repos/${U}/${r.name}/releases?per_page=100`)]);
    data.repos[r.name] = {
      stars: r.stargazers_count, pushed: r.pushed_at, langs,
      downloads: rel.reduce((a, x) => a + x.assets.reduce((b, y) => b + y.download_count, 0), 0),
      releases: rel.map(x => x.tag_name),
    };
  }
  return data;
}
let D;
try {
  D = await fetchData();
  fs.writeFileSync(CACHE, JSON.stringify(D, null, 1));
} catch (e) {
  if (!fs.existsSync(CACHE)) throw e;
  console.warn(`GitHub fetch failed (${e.message}), using tools/data.json`);
  D = JSON.parse(fs.readFileSync(CACHE, 'utf8'));
}
const R = name => D.repos[name] || { stars: 0, downloads: 0, langs: {}, releases: [], pushed: D.at };
const ITEMS = {};
for (const s of P.sections) for (const [id] of s.bento) {
  if (!D.repos[P.items[id].repo]) { console.warn(`skipping ${id}: not a public repo`); continue; }
  ITEMS[id] = { id, ...P.items[id], s, ...R(P.items[id].repo) };
}
const shown = Object.values(ITEMS);
const allRepos = Object.values(D.repos);
const totStars = allRepos.reduce((a, r) => a + r.stars, 0);
const totDl = allRepos.reduce((a, r) => a + r.downloads, 0);
const topLang = it => it.lang || Object.entries(it.langs).sort((a, b) => b[1] - a[1])[0]?.[0] || '';

/* ---------- original preview art for projects without a screenshot ---------- */
const ART = {
  roster: c => {
    const rows = P.roster.map(([n, col], i) => `<div style="display:flex;align-items:center;gap:12px;height:39px;padding:0 16px;border-radius:9px;background:${i % 2 ? 'transparent' : '#ffffff08'}">
      <i style="width:12px;height:12px;transform:rotate(45deg);background:${col};box-shadow:0 0 12px ${col}"></i><span>${esc(n)}</span></div>`).join('');
    return `<div style="position:absolute;inset:0;background:radial-gradient(120% 90% at 85% 10%,#2c1a44,#0f0b16 70%)"></div>
      <div style="position:absolute;inset:18px 20px;font:600 21px/1 'Inter W';color:#e8e6f0;display:flex;flex-direction:column;gap:2px">${rows}
      <div style="margin:8px 0 0 16px;color:${c};font-size:18px">+${11 - P.roster.length} more in weapons.yml</div></div>`;
  },
  pack: (c, it) => {
    const tags = it.releases.slice(0, 4).map((t, i) => `<div style="display:flex;align-items:center;gap:12px;opacity:${1 - i * 0.18}"><i style="width:11px;height:11px;border-radius:50%;background:${i ? '#5b5b66' : '#30d158'}"></i>${esc(t)}${i ? '' : ' <span style="color:#30d158">latest</span>'}</div>`).join('');
    return `<div style="position:absolute;inset:0;background:linear-gradient(135deg,${c}22,transparent 60%),#101014"></div>
      <div style="position:absolute;left:26px;top:22px;right:26px;font:500 21px/1.7 'Geist Mono W',monospace;color:#c9c9d1">
      <div style="color:#8e8e93">pack.mcmeta</div><div><span style="color:${c}">"pack_format"</span>: 63,</div><div><span style="color:${c}">"description"</span>: "PrismFFA"</div></div>
      <div style="position:absolute;left:26px;bottom:22px;right:26px;padding:14px 18px;border-radius:14px;background:#ffffff0a;font:500 20px/1.75 'Geist Mono W',monospace;color:#d1d1d6">${tags}</div>`;
  },
};
const COLORS = { blue: '#3b8cf5', magenta: '#ee3c9f', green: '#3fd46a', cyan: '#34d0de', purple: '#9a5cf2', yellow: '#ffcc1a', orange: '#f5873a', red: '#f04a55', grey: '#b8bac2' };

/* ---------- the data file the site page reads ---------- */
const imgOf = it => it.preview.startsWith('art:') ? `p/${it.id}.png` : `../${it.preview}`;
const W = {
  handle: U,
  headline: `<b>${esc(P.lead)}</b> ${esc(P.rest)}`,
  line: P.rest,
  stats: [[shown.length, 'projects'], [totStars, 'stars on GitHub'], [allRepos.length, 'open-source repos']],
  links: {},
  toolKinds: P.sections.map(s => s.id),
  notes: Object.fromEntries(P.sections.map(s => [s.id, s.note])),
  tip: P.tip,
  act: P.act,
  work: P.work,
  of: ` and ${fmt(totDl)} downloads`,
  unit: ['project', 'projects'],
  langColors: P.langColors,
  bento: Object.fromEntries(P.sections.map(s => [s.id, s.bento.filter(([id]) => ITEMS[id])])),
  sections: P.sections.map(s => ({
    id: s.id, title: s.title, line: s.line, color: s.color, icon: s.icon, unit: ['project', 'projects'],
    items: s.bento.filter(([id]) => ITEMS[id]).map(([id]) => {
      const it = ITEMS[id];
      return { id, cat: s.id, name: it.name, repo: it.repo, short: it.short, line: it.line, live: it.live || '', code: `https://github.com/${U}/${it.repo}`,
        label: it.live ? 'Site' : 'Code', stars: it.stars, lang: topLang(it), img: imgOf(it) };
    }),
  })),
};
fs.writeFileSync(path.join(SITE, 'assets', 'winch.js'), `/* Generated by tools/build.mjs from tools/profile.json and GitHub. */\nwindow.WINCH = ${JSON.stringify(W, null, 1)};\n`);

/* ---------- photograph ---------- */
const { page, close } = await openBrowser(CHROME, path.join(WORK, 'profile'), { linux: LINUX });
try {
  if (process.argv.includes('--shoot')) {
    await page.size(1280, 800, 1);
    for (const it of shown.filter(x => x.live && !x.preview.startsWith('art:'))) {
      try {
        await page.goto(it.live); await sleep(4000);
        const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(TOOLS, it.preview), Buffer.from(data, 'base64'));
        console.log(`shot ${it.live}`);
      } catch { console.warn(`could not shoot ${it.live}, keeping the old picture`); }
    }
  }

  /* the art previews, as pictures the cards can show (16:10, like a screenshot) */
  await page.size(640, 400, 2);
  for (const it of shown.filter(x => x.preview.startsWith('art:'))) {
    const f = path.join(WORK, `art-${it.id}.html`);
    fs.writeFileSync(f, `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="${pathToFileURL(path.join(SITE, 'assets', 'site.css')).href}">
      <style>html,body{margin:0;background:#000}#a{position:relative;width:640px;height:400px;overflow:hidden}</style></head><body><div id="a">${ART[it.preview.slice(4)](COLORS[it.s.color] || it.s.color, it)}</div></body></html>`);
    await page.goto(pathToFileURL(f).href);
    await page.eval('document.fonts.ready.then(() => true)');
    await page.shot('#a', path.join(SITE, 'p', `${it.id}.png`));
  }

  /* the site page at the site's own width: record the widget from the moment the fonts are in (the scan
     starts then), through the scan and the glint that ends it, as Chrome paints it */
  const VW = 1264, FPS = 30, SECONDS = 7.4, HOLD = 2600;
  await page.size(VW, 1000, 2);
  await page.freezeClock();
  await page.goto(pathToFileURL(path.join(SITE, 'index.html')).href);
  await page.eval('document.fonts.ready.then(() => true)');
  const box = await page.rect('#hero');
  const frames = [];
  for (let i = 0; i < FPS * SECONDS; i++) {
    await page.step(1000 / FPS);
    const f = path.join(WORK, `hero-${String(i).padStart(4, '0')}.png`);
    await page.shot('#hero', f);
    frames.push(f);
  }
  /* each picture is already cropped to the widget, so anim.py only rounds the corners */
  const list = frames.map((f, i) => `${f}\t${i + 1 < frames.length ? 1000 / FPS : HOLD}`).join('\n');
  fs.writeFileSync(path.join(WORK, 'frames.txt'), list);
  console.log(execFileSync(PY, ['-I', path.join(TOOLS, 'anim.py'), path.join(ASSETS, 'hero.webp'), path.join(WORK, 'frames.txt'),
    [0, 0, box.width, box.height, box.width].join(','), '0', '22'], { encoding: 'utf8' }).trim());
  await page.size(VW, 3000, 2);

  /* everything else is a still: show the cards and their pictures without the arrival animation */
  await page.eval(`(async () => { document.documentElement.classList.remove('rise');
    document.querySelectorAll('.rv').forEach(e => e.classList.remove('rv'));
    await Promise.all([...document.images].map(i => i.decode().catch(() => {}))); return true; })()`);
  await sleep(300);
  for (const mode of ['light', 'dark']) {
    await page.eval(`document.documentElement.classList.toggle('dk', ${mode === 'dark'})`);
    await page.shot('#headline', path.join(ASSETS, `head-${mode}.png`));
    for (const s of P.sections) await page.shot(`#k-${s.id} .gh`, path.join(ASSETS, `s-${s.id}-${mode}.png`));
  }
  for (const it of shown) await page.shot(`#${it.id}`, path.join(ASSETS, `${it.id}.png`));
  if (P.work) await page.shot('#work', path.join(ASSETS, 'work.png'));
} finally {
  await close();
}
await sleep(800);
fs.rmSync(WORK, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });

/* ---------- README: the same order as the site, in the shape of its README ---------- */
const themed = (stem, alt) => `<picture><source media="(prefers-color-scheme: dark)" srcset="assets/${stem}-dark.png"><img src="assets/${stem}-light.png" alt="${esc(alt)}" width="100%"></picture>`;
const href = it => it.live || `https://github.com/${U}/${it.repo}`;
const tile = it => `<a href="${href(it)}"><img src="assets/${it.id}.png" alt="${esc(`${it.name}${it.stars ? `, ${it.stars} stars` : ''}: ${it.line || it.short}`)}" width="100%"></a>`;
const parts = [
  themed('head', `${P.lead} ${P.rest}`),
  '',
  `<p>${P.links.map(l => `<a href="${esc(l.href.replace(/\{u\}/g, U))}">${esc(l.label)}</a>`).join(' &nbsp;·&nbsp; ')}</p>`,
  ...(P.work ? ['', `<img src="assets/work.png" alt="${esc(`${P.work.title}: ${P.work.items.map(w => w.title).join(', ')}`)}" width="100%">`] : []),
  '',
  `<img src="assets/hero.webp" alt="${esc(`${shown.length} projects and ${totDl} downloads: ${P.sections.map(s => `${s.title} ${s.bento.filter(([id]) => ITEMS[id]).length}`).join(', ')}. ${totStars} stars on GitHub.`)}" width="100%">`,
];
let big = 0;
for (const s of P.sections) {
  const items = s.bento.filter(([id]) => ITEMS[id]);
  if (!items.length) continue;
  const rows = [];
  const L = items.find(([, z]) => z === 'L'), rest = items.filter(x => x !== L).map(([id]) => ITEMS[id]);
  if (L && rest.length >= 2) {
    const l = `<td width="50%" rowspan="2" valign="top">${tile(ITEMS[L[0]])}</td>`, a = `<td width="50%" valign="top">${tile(rest[0])}</td>`;
    rows.push(`<tr>${big++ % 2 === 0 ? l + a : a + l}</tr>`, `<tr><td valign="top">${tile(rest[1])}</td></tr>`);
    rest.splice(0, 2);
  } else if (L) rest.unshift(ITEMS[L[0]]);
  for (let i = 0; i < rest.length; i += 2) rows.push(`<tr>${rest.slice(i, i + 2).map(it => `<td width="50%" valign="top">${tile(it)}</td>`).join('')}</tr>`);
  const ids = items.map(([id]) => ITEMS[id]);
  parts.push('', '<br>', '', themed(`s-${s.id}`, `${s.title}. ${s.line}`), '', '<table>', ...rows, '</table>', '',
    `<sub>Code: ${ids.map(it => `<a href="https://github.com/${U}/${it.repo}">${esc(it.name)}</a>`).join(' &nbsp;·&nbsp; ')}</sub>`);
}
parts.push('', '<br>', '', `<sub>Stars and downloads update automaticaly every Monday (last update ${day(D.at)}). The widget and cards are based on <a href="https://github.com/winchxyz/winchxyz.github.io">winchxyz.github.io</a> (MIT).</sub>`, '');
fs.writeFileSync(path.join(ROOT, 'README.md'), parts.join('\n'), 'utf8');
console.log(`README.md written, ${fs.readdirSync(ASSETS).length} pictures, ${allRepos.length} repos, ${totStars} stars, ${totDl} downloads`);
