import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { ALLOWED_SENDER, REPLY_TO, payload, mime, loginPayload } from './src/send.js';

const here = dirname(fileURLToPath(import.meta.url));

test('allowed sender and reply-to are the WhichPadel addresses', ()=>{
  assert.equal(ALLOWED_SENDER, 'noreply@whichpadel.com');
  assert.equal(REPLY_TO, 'hello@whichpadel.com');
});

test('payload builds MIME with Reply-To and rejects other senders', ()=>{
  const p = payload({
    from:{email:ALLOWED_SENDER,name:'WhichPadel'},
    to:'player@example.com',
    subject:'Your WhichPadel sign-in link',
    text:'Use this link\n\nhttps://whichpadel.com/api/auth/finish?t=abc',
    html:'<p>Use this link</p>',
  });
  assert.equal(p.from, ALLOWED_SENDER);
  assert.equal(p.to, 'player@example.com');
  assert.equal(p.replyTo, REPLY_TO);
  assert.match(p.raw, /Reply-To: WhichPadel <hello@whichpadel.com>/);
  assert.match(p.raw, /From: WhichPadel <noreply@whichpadel.com>/);
  assert.match(p.raw, /Subject: Your WhichPadel sign-in link/);
  assert.match(p.raw, /\r\nMessage-ID: <[0-9a-f-]{36}@whichpadel\.com>\r\n/);
  assert.match(p.raw, /\r\nDate: [A-Z][a-z]{2}, \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} GMT\r\n/);
  assert.throws(()=>payload({from:{email:'hello@whichpadel.com'}, to:'a@b.c', subject:'x', text:'y'}), /sender/);
  assert.throws(()=>payload({from:{email:ALLOWED_SENDER}, to:'', subject:'x', text:'y'}), /to/);
});

test('whichpadel-send wrangler keeps workers_dev off, no routes, allowed sender only', ()=>{
  const toml = readFileSync(join(here, 'wrangler.toml'), 'utf8');
  assert.match(toml, /name = "whichpadel-send"/);
  assert.match(toml, /workers_dev = false/);
  assert.doesNotMatch(toml, /workers_dev = true/);
  assert.doesNotMatch(toml, /^\s*routes\s*=/m);
  assert.doesNotMatch(toml, /\[\[routes\]\]/);
  assert.match(toml, /allowed_sender_addresses = \["noreply@whichpadel.com"\]/);
  assert.doesNotMatch(toml, /destination_address/);
  assert.doesNotMatch(toml, /allowed_destination/);
});

test('Pages EMAIL service binding is production-only', ()=>{
  const toml = readFileSync(join(here, '..', 'wrangler.toml'), 'utf8');
  const preview = toml.split('[env.production')[0];
  const prod = toml.includes('[env.production') ? toml.slice(toml.indexOf('[env.production')) : '';
  assert.match(prod, /binding = "EMAIL"/);
  assert.match(prod, /service = "whichpadel-send"/);
  assert.match(prod, /entrypoint = "Sender"/);
  assert.doesNotMatch(preview, /binding = "EMAIL"/);
  assert.match(preview, /preview_database_id = "2dbd9911-d4cd-4d04-8c6f-9f391ceabf96"/);
  assert.match(preview, /id = "aea3c86a469447f7b439a2d171c89cd9"/);
});

const HASH = 'a'.repeat(64);
const NOW = new Date('2026-12-01T10:00:00Z');
function fakeDb(rows){
  const sql = [];
  return {sql, prepare(q){ sql.push(q); return {bind(h){ return {first: async ()=>rows[h]||null}; }}; }};
}
const mail = {kind:'login', tokenHash:HASH, subject:'Your WhichPadel sign-in link', text:'link', html:'<p>link</p>'};

test('login mail goes to the token owner from ACCT, read-only', async ()=>{
  const db = fakeDb({[HASH]:{email:'owner@example.com', expires:'2026-12-01T10:30:00.000Z'}});
  const p = await loginPayload(db, mail, NOW);
  assert.equal(p.to, 'owner@example.com');
  assert.equal(p.from, ALLOWED_SENDER);
  assert.equal(p.replyTo, REPLY_TO);
  assert.ok(db.sql.length===1 && db.sql.every(q=>/^SELECT /.test(q)));
});

test('a caller-supplied to is rejected', async ()=>{
  const db = fakeDb({[HASH]:{email:'owner@example.com', expires:'2026-12-01T10:30:00.000Z'}});
  await assert.rejects(loginPayload(db, {...mail, to:'victim@example.com'}, NOW), /to/);
  await assert.rejects(loginPayload(db, {...mail, to:undefined}, NOW), /to/);
  assert.equal(db.sql.length, 0);
});

test('an expired token is rejected', async ()=>{
  const db = fakeDb({[HASH]:{email:'owner@example.com', expires:'2026-12-01T09:59:59.000Z'}});
  await assert.rejects(loginPayload(db, mail, NOW), /token/);
});

test('a used token is rejected', async ()=>{
  const db = fakeDb({});
  await assert.rejects(loginPayload(db, mail, NOW), /token/);
});

test('other kinds and malformed hashes are rejected', async ()=>{
  const db = fakeDb({[HASH]:{email:'owner@example.com', expires:'2026-12-01T10:30:00.000Z'}});
  await assert.rejects(loginPayload(db, {...mail, kind:'alert'}, NOW), /kind/);
  await assert.rejects(loginPayload(db, {...mail, tokenHash:'nope'}, NOW), /token/);
  await assert.rejects(loginPayload(null, mail, NOW), /db/);
});

test('sender binds prod ACCT, and preview binds the preview ACCT only', ()=>{
  const toml = readFileSync(join(here, 'wrangler.toml'), 'utf8');
  const top = toml.split('[env.')[0];
  const preview = toml.slice(toml.indexOf('[[env.preview.'));
  assert.match(top, /binding = "ACCT"[\s\S]*database_id = "18a6503d-938d-4b46-9c0d-07022fb5ab98"/);
  assert.match(top, /preview_database_id = "2dbd9911-d4cd-4d04-8c6f-9f391ceabf96"/);
  assert.match(preview, /database_id = "2dbd9911-d4cd-4d04-8c6f-9f391ceabf96"/);
  assert.doesNotMatch(preview, /18a6503d/);
});
