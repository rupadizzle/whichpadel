import { WorkerEntrypoint } from 'cloudflare:workers';
import { EmailMessage } from 'cloudflare:email';
import { loginPayload } from './send.js';
import { runAlerts, recordRun, modeOf, SITE } from './alerts.js';
import { mergeBody } from '../../functions/api/_us.js';
import { ALERT_TABLE } from '../../functions/api/_alerts.js';
import shopsRaw from '../../data/shops.json';
import fx from '../../data/fx.json';

const mail = env => p => env.MAIL.send(new EmailMessage(p.from, p.to, p.raw));

export class Sender extends WorkerEntrypoint {
  async send(input){
    const p = await loginPayload(this.env.ACCT, input);
    await mail(this.env)(p);
    return 'ok';
  }
}

async function dailyAlerts(env){
  const mode = modeOf(env.ALERTS_MODE), db = env.ACCT;
  if(mode==='off') return;
  let r;
  try{
    await db.prepare(ALERT_TABLE).run();
    const n = await db.prepare('SELECT COUNT(*) AS n FROM price_alerts').first();
    if(!n || !n.n) r = {note:'no alerts'};
    else{
      const [a, b, cat] = await Promise.all([
        mergeBody(env, 'PRICES', '/api/prices', '/api/prices'),
        mergeBody(env, 'SHOES', '/api/prices', '/api/shoe-prices'),
        fetch(SITE+'/deals-cat.json').then(x=>x.ok?x.json():null).catch(()=>null),
      ]);
      if(!cat || !Object.keys(a.out.r).length) r = {alerts:n.n, note:'prices or catalogue unavailable'};
      else r = await runAlerts({db, send:mail(env), prices:{r:a.out.r, sh:b.out.r}, cat, shops:shopsRaw.shops, rates:fx.rates, mode});
    }
  }catch(e){ r = {note:'error: '+String(e&&e.message||e).replace(/\S+@\S+/g,'[email]').slice(0,120)}; }
  console.log('alerts', mode, JSON.stringify(r)); // counts only
  await recordRun(db, mode, r);
}

export default {
  async fetch(){
    return new Response(null, {status:404});
  },
  async scheduled(ev, env, ctx){
    ctx.waitUntil(dailyAlerts(env));
  }
};
