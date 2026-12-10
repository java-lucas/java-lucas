// A tiny headless-Chrome driver over the DevTools protocol, with no dependencies (Node 22+ has
// WebSocket built in). Used by build.mjs to open the site page and photograph parts of it.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function openBrowser(chromePath, profileDir, { linux = false } = {}) {
  fs.rmSync(profileDir, { recursive: true, force: true });
  fs.mkdirSync(profileDir, { recursive: true });
  const proc = spawn(chromePath, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--remote-debugging-port=0',
    '--allow-file-access-from-files', '--force-color-profile=srgb', ...(linux ? ['--no-sandbox'] : []),
    `--user-data-dir=${profileDir}`, 'about:blank'], { stdio: 'ignore' });
  const portFile = path.join(profileDir, 'DevToolsActivePort');
  for (let i = 0; i < 200 && !fs.existsSync(portFile); i++) await sleep(50);
  const port = fs.readFileSync(portFile, 'utf8').split('\n')[0].trim();
  let pageWs;
  for (let i = 0; i < 100 && !pageWs; i++) {
    try { pageWs = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch { /* not up yet */ }
    if (!pageWs) await sleep(100);
  }
  const ws = new WebSocket(pageWs);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const waiting = new Map(), listeners = [];
  ws.onmessage = e => {
    const msg = JSON.parse(e.data);
    if (msg.id && waiting.has(msg.id)) {
      const { res, rej } = waiting.get(msg.id); waiting.delete(msg.id);
      msg.error ? rej(new Error(`${msg.error.message}`)) : res(msg.result);
    } else if (msg.method) listeners.forEach(l => l(msg));
  };
  const send = (method, params = {}) => new Promise((res, rej) => { const n = ++id; waiting.set(n, { res, rej }); ws.send(JSON.stringify({ id: n, method, params })); });
  const once = method => new Promise(res => { const l = m => { if (m.method === method) { listeners.splice(listeners.indexOf(l), 1); res(m.params); } }; listeners.push(l); });
  await send('Page.enable');
  await send('Runtime.enable');

  const page = {
    send,
    async size(width, height, scale = 2) {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
      await send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
    },
    async goto(url) { const loaded = once('Page.loadEventFired'); await send('Page.navigate', { url }); await loaded; },
    async eval(expr) {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    },
    async rect(selector) {
      return page.eval(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null;
        const r = e.getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, width: r.width, height: r.height }; })()`);
    },
    /* photograph one element, its box only; returns the PNG bytes */
    async shot(selector, file) {
      const r = await page.rect(selector);
      if (!r) throw new Error(`no element ${selector}`);
      const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { ...r, scale: 1 } });
      const buf = Buffer.from(data, 'base64');
      if (file) fs.writeFileSync(file, buf);
      return buf;
    },
  };
  /* record the viewport as Chrome paints it, for ms milliseconds; frames are written to dir as JPEG.
     Returns [{ file, t }] with t in seconds, Chrome's own frame time. */
  page.record = async (dir, ms) => {
    const frames = [];
    const onFrame = m => {
      if (m.method !== 'Page.screencastFrame') return;
      const { data, metadata, sessionId } = m.params;
      const file = path.join(dir, `rec-${String(frames.length).padStart(4, '0')}.jpg`);
      fs.writeFileSync(file, Buffer.from(data, 'base64'));
      frames.push({ file, t: metadata.timestamp });
      send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    };
    listeners.push(onFrame);
    await send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 4096, maxHeight: 4096, everyNthFrame: 1 });
    await sleep(ms);
    await send('Page.stopScreencast');
    listeners.splice(listeners.indexOf(onFrame), 1);
    return frames;
  };
  const close = async () => { try { await send('Browser.close'); } catch { /* gone */ } ws.close(); proc.kill(); };
  return { page, close };
}
