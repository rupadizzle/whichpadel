import test from 'node:test';
import assert from 'node:assert/strict';
import { merged } from './_us.js';
import { onRequestGet as deals } from './deals.js';

const offer={p:100,c:'EUR',o:[{d:'a.example',p:100,c:'EUR'}]};
const svc=body=>({fetch:async()=>body?new Response(JSON.stringify(body)):new Response('down',{status:503})});
const ok={updated:'2026-12-25',r:{x:offer}};
const run=(main,us)=>{globalThis.caches={default:{match:async()=>undefined,put:async()=>{}}}; return merged({PRICES:svc(main),US:svc(us)},'PRICES','/api/prices','/api/prices');};

test('complete prices are cached for a day', async()=>{
  const r=await run(ok,{r:{y:offer}});
  assert.equal(r.headers.get('cache-control'),'public, max-age=86400');
  assert.equal(r.headers.get('x-wp-partial'),null);
});
for(const [name,main,us] of [['main Worker down',null,ok],['US Worker down',ok,null],['US snapshot pending',ok,{r:{},pending:true}],['main snapshot pending',{r:{},pending:true},ok]])
  test(`${name}: cached for a minute only`, async()=>{
    const r=await run(main,us);
    assert.equal(r.headers.get('cache-control'),'public, max-age=60');
    assert.equal(r.headers.get('x-wp-partial'),'1');
  });
test('both down: not cached', async()=>{
  assert.equal((await run(null,null)).headers.get('cache-control'),'no-store');
});
test('deals built from partial prices are cached for a minute only', async()=>{
  globalThis.caches={default:{match:async()=>undefined,put:async()=>{}}};
  const real=globalThis.fetch; globalThis.fetch=async()=>new Response('{}');
  try{
    const get=us=>deals({env:{PRICES:svc(ok),SHOES:svc(ok),US:svc(us)},request:new Request('https://whichpadel.com/api/deals')});
    assert.equal((await get(null)).headers.get('cache-control'),'public, max-age=60');
    assert.equal((await get(ok)).headers.get('cache-control'),'public, max-age=3600');
  } finally { globalThis.fetch=real; }
});
