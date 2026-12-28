// Price alerts end to end, local only: set an alert on a phone, open the emailed link, daily check emails a drop, one-click stop.
// Needs `wrangler pages dev` (B) and `wrangler dev --test-scheduled` for email-send (S) sharing one --persist-to folder, with S's log
// in LOG and the Turnstile test secret. Local wrangler writes emails to files and never delivers them.
// node qa/alertsqa.mjs http://127.0.0.1:8788 http://127.0.0.1:8790 <state folder> [slug]
import { chromium } from 'playwright-core'; import fs from 'fs'; import path from 'path'; import { DatabaseSync } from 'node:sqlite';
const [B,S,STATE,SLUG='head-evo-speed-2025']=process.argv.slice(2); const errs=[]; const ok=(c,m)=>{console.log((c?'ok   ':'FAIL ')+m); if(!c) errs.push(m)};
if(!/^http:\/\/127\.0\.0\.1:/.test(B||'')||!STATE) throw new Error('local only: node qa/alertsqa.mjs <pages> <sender> <state folder>');
const CHROME=fs.existsSync('/usr/bin/google-chrome')?'/usr/bin/google-chrome':'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const walk=d=>fs.existsSync(d)?fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(d,e.name)):[path.join(d,e.name)]):[];
const dbFile=()=>walk(STATE).find(f=>f.endsWith('.sqlite')&&/d1/i.test(f)&&(()=>{const d=new DatabaseSync(f,{readOnly:true});try{return !!d.prepare("SELECT 1 FROM sqlite_master WHERE name='price_alerts'").get()}finally{d.close()}})());
const q=(sql,...a)=>{const d=new DatabaseSync(dbFile());try{d.exec('PRAGMA busy_timeout=3000');const s=d.prepare(sql);return /^select/i.test(sql)?s.all(...a):s.run(...a)}finally{d.close()}};
const email='alertsqa-'+Date.now()+'@example.com';
const b=await chromium.launch({executablePath:CHROME,args:['--no-sandbox']}); const ctx=await b.newContext({viewport:{width:390,height:844}});
await ctx.addInitScript(()=>{try{localStorage.wp_ck='0';localStorage.wp_geo_stay='1';localStorage.wp_region=localStorage.wp_region||'ES'}catch(e){}});
const pg=await ctx.newPage(); const url=B+'/rackets/'+SLUG+'/'; let posted=null; pg.on('request',r=>{if(r.url().endsWith('/api/auth/start')) posted=r.postDataJSON()});
await pg.goto(url,{waitUntil:'load'}); await pg.waitForTimeout(1500);
const bar=()=>pg.$eval('#stickycta .sbell',x=>[x.getAttribute('aria-pressed'),x.textContent.trim()].join(' '));
await pg.$eval('#stickycta .sbell',x=>x.click()); await pg.fill('#rk-alert input[type=email]',email); await pg.$eval('#rk-alert form',f=>f.requestSubmit());
await pg.waitForFunction(()=>{const e=document.querySelector('#rk-alert .ok');return e&&!e.hidden&&e.textContent},null,{timeout:15000}).catch(()=>{});
const msg=await pg.$eval('#rk-alert .ok',e=>e.textContent); ok(msg===await pg.$eval('#rk-alert',e=>e.dataset.ok),'form says: '+msg);
ok(posted&&posted.alert&&posted.alert.s===SLUG&&posted.alert.region==='ES'&&posted.alert.p>0,'sends product, country and price '+JSON.stringify(posted&&posted.alert));
{const shown=+(await pg.$eval('#stickycta .sp',e=>e.textContent)).replace(/[^\d]/g,''); ok(Math.round(posted.alert.p)===shown,'price sent is the price shown: '+posted.alert.p+' / '+shown);}
ok((await bar())==='false Alert me','bell is not on before the link is clicked: '+await bar());
ok(q('SELECT COUNT(*) n FROM price_alerts a JOIN users u ON u.id=a.user_id WHERE u.email=?',email)[0].n===0,'nothing stored as an alert yet');
// newest local email that mentions a string: wrangler drops the parts into its temp folder and logs their paths
const TMP=[process.env.TMPDIR,'/tmp','/private/tmp',STATE].filter(Boolean); const t0=Date.now()-60000;
const mail=async(re,ms=8000)=>{for(const end=Date.now()+ms;Date.now()<end;await new Promise(r=>setTimeout(r,300))) for(const root of TMP){const fs1=(()=>{try{return fs.readdirSync(root).filter(x=>/miniflare|email|wrangler/i.test(x)).flatMap(x=>{const p=path.join(root,x);try{return fs.statSync(p).isDirectory()?walk(p):[p]}catch(e){return[]}})}catch(e){return[]}})().filter(f=>/\.(eml|txt)$/.test(f)); for(const f of fs1){let s;try{if(fs.statSync(f).mtimeMs<t0) continue; s=fs.readFileSync(f,'utf8')}catch(e){continue} if(re.test(s)) return s;}} return null;};
const m1=await mail(new RegExp('To: '+email)); ok(!!m1&&/Subject: Confirm your price alert: /.test(m1),'confirmation email names the product: '+((m1||'').match(/Subject: .*/)||['no email found'])[0]);
const link=(m1||'').match(/http:\/\/[^\s"<]*\/api\/auth\/finish\?[^\s"<]*/); if(!link) throw new Error('no link; stopping');
await pg.goto(link[0].replace(/&amp;/g,'&'),{waitUntil:'load'}); await pg.waitForTimeout(1800);
ok(new URL(pg.url()).pathname==='/rackets/'+SLUG+'/','link returns to the product page'); ok((await bar())==='true Alert on','bell is on after the link: '+await bar());
const row=()=>q('SELECT a.*, u.unsub FROM price_alerts a JOIN users u ON u.id=a.user_id WHERE u.email=?',email)[0]; let a=row();
ok(a&&a.region==='ES'&&a.base===posted.alert.p,'alert stored at the price shown on the page: '+(a&&a.base));
const run=async()=>{const n=dbFile()&&q("SELECT COUNT(*) n FROM sqlite_master WHERE name='alert_runs'")[0].n?q('SELECT COUNT(*) n FROM alert_runs')[0].n:0; await fetch(S+'/__scheduled?cron=27+7+*+*+*'); for(let i=0;i<60;i++){await new Promise(r=>setTimeout(r,500)); if(q("SELECT COUNT(*) n FROM sqlite_master WHERE name='alert_runs'")[0].n){const r=q('SELECT * FROM alert_runs ORDER BY at'); if(r.length>n) return r.at(-1);}} throw new Error('daily check did not finish')};
let r=await run(); a=row(); ok(r.priced>=1&&r.sent===0&&a.checked===1,'day 1, no drop: no email '+JSON.stringify(r)); const live=a.base;
q('UPDATE price_alerts SET base=? WHERE slug=?',Math.round(live*1.25),SLUG); // as if the price had been 25% higher when the alert was set
r=await run(); ok(r.sent>=1,'day 2, price is 20% lower: email sent '+JSON.stringify(r)); const m2=await mail(new RegExp('To: '+email+'[\\s\\S]*List-Unsubscribe-Post'));
ok(!!m2,'price-drop email found'); if(m2){console.log(m2.split('--wp_')[0].trim().replace(/^/gm,'     | ')); console.log((m2.split('8bit')[1]||'').split('--wp_')[0].trim().replace(/^/gm,'     | '))}
r=await run(); ok(r.sent===0,'day 3, same price: no second email');
const stop=`${B}/api/unsubscribe?t=${row().unsub}&l=en`; await pg.goto(stop); ok(!!row(),'opening the stop link changes nothing'); await pg.screenshot({path:path.join(STATE,'unsubscribe.png')});
await Promise.all([pg.waitForNavigation(),pg.click('button[type=submit]')]); ok(!row()&&/Price alerts are off/.test(await pg.textContent('h1')),'the button stops every alert');
await pg.goto(url,{waitUntil:'load'}); await pg.waitForTimeout(1800); ok((await bar())==='false Alert me','back on the product page the bell is off: '+await bar());
await b.close(); console.log(errs.length?`ALERTSQA FAIL ${errs.length}`:'ALERTSQA PASS'); process.exit(errs.length?1:0);
