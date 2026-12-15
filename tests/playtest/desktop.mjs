import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, readdirSync, statSync, mkdirSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
const dir = resolve('.');
const { chromium } = (() => { for (const r of [dir, resolve(dir,'..'), ...readdirSync(resolve(dir,'..')).map(d=>resolve(dir,'..',d))]) { const p = join(r,'node_modules','playwright-core'); if (existsSync(p)) return createRequire(join(r,'package.json'))('playwright-core'); } throw new Error('no pw'); })();
const types = { '.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.ogg':'audio/ogg','.wav':'audio/wav','.mp3':'audio/mpeg' };
const server = createServer((req,res)=>{ const path = normalize(decodeURIComponent(new URL(req.url,'http://x').pathname)).replace(/^\/+/,'')||'index.html';
  if (path==='api/v1/time'){res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify({serverTime:Date.now(),serverTimeIso:new Date().toISOString()}));return;}
  const parts=path.split('/'); if (parts.some(p=>p.startsWith('.')||p==='..')||['tests','tools','node_modules'].includes(parts[0])){res.writeHead(404).end();return;}
  const f=join(dir,path); if(!existsSync(f)||!statSync(f).isFile()){res.writeHead(404).end();return;}
  res.writeHead(200,{'content-type':types[extname(f)]??'application/octet-stream'}).end(readFileSync(f)); });
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url=`http://127.0.0.1:${server.address().port}/`;
const { launchChrome } = await import('/home/albert/games/tools/gpu-chrome.mjs');
const { browser, close } = await launchChrome(chromium);
const ctx = await browser.newContext({ viewport:{width:1440,height:900} });
const page = await ctx.newPage();
page.on('pageerror', e=>console.log('PAGEERROR', e.message));
page.on('console', m=>{ if(m.type()==='error') console.log('CONSOLE', m.text().slice(0,200)); });
await page.goto(url,{waitUntil:'load',timeout:120000});
await page.waitForFunction(()=>['running','error'].includes(document.documentElement.dataset.starhermit),null,{timeout:90000});
await page.waitForTimeout(3000);
mkdirSync('out/playtest/desktop',{recursive:true});
let n=0;
const shot = async()=>{ await page.screenshot({path:`out/playtest/desktop/${String(++n).padStart(2,'0')}.png`}); };
const names = ()=>page.getByRole('button').evaluateAll(a=>a.map(b=>b.getAttribute('aria-label')||b.textContent.trim()));
const text = ()=>page.evaluate(()=>document.body.innerText.replace(/\s+/g,' ').slice(0,300));
const log = async(tag)=>{ console.log(`## ${tag}\n  text: ${await text()}\n  buttons: ${(await names()).join(' | ')}`); };
const find = name => page.getByRole('button',{name,exact:true}).or(page.getByRole('checkbox',{name,exact:true})).or(page.getByText(name,{exact:true})).first();
const press = async(name)=>{ const el=find(name); await el.waitFor({state:'attached',timeout:15000}); await page.waitForTimeout(1000); const b=await el.boundingBox(); if(!b||b.y+b.height/2>894){await el.focus();await page.keyboard.press('Enter');} else await page.mouse.click(b.x+b.width/2,b.y+b.height/2); await page.waitForTimeout(1000); };
const tryPress = async(name)=>{ try{ await press(name); return true;}catch(e){console.log('  (no)',name);return false;} };
globalThis.H = { stats:{selTries:[]}, page, shot, log, press, tryPress, find, names, text };
await log('title'); await shot();
const script = process.env.PT_SCRIPT ? (await import(resolve(process.env.PT_SCRIPT))).default : (await import('./play.mjs')).default;
try { await script(globalThis.H); } catch(e){ console.log('FAIL', e.stack.split('\n').slice(0,4).join(' / ')); await log('fail'); await shot(); }
await close(); server.close(); process.exit(0);
