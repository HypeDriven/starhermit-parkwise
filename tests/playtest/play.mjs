const RE=/^(red|upright|sideways) (car|van|truck|bus)(?: (\d+))? at column (\d+), row (\d+)/;
export async function readBoard(page){
  const labels=[...new Set(await page.getByRole('button').evaluateAll(a=>a.map(b=>b.getAttribute('aria-label')||b.textContent.trim())))];
  const vs=[];
  for(const l of labels){const m=RE.exec(l); if(!m)continue; const [,o,k,id,c,r]=m; const len=k==='car'?2:3; vs.push({label:l.replace(/ at column.*/,''),h:o==='red'||o==='sideways',red:o==='red',len,c:+c,r:+r});}
  return {vs,labels};
}
export function solve(vs){
  const N=6; const key=s=>s.join(','); const start=vs.map(v=>v.h?v.c:v.r);
  const ri=vs.findIndex(v=>v.red);
  const occ=s=>{const g=new Set(); vs.forEach((v,i)=>{for(let k=0;k<v.len;k++)g.add(v.h?`${s[i]+k},${v.r}`:`${v.c},${s[i]+k}`)});return g;};
  const seen=new Map([[key(start),null]]); const q=[start];
  while(q.length){const s=q.shift(); if(s[ri]+vs[ri].len-1>=N){ const path=[]; let k=key(s); while(seen.get(k)){const p=seen.get(k);path.push(p.mv);k=p.prev;} return path.reverse(); }
    const g=occ(s);
    vs.forEach((v,i)=>{ for(const d of [-1,1]){ let p=s[i]; for(;;){ const np=p+d; const head=d>0?np+v.len-1:np; if(head<1||head>N)break;
        const cell=v.h?`${head},${v.r}`:`${v.c},${head}`; if(g.has(cell))break; p=np; const ns=[...s];ns[i]=p; const k=key(ns); if(!seen.has(k)){seen.set(k,{prev:key(s),mv:{i,to:p,label:v.label,h:v.h,v}});q.push(ns);}  } } });
  }
  return null;
}
export async function playLevel(H,{maxMoves=60,shotEvery=3,wrong=0}={}){
  const {page,shot,press,find}=H; let moves=0;
  for(let step=0;step<maxMoves;step++){
    const {vs}=await readBoard(page); if(!vs.length){console.log('  no board'); return 'noboard';}
    const plan=solve(vs); if(!plan){console.log('  unsolvable?'); return 'nosolve';}
    if(!plan.length) return 'solved?';
    const mv=plan[0]; const v=vs[mv.i];
    const slide=`Slide the ${mv.label} to column ${mv.h?mv.to:v.c}, row ${mv.h?v.r:mv.to}`;
    const vb=page.getByRole('button',{name:new RegExp('^'+mv.label+' at column')}).first();
    const slides=()=>page.getByRole('button').evaluateAll(a=>a.map(x=>x.getAttribute('aria-label')||'').filter(x=>/^Slide the/.test(x)));
    let seq=[]; let found=false;
    for(let t=0;t<16&&!found;t++){ for(let k=0;k<8;k++){ const sl=await slides(); if(sl.length){ const who=sl[0].replace(/^Slide the (.*?) to .*/,'$1'); if(seq[seq.length-1]!==who)seq.push(who); if(who===mv.label){found=true;break;} } await page.waitForTimeout(250); } if(found)break; await page.keyboard.press('KeyN'); }
    if(process.env.PT_DBG)console.log('  want',slide,'seq',seq.join(' > '),'| slides:',(await slides()).join('|'),'| board:',vs.map(v=>v.label+'@'+v.c+','+v.r).join(' ; '));
    await page.waitForTimeout(800);
    { const d=(mv.h?mv.to-v.c:mv.to-v.r); const key=mv.h?(d>0?'ArrowRight':'ArrowLeft'):(d>0?'ArrowDown':'ArrowUp'); for(let i=0;i<Math.abs(d);i++){ await page.keyboard.press(key); await page.waitForTimeout(1300);} await page.waitForTimeout(500);
await page.waitForTimeout(1500); } moves++;
    if(moves%shotEvery===0) await shot();
    const t=await H.text(); if(/cleared|Stage complete|Result|Victory/i.test(t)) return 'won';
  }
  return 'maxed';
}
const btns=async(page)=>(await page.getByRole('button').evaluateAll(a=>a.map(b=>b.getAttribute('aria-label')||b.textContent.trim()))).filter(x=>!/ at column|^Slide the/.test(x));
export default async (H)=>{
  const {page,shot,log,press,tryPress,text}=H;
  const back=async()=>{ for(const n of ['Exit','Back','Menu','Main menu','Close']) { if(await H.find(n).count()) { await tryPress(n); } } };
  const play=async(tag,opts)=>{ const r=await playLevel(H,opts); console.log(`>> ${tag}: ${r} | ${(await text()).slice(0,260)}`); console.log('   btns:',(await btns(page)).join(' | ')); await shot(); return r; };
  // Journey stage 1 with hint, undo, restart
  await press('Play'); await press('Journey'); await press('Stage 1'); await page.waitForTimeout(2500);
  await play('journey1');
  await log('result screen'); 
  console.log('selTries',JSON.stringify(H.stats.selTries)); await back(); await log('back1'); await shot();
};
