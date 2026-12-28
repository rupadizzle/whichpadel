import test from 'node:test';
import assert from 'node:assert/strict';
import { d1 } from '../../test-support/d1.mjs';
import { onRequestPost as start } from './auth/start.js';
import { onRequestGet as finish } from './auth/finish.js';
import { onRequest as saved } from './saved.js';
import { onRequest as account } from './account.js';
import { onRequest as unsubscribe } from './unsubscribe.js';
import { regionOf, parseAlert, keepAccountAlerts, readyAlerts } from './_alerts.js';
import { readyDb } from './_acct.js';

// One database for the file: readyDb/readyAlerts create tables once per process, as in a Worker.
const db = d1(), mails = [], O = 'https://whichpadel.com';
const env = {ACCT:db, TURNSTILE_SECRET:'x', EMAIL:{send:async m=>{ mails.push(m); return 'ok'; }},
  ASSETS:{fetch:async r=>{ const p=new URL(r.url).pathname; const n={'/rackets/head-evo-speed-2025/':'Head Evo Speed 2025','/shoes/asics-game-ff/':'Asics <b>Game</b> FF &amp; Co'}[p]; return n?new Response(`<main><h1 class="x">${n}</h1></main>`):new Response('<h1>Page not found</h1>',{status:404}); }}};
const real = globalThis.fetch; test.before(()=>{ globalThis.fetch=async()=>new Response('{"success":true}'); }); test.after(()=>{ globalThis.fetch=real; });
const req = (path, body, cookie, method='POST')=>{ const r=new Request(O+path,{method,headers:{'content-type':'application/json',origin:O,...(cookie?{cookie}:{})},...(body?{body:JSON.stringify(body)}:{})}); Object.defineProperty(r,'cf',{value:{country:'PT'}}); return r; };
const ask = (email, alert, lang='en')=>start({env, request:req('/api/auth/start',{email, lang, next:'/rackets/head-evo-speed-2025/', turnstile:'t', alert})});
const link = i=>mails.at(i).text.match(/https:\S+/)[0];
const click = async i=>{ const r=await finish({env, request:new Request(link(i))}); return {r, cookie:(r.headers.get('set-cookie')||'').split(';')[0]}; };
const HEAD = {t:'r', s:'head-evo-speed-2025', region:'GB', p:68};
const alerts = ()=>db.q('SELECT a.*, u.email FROM price_alerts a JOIN users u ON u.id=a.user_id ORDER BY u.email, a.slug');
let cookie, token;

test('asking for an alert emails a named confirmation and switches nothing on', async ()=>{
  const r = await ask('ana@example.com', HEAD);
  assert.equal(r.status, 200);
  assert.equal(mails.at(-1).subject, 'Confirm your price alert: Head Evo Speed 2025');
  assert.equal(alerts().length, 0);
  assert.equal(db.q('SELECT * FROM saved').length, 0);
});
test('two alerts set in a row can both be confirmed', async ()=>{
  await ask('ana@example.com', {t:'s', s:'asics-game-ff', region:'GB', p:90});
  assert.equal(mails.at(-1).subject, 'Confirm your price alert: Asics Game FF & Co');
  const one = await click(-2), two = await click(-1);
  assert.match(one.r.headers.get('location'), /\/rackets\/head-evo-speed-2025\/\?sync=1$/);
  assert.equal(two.r.status, 302); cookie = two.cookie;
  const a = alerts(); assert.deepEqual(a.map(x=>[x.kind,x.slug,x.region,x.lang,x.base]), [['s','asics-game-ff','GB','en',90],['r','head-evo-speed-2025','GB','en',68]]);
  assert.equal(db.q('SELECT * FROM saved WHERE alert=1').length, 2);
});
test('a link works once', async ()=>{ const {r} = await click(-1); assert.match(r.headers.get('location'), /auth=bad/); });
test('an unknown product or a malformed alert is refused, and no email goes out', async ()=>{
  const n = mails.length;
  assert.equal((await ask('bob@example.com', {t:'r', s:'buy-now-at-evil-com', region:'GB'})).status, 400);
  assert.equal((await ask('bob@example.com', {t:'x', s:'head-evo-speed-2025'})).status, 400);
  assert.equal((await ask('bob@example.com', {t:'r', s:'../x'})).status, 400);
  assert.equal(mails.length, n);
});
test('plain sign-in is unchanged', async ()=>{
  await ask('cat@example.com', undefined, 'es'); assert.equal(mails.at(-1).subject, 'Tu enlace para entrar en WhichPadel');
  await click(-1); assert.equal(alerts().filter(a=>a.email==='cat@example.com').length, 0);
});
test('signed-in bell: on stores the price, off removes it but keeps the save', async ()=>{
  const post = b=>saved({env, request:req('/api/saved', b, cookie)});
  await post({op:'alert', t:'r', s:'nox-at10', on:true, region:'ES', p:120, lang:'es'});
  assert.deepEqual(alerts().filter(a=>a.slug==='nox-at10').map(a=>[a.region,a.lang,a.base]), [['ES','es',120]]);
  await post({op:'alert', t:'r', s:'nox-at10', on:false});
  assert.equal(alerts().filter(a=>a.slug==='nox-at10').length, 0);
  assert.equal(db.q("SELECT alert FROM saved WHERE slug='nox-at10'")[0].alert, 0);
  await post({op:'toggle', t:'s', s:'asics-game-ff'}); // unsaving a product ends its alert
  assert.deepEqual(alerts().map(a=>a.slug), ['head-evo-speed-2025']);
});
test('unsubscribe: opening the link changes nothing, the button stops every alert, saves stay', async ()=>{
  token = db.q("SELECT unsub FROM users WHERE email='ana@example.com'")[0].unsub;
  const u = `/api/unsubscribe?t=${token}&l=fr`;
  const get = await unsubscribe({env, request:new Request(O+u)}); const html = await get.text();
  assert.equal(get.status, 200); assert.match(html, /Désactiver les alertes de prix/); assert.equal(alerts().length, 1);
  // what Gmail sends: no Origin header, form body
  const post = await unsubscribe({env, request:new Request(O+u,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:'List-Unsubscribe=One-Click'})});
  assert.equal(post.status, 200); assert.equal(alerts().length, 0);
  assert.equal(db.q("SELECT COUNT(*) n FROM saved s JOIN users u ON u.id=s.user_id WHERE u.email='ana@example.com'")[0].n, 2);
});
test('a device that still remembers the alert cannot switch it back on', async ()=>{
  await saved({env, request:req('/api/saved', {merge:true, items:[{t:'r', s:'head-evo-speed-2025', a:1}]}, cookie)});
  assert.equal(alerts().length, 0); assert.equal(db.q('SELECT * FROM saved WHERE alert=1').length, 0);
});
test('a wrong unsubscribe token does nothing', async ()=>{
  for(const t of ['', 'x', 'A'.repeat(43), "' OR 1=1 --"]) assert.equal((await unsubscribe({env, request:new Request(O+'/api/unsubscribe?t='+encodeURIComponent(t),{method:'POST'})})).status, 404);
});
test('deleting the account deletes its alerts', async ()=>{
  await saved({env, request:req('/api/saved', {op:'alert', t:'r', s:'nox-at10', on:true}, cookie)});
  assert.deepEqual(alerts().map(a=>a.region), ['PT']); // no region sent: visitor's country
  assert.equal((await account({env, request:req('/api/account', null, cookie, 'DELETE')})).status, 200);
  assert.equal(db.q('SELECT * FROM price_alerts').length, 0);
});
test('columns are added to the live tables that predate them', async ()=>{
  const old = d1();
  await old.prepare('CREATE TABLE users(id INTEGER PRIMARY KEY, email TEXT, created TEXT)').run();
  await old.prepare('CREATE TABLE login_tokens(hash TEXT, user_id INTEGER, expires TEXT)').run();
  const fresh = await import('./_alerts.js?old'); await fresh.readyAlerts({ACCT:old});
  assert.ok(old.q("SELECT name FROM pragma_table_info('users')").some(c=>c.name==='unsub'));
  assert.ok(old.q("SELECT name FROM pragma_table_info('login_tokens')").some(c=>c.name==='alert'));
  await (await import('./_alerts.js?old2')).readyAlerts({ACCT:old}); // running again is harmless
});
test('regions and prices from the browser are checked', ()=>{
  assert.deepEqual([regionOf('US','GB'),regionOf('','GB'),regionOf('zz','PL'),regionOf('','JP'),regionOf('','')], ['US','GB','EU','ROW','GB']);
  assert.equal(parseAlert({t:'r',s:'a',p:'12'},'en','GB').p, null); assert.equal(parseAlert({t:'r',s:'a',p:-1},'xx','GB').lang, 'en');
  assert.deepEqual(keepAccountAlerts([{t:'r',s:'a',a:1},{t:'r',s:'b',a:1}],[{t:'r',s:'b',a:1}]), [{t:'r',s:'a'},{t:'r',s:'b',a:1}]);
});
void readyAlerts; void readyDb;
