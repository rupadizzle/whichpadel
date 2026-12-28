// Price alerts: storage and checks shared by sign-in, saved list and unsubscribe. The daily check and the emails live in email-send/.
// An alert is a saved product with alert=1 plus one price_alerts row (country, language, the price it was set at).
import { newToken } from './_acct.js';
import { ALERT_LANGS, productPath } from '../../src/i18n/alert-mail.js';

const SLUG=/^[a-z0-9-]{1,80}$/;
// Region codes match src/lib/price.js REGIONS.
export const REGION_CODES=['GB','IE','ES','PT','FR','IT','DE','NL','BE','SE','US','EU','ROW'];
const EU=new Set(['AT','BG','HR','CY','CZ','DK','EE','FI','GR','HU','LV','LT','LU','MT','PL','RO','SK','SI']);

export const ALERT_TABLE='CREATE TABLE IF NOT EXISTS price_alerts(user_id INTEGER NOT NULL, kind TEXT NOT NULL, slug TEXT NOT NULL, region TEXT NOT NULL, lang TEXT NOT NULL, base REAL, checked INTEGER NOT NULL DEFAULT 0, sent_price REAL, sent_at TEXT, created TEXT NOT NULL, PRIMARY KEY(user_id, kind, slug))';

let ready=false;
export async function readyAlerts(env){
 if(ready) return;
 await env.ACCT.prepare(ALERT_TABLE).run();
 for(const q of ['ALTER TABLE users ADD COLUMN unsub TEXT','ALTER TABLE login_tokens ADD COLUMN alert TEXT']){ try{ await env.ACCT.prepare(q).run(); }catch(e){ if(!/duplicate column/i.test(String(e&&e.message||e))) throw e; } }
 ready=true;
}

export function regionOf(region, country){
 if(REGION_CODES.includes(region)) return region;
 const c=String(country||'').toUpperCase();
 return REGION_CODES.includes(c)?c:EU.has(c)?'EU':c?'ROW':'GB';
}
export const langOf=l=>ALERT_LANGS.includes(l)?l:'en';
// The price shown when the alert was set, in the country's currency. A hint only: the daily check ignores it when it is far from the real price.
const priceOf=p=>Number.isFinite(p)&&p>0&&p<100000?Math.round(p*100)/100:null;

// Validated alert request, or null.
export function parseAlert(a, lang, country){
 if(!a||typeof a!=='object') return null;
 if(!['r','s','b','g'].includes(a.t)||typeof a.s!=='string'||!SLUG.test(a.s)) return null;
 return {t:a.t, s:a.s, region:regionOf(a.region, country), lang:langOf(lang), p:priceOf(a.p)};
}

const ENT={'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&#39;':'\''};
// Name from our own product page, never from the request, so nobody can put their own words in an email to someone else. '' = no such product.
export async function productName(env, request, a){
 if(!env.ASSETS) return '';
 try{
  const r=await env.ASSETS.fetch(new Request(new URL(productPath(a.t, a.s, 'en'), request.url)));
  if(r.status!==200) return '';
  const m=(await r.text()).match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
  return m?m[1].replace(/<[^>]+>/g,'').replace(/&(amp|lt|gt|quot|#39);/g,x=>ENT[x]).replace(/\s+/g,' ').trim().slice(0,100):'';
 }catch{ return ''; }
}

// Switches one alert on. Setting it again restarts it from the new price.
export async function putAlert(db, userId, a){
 await db.prepare('UPDATE users SET unsub=? WHERE id=? AND unsub IS NULL').bind(newToken(), userId).run();
 await db.prepare('INSERT INTO price_alerts(user_id,kind,slug,region,lang,base,created) VALUES(?,?,?,?,?,?,?) ON CONFLICT(user_id,kind,slug) DO UPDATE SET region=excluded.region,lang=excluded.lang,base=excluded.base,checked=0,sent_price=NULL,sent_at=NULL')
  .bind(userId, a.t, a.s, a.region, a.lang, a.p, new Date().toISOString()).run();
}

// Drops alert rows whose product is no longer saved with its alert on.
export async function pruneAlerts(db, userId){
 await db.prepare('DELETE FROM price_alerts WHERE user_id=? AND NOT EXISTS (SELECT 1 FROM saved s WHERE s.user_id=price_alerts.user_id AND s.kind=price_alerts.kind AND s.slug=price_alerts.slug AND s.alert=1)').bind(userId).run();
}

// A device's list can add products but never switch alerts on: only the emailed link or the signed-in bell can.
// Otherwise a device that still remembers an old alert would undo an unsubscribe.
export function keepAccountAlerts(items, account){
 const on=new Set((account||[]).filter(x=>x.a).map(x=>x.t+':'+x.s));
 return (items||[]).map(x=>on.has(x.t+':'+x.s)?{t:x.t,s:x.s,a:1}:{t:x.t,s:x.s});
}

export async function stopAlerts(db, token){
 if(typeof token!=='string'||!/^[A-Za-z0-9_-]{40,50}$/.test(token)) return false;
 const u=await db.prepare('SELECT id FROM users WHERE unsub=?').bind(token).first();
 if(!u) return false;
 await db.prepare('DELETE FROM price_alerts WHERE user_id=?').bind(u.id).run();
 await db.prepare('UPDATE saved SET alert=0 WHERE user_id=?').bind(u.id).run();
 return true;
}
export const knownUnsub=async (db, token)=>typeof token==='string'&&/^[A-Za-z0-9_-]{40,50}$/.test(token)&&!!(await db.prepare('SELECT id FROM users WHERE unsub=?').bind(token).first());
