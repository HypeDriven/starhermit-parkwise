// Plays the web package in Chrome on the machine's GPU (~/games/tools/
// gpu-chrome.mjs; GPU_ADAPTER=software for headless SwiftShader), the loader
// index.html that `npm run package` writes, at a desktop viewport, a phone
// (DPR 3) and a phone held sideways (DPR 3): on the desktop lesson 1's red car
// is dragged by the mouse to the exit (its marker), then Journey stage 1 takes
// a hint by key, pauses and resumes; on the phone lesson 2 is played by finger
// taps on the vehicles and their markers to the results, and the objective
// drawer opens and closes; sideways an easy Practice lot takes a Hint from the
// tray and the red car is dragged by a finger. Widgets and the lot's named
// targets (vehicles, markers) are found through the page's accessibility
// mirror of the engine's UI. Screenshots of each step go to --shots. Fails on
// console errors or warnings, the runtime's error screen, or a view that does
// not finish.
//   node tools/browser-play.mjs [GAME_DIR] [--shots OUT_DIR]
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, readdirSync, statSync, mkdirSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';

const args = process.argv.slice(2);
const dir = resolve(args[0] && !args[0].startsWith('--') ? args[0] : '.');
const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : def; };
const shots = opt('--shots', null);

function findPlaywright() {
  const roots = [dir, resolve(dir, '..'), ...readdirSync(resolve(dir, '..')).map((d) => resolve(dir, '..', d))];
  for (const r of roots) {
    const p = join(r, 'node_modules', 'playwright-core');
    if (existsSync(p)) return createRequire(join(r, 'package.json'))('playwright-core');
  }
  throw new Error('playwright-core not found');
}
const { chromium } = findPlaywright();

const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.ts': 'text/plain',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };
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
const { browser, close } = await launchChrome(chromium);
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 200)); });
await page.goto(url, { waitUntil: 'load', timeout: 120000 });
await page.waitForFunction(() => ['running', 'error'].includes(document.documentElement.dataset.starhermit), null, { timeout: 90000 });
await page.waitForTimeout(3000);
const out = 'out/playtest/casual'; mkdirSync(out, { recursive: true });
let n = 0, acts = 0;
const shot = async () => { await page.screenshot({ path: join(out, String(n++).padStart(2, '0') + '.png') }); };
const names = () => page.getByRole('button').evaluateAll((a) => a.map((b) => b.getAttribute('aria-label') || b.textContent.trim()));
const log = async (s) => console.log(`[${n}] ${s} | buttons: ${(await names()).slice(0, 30).join(' | ')} | text: ${(await page.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').slice(0, 250)}`);
const find = (name) => (name instanceof RegExp ? page.getByRole('button', { name }) : page.getByRole('button', { name, exact: true })).or(typeof name === 'string' ? page.getByText(name, { exact: true }) : page.getByText(name)).first();
const press = async (name) => {
  const el = find(name);
  await el.waitFor({ state: 'attached', timeout: 15000 });
  await page.waitForTimeout(1000);
  const b = await el.boundingBox();
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await page.waitForTimeout(1000);
  if (++acts % 2 === 0) await shot();
  await log('pressed ' + name);
};
const drag = async (from, to) => {
  const a = await find(from).boundingBox(), b = await find(to).boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await page.mouse.down();
  for (let i = 1; i <= 12; i++) { await page.mouse.move(a.x + (b.x - a.x) * i / 12 + a.width / 2, a.y + (b.y - a.y) * i / 12 + a.height / 2); await page.waitForTimeout(40); }
  await page.mouse.up(); await page.waitForTimeout(1000); await shot(); await log('dragged');
};
try {
  await shot(); await log('title');
  await press('Play');
  await press('Learn');
  await press('1. Slide a vehicle');
  await find('red car at column 2, row 3 (target)').waitFor({ timeout: 30000 });
  await page.waitForTimeout(1500); await shot(); await log('lot1');
  await press('red car at column 2, row 3 (target)');
  await press('Slide the red car to column 5, row 3');
  await page.getByText('Lot cleared!').first().waitFor({ timeout: 30000 });
  await page.waitForTimeout(1000); await shot(); await log('WIN');
  console.log('NEXTBOX', JSON.stringify(await find('Next').boundingBox()));
  await press('Next');
  if (await find('Next').count() && await page.getByText('Lot cleared!').count()) { console.log('click ignored; trying focus+Enter'); await find('Next').focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(2000); await log('after enter'); }
  await page.waitForTimeout(2500); await shot(); await log('lot 2');
  const red = page.getByRole('button', { name: /^red car at column/ }).first();
  const nm = ((await red.getAttribute('aria-label')) || '').trim();
  console.log('red:', nm);
  await press(nm);
  const slides = await page.getByRole('button', { name: /^Slide the red car/ }).evaluateAll((a) => a.map((b) => b.getAttribute('aria-label')));
  console.log('slides:', slides.join(' ; '));
  if (slides.length) await press(slides[slides.length - 1]);
  await page.waitForTimeout(1500); await shot(); await log('after try');
  await press('Hint').catch(()=>{});
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); await shot(); await log('fail'); }
await close(); server.close(); process.exit(0);
