import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { d1 } from '../test-support/d1.mjs';
import { bestOffer, decide, dropMail, runAlerts, recordRun, modeOf, REGION_CUR } from './src/alerts.js';
import { ALERT_TABLE, REGION_CODES } from '../functions/api/_alerts.js';
import { ALERT_LANGS, CONFIRM, DROP, UNSUB, productPath } from '../src/i18n/alert-mail.js';

const root = new URL('../', import.meta.url), read = p=>readFileSync(new URL(p, root), 'utf8');
const shops = JSON.parse(read('data/shops.json')).shops, rates = JSON.parse(read('data/fx.json')).rates;

test('best price matches the rule the pages run, on random offers in every country', ()=>{
  const src = read('src/components/Region.astro').match(/function best\(os\)\{[\s\S]*?cur:C\};\}/)[0];
  const SH = Object.fromEntries(Object.entries(shops).map(([d,s])=>[d,{y:s.delivers||[],n:s.no||[]}]));
  const page = reg=>new Function('SH','FX','reg','curNow','STRICT','NOUS','NONE','fmt', src+';return best;')(SH,{rates},reg,()=>REGION_CUR[reg],{US:'USD'},'','',()=>'');
  let seed = 7; const rnd = n=>(seed=(seed*16807)%2147483647)%n; const doms = [...Object.keys(shops),'unknown-shop.com'], cur = ['EUR','GBP','USD','SEK'];
  let hits = 0;
  for(let i=0;i<4000;i++){
    const os = Array.from({length:1+rnd(6)},(_,k)=>({d:doms[rnd(doms.length)],p:20+rnd(300),c:cur[rnd(4)],s:[1,1,0,null][rnd(4)],u:'https://x/'+k}));
    const reg = REGION_CODES[rnd(REGION_CODES.length)], a = page(reg)(os), b = bestOffer(os, reg, shops, rates);
    assert.deepEqual(b?[b.v,b.u]:[null,null], [a.v,a.u]); if(b) hits++;
  }
  assert.ok(hits>2000);
});
test('countries, currencies and page paths match the site', ()=>{
  const line = read('src/lib/price.js').match(/export const REGIONS=\{.*\};/)[0];
  assert.deepEqual(Object.fromEntries([...line.matchAll(/([A-Z]{2,3}):\['[^']*','[^']*','([A-Z]{3})'\]/g)].map(m=>[m[1],m[2]])), REGION_CUR);
  assert.deepEqual(Object.keys(REGION_CUR), REGION_CODES);
  const routes = read('src/i18n/routes.js');
  for(const k of ['r','s','b','g']) for(const l of ALERT_LANGS) assert.ok(routes.includes('`'+productPath(k,'${s}',l)+'`'), k+' '+l);
});
test('every language has every message', ()=>{
  for(const l of ALERT_LANGS){ assert.equal(CONFIRM[l]('X').length, 2); assert.match(CONFIRM[l]('X')[1], /\{url\}/); assert.deepEqual(Object.keys(DROP[l]), Object.keys(DROP.en)); assert.deepEqual(Object.keys(UNSUB[l]), Object.keys(UNSUB.en)); }
});
test('when to email', ()=>{
  const a = (o={})=>({base:100, checked:1, sent_price:null, ...o});
  assert.deepEqual(decide(a(), 96), {});                                   // 4%: too small
  assert.deepEqual(decide(a(), 95), {send:true, pct:5});
  assert.deepEqual(decide(a({sent_price:90}), 90), {});                    // already told
  assert.deepEqual(decide(a({sent_price:90}), 88), {});                    // barely lower
  assert.deepEqual(decide(a({sent_price:90}), 85), {send:true, pct:15});   // clearly lower again
  assert.deepEqual(decide(a({sent_price:90}), 99), {rearm:true});          // back up: next drop counts
  assert.deepEqual(decide(a(), 30), {odd:true});                           // 70%: likely a misread page
  assert.deepEqual(decide(a({base:null}), 80), {base:80});                 // no price yet: start here
  assert.deepEqual(decide(a({base:500, checked:0}), 80), {base:80});       // unbelievable browser price: ignored
  assert.deepEqual(decide(a({checked:0}), 90), {send:true, pct:10});       // believable: a drop on day one counts
  assert.deepEqual(decide(a(), null), {});
});
test('mode is off unless it is a known word', ()=>{ assert.deepEqual(['dry','owner','all','ALL',undefined].map(modeOf), ['dry','owner','all','off','off']); });

const cat = {'head-evo':{k:'r',s:'head-evo',b:'Head',m:'Evo',y:2025}, 'ball-pro':{k:'b',s:'pro',b:'Head',m:'Pro',y:''}};
const offer = (p,o={})=>({d:'padelnuestro.com',n:'Padel Nuestro',p,c:'EUR',s:1,t:'2026-12-28',u:'https://padelnuestro.com/x',...o});
const NOW = Date.parse('2026-12-28T07:27:00Z');
async function world(rows){
  const db = d1();
  await db.prepare('CREATE TABLE users(id INTEGER PRIMARY KEY, email TEXT, created TEXT, unsub TEXT)').run();
  await db.prepare('CREATE TABLE saved(user_id INTEGER, kind TEXT, slug TEXT, created TEXT, alert INTEGER)').run();
  await db.prepare(ALERT_TABLE).run();
  for(const [id,email,kind,slug,region,lang,base] of rows){
    await db.prepare('INSERT OR IGNORE INTO users VALUES(?,?,?,?)').bind(id,email,'x','tok'+id).run();
    await db.prepare('INSERT INTO saved VALUES(?,?,?,?,1)').bind(id,kind,slug,'x').run();
    await db.prepare('INSERT INTO price_alerts(user_id,kind,slug,region,lang,base,created) VALUES(?,?,?,?,?,?,?)').bind(id,kind,slug,region,lang,base,'x').run();
  }
  const sent = []; const run = (r,sh,mode='all',send=async m=>{sent.push(m)},now=NOW)=>runAlerts({db,send,prices:{r,sh},cat,shops,rates,mode,now});
  return {db,sent,run};
}
test('a full week: one email per person per drop, never repeated', async ()=>{
  const {db,sent,run} = await world([[1,'a@x.com','r','head-evo','ES','es',100],[1,'a@x.com','b','pro','ES','es',10],[2,'b@x.com','r','head-evo','ES','en',80]]);
  const day = (p,b)=>run({'head-evo':{o:[offer(p)]}},{'ball-pro':{o:[offer(b)]}});
  assert.equal((await day(100,10)).sent, 0);
  let r = await day(85,8); assert.deepEqual([r.alerts,r.priced,r.due,r.sent,r.failed], [3,3,2,1,0]);
  assert.equal(sent[0].to, 'a@x.com'); assert.match(sent[0].raw, /List-Unsubscribe-Post: List-Unsubscribe=One-Click\r\n/); assert.match(sent[0].raw, /List-Unsubscribe: <https:\/\/whichpadel\.com\/api\/unsubscribe\?t=tok1&l=es>\r\n/);
  assert.match(sent[0].raw, /85 € en Padel Nuestro \(antes 100 €, baja un 15 %\)/); assert.match(sent[0].raw, /https:\/\/whichpadel\.com\/es\/palas\/head-evo\//);
  assert.equal((await day(85,8)).sent, 0);
  r = await day(75,8); assert.equal(r.sent, 2); assert.equal(sent.at(-1).to, 'b@x.com');
  assert.match(sent.at(-1).raw, /€75 at Padel Nuestro \(was €80, down 6%\)/);
  assert.equal((await day(100,10)).sent, 0); assert.equal((await day(90,10)).sent, 1); // up, then down again
  assert.ok(db.q('SELECT sent_at FROM price_alerts')[0].sent_at);
});
test('dry mode counts what is due and emails nobody; owner mode emails only our own inbox', async ()=>{
  const rows = [[1,'a@x.com','r','head-evo','ES','en',100],[2,'hello@whichpadel.com','r','head-evo','ES','en',100]], p = {'head-evo':{o:[offer(80)]}};
  let w = await world(rows), r = await w.run(p,{},'dry'); assert.deepEqual([r.due,r.sent,w.sent.length], [2,0,0]); assert.equal(w.db.q('SELECT COUNT(*) n FROM price_alerts WHERE sent_price IS NOT NULL')[0].n, 0);
  w = await world(rows); r = await w.run(p,{},'owner'); assert.deepEqual(w.sent.map(m=>m.to), ['hello@whichpadel.com']);
});
test('no email for out-of-stock, stale, missing or non-delivering offers, or when the alert was switched off', async ()=>{
  for(const o of [offer(50,{s:0}), offer(50,{t:'2026-12-20'})]){ const w = await world([[1,'a@x.com','r','head-evo','ES','en',100]]); assert.equal((await w.run({'head-evo':{o:[o]}},{})).sent, 0); }
  let w = await world([[1,'a@x.com','r','head-evo','ES','en',100]]); assert.equal((await w.run({},{})).priced, 0);
  w = await world([[1,'a@x.com','r','head-evo','US','en',100]]); assert.equal((await w.run({'head-evo':{o:[offer(50)]}},{})).sent, 0); // US: only US shops in USD
  w = await world([[1,'a@x.com','r','head-evo','ES','en',100]]); await w.db.prepare('UPDATE saved SET alert=0').run(); assert.equal((await w.run({'head-evo':{o:[offer(80)]}},{})).alerts, 0);
});
test('a failed send is retried next day, stops at the daily limit, and never stores an address', async ()=>{
  const w = await world([[1,'a@x.com','r','head-evo','ES','en',100],[2,'b@x.com','r','head-evo','ES','en',100]]), p = {'head-evo':{o:[offer(80)]}};
  let r = await w.run(p,{},'all',async()=>{throw Object.assign(new Error('rejected for a@x.com'),{})}); assert.deepEqual([r.sent,r.failed], [0,2]); assert.doesNotMatch(r.note, /@x/);
  r = await w.run(p,{},'all',async()=>{throw Object.assign(new Error('x'),{code:'E_DAILY_LIMIT_EXCEEDED'})}); assert.equal(r.failed, 1);
  await recordRun(w.db,'all',r,NOW); assert.deepEqual({...w.db.q('SELECT * FROM alert_runs')[0]}, {at:'2026-12-28T07:27:00.000Z',mode:'all',alerts:2,priced:2,due:2,sent:0,failed:1,note:'E_DAILY_LIMIT_EXCEEDED'});
  r = await w.run(p,{}); assert.equal(r.sent, 2);
});
test('product names are escaped and cannot add headers', ()=>{
  const m = dropMail({to:'a@x.com',lang:'en',token:'t',items:[{kind:'r',slug:'s',name:'A <i>&\r\nBcc: z@z.com',price:50,cur:'SEK',base:60,pct:17,shop:'S'}]});
  const head = m.raw.split('\r\n\r\n')[0]; assert.doesNotMatch(head, /\r\nBcc:/); assert.match(head, /Subject: Price drop: A <i>& Bcc: z@z\.com is now 50 kr\r\n/); assert.match(m.raw, /A &lt;i&gt;&amp;/); assert.match(m.raw, /50 kr at S/);
});
test('shipped config starts in dry mode, once a day, and never in preview', ()=>{
  const t = read('email-send/wrangler.toml'), [prod,...prev] = t.split('[env.preview.triggers]');
  assert.match(prod, /ALERTS_MODE = "(off|dry|owner|all)"/); assert.match(prod, /crons = \["27 7 \* \* \*"\]/); assert.match(prev.join(''), /ALERTS_MODE = "off"/);
});
