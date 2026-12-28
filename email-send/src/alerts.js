// Daily price-alert check. Pure decisions first (tested in alerts.test.mjs), then runAlerts(), which reads prices, emails and records.
import { payload, ALLOWED_SENDER, REPLY_TO } from './send.js';
import { DROP, productPath, ALERT_LANGS } from '../../src/i18n/alert-mail.js';

export const SITE = 'https://whichpadel.com';
export const MIN_DROP = 0.05;   // email when the price is 5% or more below the price it was set at
export const MAX_DROP = 0.6;    // a bigger fall is far more likely a misread page than a deal: leave it for a person to look at
export const REARM = 0.98;      // back to (almost) the original price: a later drop counts as new
const HINT = 0.25;              // the price sent by the browser is used only within 25% of the real one
const MAX_EMAILS = 400;         // per run. Account limit is 1,000 a day and sign-in links share it
const FRESH_DAYS = 4;           // offers not seen for longer are ignored
// region -> currency. Same as REGIONS in src/lib/price.js (test keeps them equal).
export const REGION_CUR = {GB:'GBP',IE:'EUR',ES:'EUR',PT:'EUR',FR:'EUR',IT:'EUR',DE:'EUR',NL:'EUR',BE:'EUR',SE:'SEK',US:'USD',EU:'EUR',ROW:'EUR'};
const STRICT = {US:'USD'};
const SYM = {GBP:'£',EUR:'€',USD:'$',SEK:'kr'};

// Same rule as best() in src/components/Region.astro, so an alert never disagrees with the page: in stock first, then shops known to
// deliver there, then local currency, then lowest. (alerts.test.mjs runs both on the same offers.)
export function bestOffer(offers, region, shops, rates){
  const C = REGION_CUR[region]||'EUR', sx = STRICT[region];
  const c = (offers||[]).filter(o=>o&&o.p>0).map(o=>{
    const s = shops[o.d]||{}, y = s.delivers||[], n = s.no||[];
    const st = sx ? (y.includes(region)&&o.c===sx?0:2) : y.includes(region)?0:n.includes(region)?2:1;
    const nat = o.c===C;
    return {...o, st, nat, v: nat?o.p:Math.round(o.p/rates[o.c]*rates[C])};
  }).filter(o=>o.st<2).sort((a,b)=>((a.s===0)-(b.s===0))||a.st-b.st||(b.nat-a.nat)||a.v-b.v);
  return c[0]||null;
}

export function money(n, cur, lang){
  const v = Math.round(n);
  return cur==='SEK' ? v+' kr' : lang==='en' ? SYM[cur]+v : v+' '+SYM[cur];
}

// What to do with one alert at today's price. Returns {base?, rearm?, send?, odd?}.
export function decide(alert, price){
  if(!(price>0)) return {};
  const hint = alert.base>0 && Math.abs(price-alert.base)/price;
  if(!(alert.base>0)) return {base:price};
  // first look at a price the browser reported: keep it if it is believable, else start from the real price
  if(!alert.checked && hint>HINT) return {base:price};
  const drop = 1-price/alert.base;
  if(alert.sent_price>0 && price>=alert.base*REARM) return {rearm:true};
  if(drop>MAX_DROP) return {odd:true};
  const ref = alert.sent_price>0 ? alert.sent_price : alert.base;
  if(price<=ref*(1-MIN_DROP)+1e-9) return {send:true, pct:Math.round(drop*100)};
  return {};
}

const esc = s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
export function dropMail({to, lang, items, token}){
  const L = ALERT_LANGS.includes(lang)?lang:'en', T = DROP[L];
  const stop = `${SITE}/api/unsubscribe?t=${encodeURIComponent(token)}&l=${L}`;
  const rows = items.map(x=>({name:x.name, url:SITE+productPath(x.kind, x.slug, L), line:T.line(money(x.price,x.cur,L), money(x.base,x.cur,L), x.pct, x.shop)}));
  const subject = items.length===1 ? T.one(items[0].name, money(items[0].price,items[0].cur,L)) : T.many(items.length);
  const text = [T.intro, '', ...rows.flatMap(r=>[r.name, r.line, r.url, '']), T.note, '', T.why, T.stop+': '+stop].join('\n');
  const html = `<div style="font:16px/1.5 -apple-system,'Segoe UI',Arial,sans-serif;color:#0b2a3c;max-width:32rem"><p>${esc(T.intro)}</p>`
    + rows.map(r=>`<p style="margin:0 0 16px;padding:16px;border:1px solid #dbe3e8;border-radius:12px"><b>${esc(r.name)}</b><br>${esc(r.line)}<br><a href="${esc(r.url)}" style="color:#0f5240;font-weight:bold">${esc(T.see)}</a></p>`).join('')
    + `<p style="font-size:13px;color:#51646f">${esc(T.note)}</p><p style="font-size:13px;color:#51646f">${esc(T.why)} <a href="${esc(stop)}" style="color:#51646f">${esc(T.stop)}</a></p></div>`;
  return payload({
    from:{email:ALLOWED_SENDER, name:'WhichPadel'}, to, replyTo:{email:REPLY_TO, name:'WhichPadel'}, subject, text, html,
    headers:{'List-Unsubscribe':`<${stop}>`, 'List-Unsubscribe-Post':'List-Unsubscribe=One-Click'},
  });
}

// ALERTS_MODE: off | dry (work everything out, email nobody) | owner (email only the WhichPadel inbox's own account) | all.
export const modeOf = m=>['off','dry','owner','all'].includes(m)?m:'off';

const day = n=>new Date(n).toISOString().slice(0,10);

/** deps: {db, send(payload), prices:{r,sh}, cat, shops, rates, mode, now} */
export async function runAlerts({db, send, prices, cat, shops, rates, mode, now=Date.now()}){
  const out = {alerts:0, priced:0, due:0, sent:0, failed:0, odd:0, note:''};
  const at = new Date(now).toISOString();
  const byProduct = {};
  for(const [key,c] of Object.entries(cat||{})) byProduct[c.k+':'+c.s] = {key, name:[c.b,c.m,c.y].filter(Boolean).join(' ')};
  const {results} = await db.prepare(`SELECT a.user_id, a.kind, a.slug, a.region, a.lang, a.base, a.sent_price, a.checked, u.email, u.unsub
    FROM price_alerts a JOIN users u ON u.id=a.user_id JOIN saved s ON s.user_id=a.user_id AND s.kind=a.kind AND s.slug=a.slug AND s.alert=1
    ORDER BY a.user_id`).all();
  out.alerts = results.length;
  const users = new Map(), writes = [];
  const upd = (sql, a, ...v)=>writes.push(db.prepare(`UPDATE price_alerts SET ${sql} WHERE user_id=? AND kind=? AND slug=?`).bind(...v, a.user_id, a.kind, a.slug));
  for(const a of results){
    const p = byProduct[a.kind+':'+a.slug]; if(!p) continue;
    const e = ((a.kind==='r'?prices.r:prices.sh)||{})[p.key]; if(!e) continue;
    const list = (Array.isArray(e.o)&&e.o.length?e.o:[e]).filter(o=>!o.t||o.t>=day(now-FRESH_DAYS*864e5));
    const o = bestOffer(list, a.region, shops, rates); if(!o||o.s===0) continue; // nothing they could buy today
    out.priced++;
    const d = decide(a, o.v);
    if(d.base) upd('base=?, checked=1', a, d.base);
    else if(!a.checked) upd('checked=1', a);
    if(d.rearm) upd('sent_price=NULL, sent_at=NULL', a);
    if(d.odd) out.odd++;
    if(!d.send) continue;
    out.due++;
    if(!users.has(a.user_id)) users.set(a.user_id, {email:a.email, token:a.unsub, lang:a.lang, items:[]});
    users.get(a.user_id).items.push({kind:a.kind, slug:a.slug, name:p.name, price:o.v, cur:REGION_CUR[a.region]||'EUR', base:a.base, pct:d.pct, shop:(shops[o.d]||{}).name||o.n||o.d, row:a});
  }
  for(let i=0;i<writes.length;i+=50) await db.batch(writes.slice(i,i+50));
  for(const u of users.values()){
    if(mode==='dry'||(mode==='owner'&&u.email!==REPLY_TO)||!u.token) continue;
    if(out.sent+out.failed>=MAX_EMAILS){ out.note='email cap reached'; break; }
    try{
      await send(dropMail({to:u.email, lang:u.lang, items:u.items, token:u.token}));
      out.sent++;
      await db.batch(u.items.map(x=>db.prepare('UPDATE price_alerts SET sent_price=?, sent_at=? WHERE user_id=? AND kind=? AND slug=?').bind(x.price, at, x.row.user_id, x.kind, x.slug)));
    }catch(e){
      out.failed++;
      const code = String(e&&(e.code||e.message)||e).replace(/\S+@\S+/g,'[email]').slice(0,80); // never store an address
      out.note = code;
      if(/DAILY_LIMIT|RATE_LIMIT/.test(code)) break; // the rest stay due and go out tomorrow
    }
  }
  return out;
}

export const RUNS_TABLE = 'CREATE TABLE IF NOT EXISTS alert_runs(at TEXT NOT NULL, mode TEXT NOT NULL, alerts INTEGER NOT NULL, priced INTEGER NOT NULL, due INTEGER NOT NULL, sent INTEGER NOT NULL, failed INTEGER NOT NULL, note TEXT)';
export async function recordRun(db, mode, r, now=Date.now()){
  await db.prepare(RUNS_TABLE).run();
  await db.prepare('INSERT INTO alert_runs(at,mode,alerts,priced,due,sent,failed,note) VALUES(?,?,?,?,?,?,?,?)')
    .bind(new Date(now).toISOString(), mode, r.alerts||0, r.priced||0, r.due||0, r.sent||0, r.failed||0, [r.note, r.odd?`odd:${r.odd}`:''].filter(Boolean).join(' ')||null).run();
}
