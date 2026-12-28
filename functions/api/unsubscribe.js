// Stops all price alerts for one account. The link in each alert email opens a page with a button (GET changes nothing, because mail
// scanners open links). The button, and a mail app's own Unsubscribe (RFC 8058), POST here. The token in the link is the permission.
import { readyDb } from './_acct.js';
import { readyAlerts, stopAlerts, knownUnsub, langOf } from './_alerts.js';
import { UNSUB } from '../../src/i18n/alert-mail.js';

const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function page(lang, h, p, form='', status=200){
 const c=UNSUB[lang], home=lang==='en'?'/':'/'+lang+'/';
 return new Response(`<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(h)} | WhichPadel</title><style>body{margin:0;background:#f1f5f7;color:#0b2a3c;font:16px/1.5 system-ui,-apple-system,'Segoe UI',sans-serif}main{box-sizing:border-box;max-width:28rem;margin:12vh auto 0;padding:24px;background:#fff;border:1px solid #dbe3e8;border-radius:12px}h1{margin:0 0 8px;font-size:1.4rem;line-height:1.2}p{margin:0 0 20px}button{width:100%;min-height:48px;border:0;border-radius:12px;background:#0f5240;color:#fff;font:inherit;font-weight:700;cursor:pointer}a{color:#0f5240}@media(max-width:31rem){main{margin:16px}}</style></head><body><main><h1>${esc(h)}</h1><p>${esc(p)}</p>${form}<p style="margin:20px 0 0"><a href="${home}">${esc(c.home)}</a></p></main></body></html>`,
  {status, headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store','referrer-policy':'no-referrer','x-robots-tag':'noindex','x-frame-options':'DENY'}});
}
export async function onRequest({request,env}){
 const url=new URL(request.url), lang=langOf(url.searchParams.get('l')), t=url.searchParams.get('t')||'', c=UNSUB[lang];
 if(!['GET','HEAD','POST'].includes(request.method)) return new Response(null,{status:405});
 if(!env.ACCT) return page(lang, c.bad, c.badP, '', 503);
 await readyDb(env); await readyAlerts(env);
 if(request.method==='POST') return await stopAlerts(env.ACCT, t)?page(lang, c.done, c.doneP):page(lang, c.bad, c.badP, '', 404);
 if(!await knownUnsub(env.ACCT, t)) return page(lang, c.bad, c.badP, '', 404);
 return page(lang, c.h, c.p, `<form method="post" action="/api/unsubscribe?t=${encodeURIComponent(t)}&amp;l=${lang}"><button type="submit">${esc(c.btn)}</button></form>`);
}
