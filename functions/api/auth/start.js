// Magic-link sign-in. Sends the link through the EMAIL binding (Cloudflare Email Sending).
import { J, RX, originOk, limited, turnstileOk, readyDb, safeNext, newToken, sha256 } from '../_acct.js';
import { readyAlerts, parseAlert, productName } from '../_alerts.js';
import { CONFIRM } from '../../../src/i18n/alert-mail.js';
const LANG=new Set(['en','es','fr','pt','it','de']);
const MAIL={
 en:['Your WhichPadel sign-in link','Use this link to keep your saved rackets. It expires in 30 minutes.\n\n{url}\n\nIf you did not ask for this, ignore this email.'],
 es:['Tu enlace para entrar en WhichPadel','Usa este enlace para conservar tus palas guardadas. Caduca en 30 minutos.\n\n{url}\n\nSi no lo has pedido, ignora este email.'],
 fr:['Votre lien de connexion WhichPadel','Utilisez ce lien pour conserver vos raquettes enregistrées. Il expire dans 30 minutes.\n\n{url}\n\nSi vous n’êtes pas à l’origine de cette demande, ignorez cet e-mail.'],
 pt:['O seu link para entrar na WhichPadel','Use este link para guardar as suas raquetes. Expira em 30 minutos.\n\n{url}\n\nSe não pediu isto, ignore este email.'],
 it:['Il tuo link di accesso a WhichPadel','Usa questo link per conservare le racchette salvate. Scade tra 30 minuti.\n\n{url}\n\nSe non hai chiesto tu l’accesso, ignora questa email.'],
 de:['Dein WhichPadel-Anmeldelink','Mit diesem Link behältst du deine gespeicherten Schläger. Er gilt 30 Minuten.\n\n{url}\n\nWenn du das nicht warst, ignoriere diese E-Mail.'],
};
function mailHtml(text, link){
 const esc=s=>s.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
 return '<p>'+text.split('{url}').map(esc).join('<a href="'+esc(link)+'">'+esc(link)+'</a>').replace(/\n/g,'<br>')+'</p>';
}
async function sendLink(env, tokenHash, link, lang, alertName){
 if(!env.EMAIL) return 'mail';
 const [subject, body]=alertName?CONFIRM[lang](alertName):(MAIL[lang]||MAIL.en);
 try{
  await env.EMAIL.send({kind:'login',tokenHash,subject,text:body.replace('{url}',link),html:mailHtml(body,link)});
  return 'ok';
 }catch{ return 'send'; }
}
export async function onRequestPost({request,env}){
 if(!env.ACCT) return J({ok:false,err:'soon'},503);
 if(!originOk(request)) return J({ok:false},403);
 if(await limited(request,'auth',env)) return J({ok:false},429);
 if(Number(request.headers.get('content-length')||0)>8192) return J({ok:false},413);
 let b; try{b=await request.json()}catch{return J({ok:false},400)}
 if(b.website) return J({ok:true});
 if(!await turnstileOk(request,env,b.turnstile||b['cf-turnstile-response'])) return J({ok:false},400);
 const email=String(b.email||'').trim().toLowerCase(); if(!RX.test(email)) return J({ok:false},400);
 if(await limited(request,'authto',env,3,600,await sha256(email))) return J({ok:false},429);
 if(email.endsWith('@qa.invalid')) return J({ok:true,dry:true});
 if(!env.EMAIL) return J({ok:false,err:'soon'},503);
 const lang=LANG.has(b.lang)?b.lang:'en';
 // With b.alert the same link also switches on that price alert, once it is clicked (finish.js). Nothing is switched on before that.
 const alert=b.alert?parseAlert(b.alert, lang, request.cf?.country):null; if(b.alert&&!alert) return J({ok:false},400);
 const alertName=alert?await productName(env, request, alert):''; if(alert&&!alertName) return J({ok:false},400);
 await readyDb(env); await readyAlerts(env);
 const now=new Date().toISOString();
 await env.ACCT.prepare('INSERT INTO users(email,created) VALUES(?,?) ON CONFLICT(email) DO NOTHING').bind(email,now).run();
 const user=await env.ACCT.prepare('SELECT id FROM users WHERE email=?').bind(email).first();
 if(!user) return J({ok:false},500);
 const raw=newToken(), hash=await sha256(raw), exp=new Date(Date.now()+30*60*1000).toISOString();
 await env.ACCT.prepare('DELETE FROM login_tokens WHERE user_id=? AND expires<=?').bind(user.id, now).run(); // earlier links stay valid for their 30 minutes, so two alerts set in a row can both be confirmed
 await env.ACCT.prepare('INSERT INTO login_tokens(hash,user_id,expires,alert) VALUES(?,?,?,?)').bind(hash,user.id,exp,alert?JSON.stringify(alert):null).run();
 const link=new URL('/api/auth/finish', request.url);
 link.searchParams.set('t', raw); link.searchParams.set('next', safeNext(b.next));
 const sent=await sendLink(env, hash, link.toString(), lang, alertName);
 if(sent!=='ok'){ await env.ACCT.prepare('DELETE FROM login_tokens WHERE hash=?').bind(hash).run(); return J({ok:false,err:sent}, sent==='mail'?503:502); }
 return J({ok:true});
}
export const onRequest=()=>J({ok:false},405);
