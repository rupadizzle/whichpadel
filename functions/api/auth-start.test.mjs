import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost } from './auth/start.js';

function kv(){ const m=new Map(); return {get:async k=>m.has(k)?m.get(k):null, put:async (k,v)=>{m.set(k,v);}}; }
const env=()=>({ACCT:{}, SUBSCRIBERS:kv(), TURNSTILE_SECRET:'x'});
const post=(e,email,ip='1.2.3.4')=>onRequestPost({env:e, request:new Request('https://whichpadel.com/api/auth/start',{method:'POST',headers:{'content-type':'application/json',origin:'https://whichpadel.com','cf-connecting-ip':ip},body:JSON.stringify({email,turnstile:'t'})})});

test('per-recipient limit trips after 3 in the window with a generic 429', async ()=>{
  const real=globalThis.fetch; globalThis.fetch=async()=>new Response('{"success":true}');
  try{
    const e=env();
    for(let i=0;i<3;i++) assert.equal((await post(e,'Same@qa.invalid','10.0.0.'+i)).status, 200);
    const r=await post(e,'same@qa.invalid','10.0.0.9');
    assert.equal(r.status, 429);
    assert.deepEqual(await r.json(), {ok:false});
    assert.equal((await post(e,'other@qa.invalid','10.0.0.9')).status, 200);
  } finally { globalThis.fetch=real; }
});

test('per-IP limit trips after 10 in the window', async ()=>{
  const real=globalThis.fetch; globalThis.fetch=async()=>new Response('{"success":true}');
  try{
    const e=env();
    for(let i=0;i<10;i++) assert.equal((await post(e,'u'+i+'@qa.invalid')).status, 200);
    const r=await post(e,'u10@qa.invalid');
    assert.equal(r.status, 429);
    assert.deepEqual(await r.json(), {ok:false});
  } finally { globalThis.fetch=real; }
});
