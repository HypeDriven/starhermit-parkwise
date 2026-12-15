import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, statSync, mkdirSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
const dir = resolve('.');
const out = resolve('out/playtest/phone'); mkdirSync(out, { recursive: true });
const { chromium } = createRequire(join(dir, 'package.json'))('playwright-core');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^\/+/, '') || 'index.html';
  if (path === 'api/v1/time') { res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ serverTime: Date.now(), serverTimeIso: new Date().toISOString() })); return; }
  const parts = path.split('/');
  if (parts.some((p) => p.startsWith('.') || p === '..') || ['tests', 'tools', 'node_modules'].includes(parts[0])) { res.writeHead(404).end(); return; }
  const file = join(dir, path);
  if (!existsSync(file) || !statSync(file).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;
const { launchChrome } = await import('/home/albert/games/tools/gpu-chrome.mjs');
const { browser, gpu, close } = await launchChrome(chromium);
console.log('# chrome on', gpu);
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 200)); });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto(url, { waitUntil: 'load', timeout: 120000 });
await page.waitForFunction(() => ['running', 'error'].includes(document.documentElement.dataset.starhermit), null, { timeout: 90000 });
await page.waitForTimeout(3000);
let n = 0;
const shot = async () => { await page.screenshot({ path: `${out}/${String(n++).padStart(2, '0')}.png` }); };
const names = () => page.getByRole('button').evaluateAll((a) => a.map((b) => (b.getAttribute('aria-label') || b.textContent || '').trim()).filter(Boolean));
const text = () => page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 300));
let step = 0;
const log = async (what) => { console.log(`[${step}] ${what} | text: ${await text()} | btns: ${(await names()).slice(0, 30).join(' ; ')}`); };
const tap = async (name, exact = true) => {
  const el = page.getByRole('button', { name, exact }).or(page.getByText(name, { exact })).first();
  try { await el.waitFor({ state: 'attached', timeout: 8000 }); } catch { console.log('  MISSING', name); return false; }
  const b = await el.boundingBox();
  if (!b) return false;
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
  await page.waitForTimeout(80);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(1000);
  step++; console.log(`[${step}] tap ${name}`);
  if (step % 3 === 0) await shot();
  return true;
};
const has = async (re) => (await names()).some((x) => re.test(x)) || re.test(await text());
await shot(); await log('title');
await tap('Play'); await log('after Play');
await tap('Learn'); await log('Learn menu');
await tap('1. Slide a vehicle'); await page.waitForTimeout(2000); await log('lesson1');
// generic play loop
async function play(label, maxSteps) {
  const seen = new Set();
  for (let i = 0; i < maxSteps; i++) {
    if (await has(/Lot cleared|Next|Continue/i) && !(await has(/^Slide the/))) { await shot(); await log(label + ' done?'); }
    const ns = await names();
    const slides = ns.filter((x) => /^Slide the/.test(x));
    if (slides.length) {
      // prefer red car, prefer farthest column (likely toward exit)
      const red = slides.filter((s) => /red car/.test(s));
      const pool = red.length ? red : slides;
      const pick = pool[Math.floor(Math.random() * pool.length)];
      await tap(pick); continue;
    }
    const veh = ns.filter((x) => / at column \d+, row \d+/.test(x));
    if (!veh.length) { await log('no vehicles'); return; }
    const redv = veh.filter((x) => /red car/.test(x));
    const pick = Math.random() < 0.4 && redv.length ? redv[0] : veh[Math.floor(Math.random() * veh.length)];
    await tap(pick);
    if (i % 7 === 6) { await tap('Hint'); await tap('Undo'); }
  }
}

const leave = async () => { for (const b of ['Exit', 'Back']) if (await tap(b)) await log('left via ' + b); };
const txt = async (re) => re.test(await text());


await tap('red car at column 2, row 3 (target)'); await tap('Slide the red car to column 5, row 3'); await page.waitForTimeout(1500); await shot(); await log('lesson1 solved');
await tap('Exit'); await tap('Back'); await log('learn menu?'); await tap('Back'); await log('modes?'); await tap('Back'); await log('home?');
await tap('Journey'); await page.waitForTimeout(2500); await log('journey'); await shot();
await tap('Hint'); await log('journey hint'); await shot();
await play('journey1', 40); await log('journey1 end'); await shot();
for (const b of ['Next','Exit','Back','Back']) await tap(b);
await log('home2');
await tap('Challenge catalogue'); await page.waitForTimeout(2000); await log('catalogue'); await shot();
await tap('Back'); await tap('Daily challenge'); await page.waitForTimeout(2500); await log('daily'); await shot();
await play('daily', 40); await log('daily end'); await shot();
await close(); server.close(); process.exit(0);
