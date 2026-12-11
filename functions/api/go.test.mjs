import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve, productUrl, tracked, utm, countClick, isBot, onRequestGet, onRequest } from './go.js';

const CHROME = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';

const IT = 'https://pin.padelproshop.com/t/t?a=1952832735&as=2129249905&t=2&tk=1&url={url}';
const FR = 'https://pin.padelproshop.com/t/t?a=2048842705&as=2129250299&t=2&tk=1&url={url}';
const ES = 'https://pin.padelproshop.com/t/t?a=1883995083&as=2129249735&t=2&tk=1&url={url}';
const raw = 'https://padelproshop.com/products/adidas-metalbone-2026';
const itUrl = 'https://padelproshop.com/it/products/adidas-metalbone-2026';
const frUrl = 'https://padelproshop.com/fr/products/adidas-metalbone-2026';
const esUrl = 'https://padelproshop.com/es/products/adidas-metalbone-2026';

function kv(map) {
  return { get: async k => (map[k] ?? null) };
}
function mem(initial) {
  const data = { ...(initial || {}) };
  const puts = [];
  return {
    data,
    puts,
    AFFILIATE: {
      get: async k => (data[k] ?? null),
      put: async (k, v, opts) => { data[k] = v; puts.push({ k, v, opts }); },
    },
  };
}
async function go(qs, env, extra) {
  const ctx = { ...(extra || {}) };
  const ua = Object.prototype.hasOwnProperty.call(ctx, 'ua') ? ctx.ua : CHROME;
  delete ctx.ua;
  const headers = ua == null ? {} : { 'user-agent': ua };
  const res = await onRequestGet({ request: new Request('https://whichpadel.com/api/go?' + qs, { headers }), env: env || {}, ...ctx });
  return { status: res.status, location: res.headers.get('location'), cache: res.headers.get('cache-control'), robots: res.headers.get('x-robots-tag') };
}

test('IT/FR/ES templates 302 to pin.padelproshop.com with locale product URL', () => {
  const it = resolve({ shop: 'padelproshop.com', region: 'IT', url: raw, template: IT });
  assert.equal(it.status, 302);
  const itLoc = new URL(it.location);
  assert.equal(itLoc.hostname, 'pin.padelproshop.com');
  assert.equal(itLoc.searchParams.get('url'), itUrl);
  assert.equal(itLoc.searchParams.get('a'), '1952832735');
  assert.equal(itLoc.searchParams.get('as'), '2129249905');

  const fr = resolve({ shop: 'padelproshop.com', region: 'FR', url: raw, template: FR });
  assert.equal(new URL(fr.location).searchParams.get('url'), frUrl);
  assert.equal(new URL(fr.location).searchParams.get('a'), '2048842705');

  const es = resolve({ shop: 'padelproshop.com', region: 'ES', url: raw, template: ES });
  assert.equal(new URL(es.location).searchParams.get('url'), esUrl);
  assert.equal(new URL(es.location).searchParams.get('a'), '1883995083');
});

test('locale rewrite is idempotent and replaces a wrong locale', () => {
  assert.equal(productUrl(itUrl, 'padelproshop.com', 'IT'), itUrl);
  assert.equal(productUrl('https://padelproshop.com/fr/products/adidas-metalbone-2026', 'padelproshop.com', 'IT'), itUrl);
  assert.equal(productUrl('https://padelproshop.com/en-us/products/adidas-metalbone-2026?currency=USD', 'padelproshop.com', 'IT'), itUrl + '?currency=USD');
  assert.equal(productUrl('https://www.padelproshop.com/products/foo', 'padelproshop.com', 'FR'), 'https://padelproshop.com/fr/products/foo');
});

test('missing KV template falls back to UTM on the locale URL', () => {
  const r = resolve({ shop: 'padelproshop.com', region: 'IT', url: raw, template: null });
  assert.equal(r.status, 302);
  assert.equal(r.location, utm(itUrl));
  const pt = resolve({ shop: 'padelproshop.com', region: 'PT', url: raw, template: null });
  assert.equal(pt.location, 'https://padelproshop.com/pt/products/adidas-metalbone-2026?utm_source=whichpadel&utm_medium=referral');
});

test('unknown shop or region is 400', () => {
  assert.equal(resolve({ shop: 'evil.com', region: 'IT', url: raw, template: IT }).status, 400);
  assert.equal(resolve({ shop: 'padelproshop.com', region: 'XX', url: raw, template: IT }).status, 400);
  assert.equal(resolve({ shop: 'padelproshop.com', region: '', url: raw, template: IT }).status, 400);
  assert.equal(resolve({ shop: 'us.padelproshop.com', region: 'US', url: 'https://us.padelproshop.com/products/x', template: IT }).status, 400);
});

test('open-redirect attempts are rejected', () => {
  const bad = [
    'https://evil.com/products/foo',
    'https://padelproshop.com.evil.com/products/foo',
    'https://pin.padelproshop.com/products/foo',
    'https://us.padelproshop.com/products/foo',
    'http://padelproshop.com/products/foo',
    'javascript:alert(1)',
    '//evil.com',
    '/products/foo',
    'https://evil.com%2f@padelproshop.com/products/foo',
    'https://user:pass@padelproshop.com/products/foo',
    'https://padelproshop.com/not-a-product/foo',
    'https://padelproshop.com:8443/products/foo',
    'https://padelproshop.com/products/foo\nLocation: https://evil.com',
  ];
  for (const url of bad) {
    const r = resolve({ shop: 'padelproshop.com', region: 'IT', url, template: IT });
    assert.equal(r.status, 400, url);
    assert.equal(r.location, undefined, url);
  }
});

test('a malicious KV template never 302s off pin.padelproshop.com', () => {
  const r = resolve({ shop: 'padelproshop.com', region: 'IT', url: raw, template: 'https://evil.com/?u={url}' });
  assert.equal(r.status, 302);
  assert.equal(r.location, utm(itUrl));
  const r2 = resolve({ shop: 'padelproshop.com', region: 'IT', url: raw, template: 'https://pin.padelproshop.com.evil.com/?u={url}' });
  assert.equal(r2.location, utm(itUrl));
  assert.equal(tracked('not-https/{url}', raw), null);
  assert.equal(tracked('https://pin.padelproshop.com/t', raw), null);
});

test('onRequestGet uses KV and refuses non-GET', async () => {
  const env = { AFFILIATE: kv({ 'padelproshop.com:IT': IT }) };
  const ok = await go('shop=padelproshop.com&region=it&url=' + encodeURIComponent(raw), env);
  assert.equal(ok.status, 302);
  assert.equal(ok.cache, 'no-store');
  assert.equal(new URL(ok.location).hostname, 'pin.padelproshop.com');
  assert.equal(new URL(ok.location).searchParams.get('url'), itUrl);

  const miss = await go('shop=padelproshop.com&region=GB&url=' + encodeURIComponent(raw), env);
  assert.equal(miss.status, 302);
  assert.match(miss.location, /utm_source=whichpadel/);
  assert.match(miss.location, /padelproshop\.com\/products\//);

  const bad = await go('shop=evil.com&region=IT&url=' + encodeURIComponent('https://evil.com/'), env);
  assert.equal(bad.status, 400);
  assert.equal(bad.location, null);

  const open = await go('shop=padelproshop.com&region=IT&url=' + encodeURIComponent('https://evil.com/products/x'), env);
  assert.equal(open.status, 400);

  const post = onRequest();
  assert.equal(post.status, 405);
});

test('countClick uses clicks:UTC-day:shop:REGION and increments an integer string', async () => {
  const store = mem();
  const now = new Date('2026-12-08T00:30:00.000Z');
  const key = 'clicks:2026-12-08:padelproshop.com:IT';
  await countClick(store.AFFILIATE, 'padelproshop.com', 'IT', now);
  assert.equal(store.puts.length, 1);
  assert.equal(store.puts[0].k, key);
  assert.equal(store.puts[0].v, '1');
  assert.deepEqual(store.puts[0].opts, { expirationTtl: 7776000 });
  await countClick(store.AFFILIATE, 'padelproshop.com', 'IT', now);
  assert.equal(store.data[key], '2');
  assert.equal(store.puts[1].v, '2');
  assert.equal(store.puts[1].opts.expirationTtl, 7776000);

  const next = mem({ 'clicks:2026-01-01:padelproshop.com:GB': '9' });
  await countClick(next.AFFILIATE, 'padelproshop.com', 'GB', new Date('2026-01-01T00:00:00.000Z'));
  assert.equal(next.data['clicks:2026-01-01:padelproshop.com:GB'], '10');

  const late = mem();
  await countClick(late.AFFILIATE, 'padelproshop.com', 'DE', new Date('2026-12-31T23:59:59.000Z'));
  assert.equal(late.puts[0].k, 'clicks:2026-12-31:padelproshop.com:DE');
  await countClick(null, 'padelproshop.com', 'IT', now);
});

test('onRequestGet counts a 302 only, and does not wait for the write', async () => {
  const day = new Date().toISOString().slice(0, 10);
  const store = mem({ 'padelproshop.com:IT': IT });
  let release;
  const gate = new Promise(r => { release = r; });
  const realGet = store.AFFILIATE.get;
  store.AFFILIATE.get = async k => {
    if (String(k).startsWith('clicks:')) await gate;
    return realGet(k);
  };
  const pending = [];
  const qs = 'shop=padelproshop.com&region=it&url=' + encodeURIComponent(raw);
  const env = { AFFILIATE: store.AFFILIATE };
  const raced = go(qs, env, { waitUntil: p => pending.push(p) });
  let timer;
  const winner = await Promise.race([
    raced.then(res => ({ res })),
    new Promise(r => { timer = setTimeout(() => r({ timeout: true }), 200); }),
  ]);
  clearTimeout(timer);
  if (winner.timeout) release();
  assert.equal(winner.timeout, undefined);
  const ok = winner.res;
  assert.equal(ok.status, 302);
  assert.equal(ok.cache, 'no-store');
  assert.equal(new URL(ok.location).hostname, 'pin.padelproshop.com');
  const key = 'clicks:' + day + ':padelproshop.com:IT';
  assert.equal(store.data[key], undefined);
  assert.equal(pending.length, 1);
  release();
  await Promise.all(pending);
  assert.equal(store.data[key], '1');
  assert.equal(store.puts[0].opts.expirationTtl, 7776000);

  store.data[key] = '41';
  const again = await go(qs, { AFFILIATE: store.AFFILIATE }, { waitUntil: p => pending.push(p) });
  assert.equal(again.status, 302);
  await Promise.all(pending);
  assert.equal(store.data[key], '42');

  const bad = await go('shop=evil.com&region=IT&url=' + encodeURIComponent(raw), { AFFILIATE: store.AFFILIATE }, { waitUntil: p => pending.push(p) });
  assert.equal(bad.status, 400);
  assert.equal(bad.location, null);
  await Promise.all(pending);
  assert.equal(store.data[key], '42');
  assert.equal(store.puts.length, 2);

  assert.equal(onRequest().status, 405);
  assert.equal(store.puts.length, 2);
});

test('a throwing click counter still returns the 302', async () => {
  const pending = [];
  const waitUntil = p => pending.push(p);
  const qs = 'shop=padelproshop.com&region=IT&url=' + encodeURIComponent(raw);
  const getBoom = {
    get: async () => { throw new Error('get failed'); },
    put: async () => { throw new Error('put failed'); },
  };
  const got = await go(qs, { AFFILIATE: getBoom }, { waitUntil });
  assert.equal(got.status, 302);
  assert.match(got.location, /utm_source=whichpadel/);
  assert.equal(got.cache, 'no-store');
  await Promise.all(pending);

  let puts = 0;
  const putBoom = {
    get: async k => (k === 'padelproshop.com:IT' ? IT : '3'),
    put: async () => { puts += 1; throw new Error('put failed'); },
  };
  const pinned = await go(qs, { AFFILIATE: putBoom }, { waitUntil });
  assert.equal(pinned.status, 302);
  assert.equal(new URL(pinned.location).hostname, 'pin.padelproshop.com');
  await Promise.all(pending);
  assert.equal(puts, 1);

  const unhooked = await go(qs, { AFFILIATE: putBoom });
  assert.equal(unhooked.status, 302);
  assert.equal(new URL(unhooked.location).hostname, 'pin.padelproshop.com');
  await new Promise(r => setImmediate(r));
});

const PM = 'https://padelmarket.com/products/adidas-metalbone-2026-ale-galan-pala';
const PM_ES = 'https://padelmarket.com/es-eu/products/adidas-metalbone-2026-ale-galan-pala';
const AWIN = 'https://www.awin1.com/cread.php?awinmid=24562&awinaffid=3131639&ued={url}';

test('Padel Market product URLs are accepted and not locale-rewritten', () => {
  assert.equal(productUrl(PM, 'padelmarket.com', 'ES'), PM);
  assert.equal(productUrl(PM, 'padelmarket.com', 'IT'), PM);
  assert.equal(productUrl(PM_ES, 'padelmarket.com', 'FR'), PM_ES);
  assert.equal(productUrl('https://www.padelmarket.com/en/products/foo', 'padelmarket.com', 'DE'), 'https://padelmarket.com/en/products/foo');
  assert.equal(productUrl('https://padelmarket.com/en-eu/products/foo', 'padelmarket.com', 'PT'), 'https://padelmarket.com/en-eu/products/foo');
  assert.equal(productUrl('https://padelmarket.com/sv-eu/products/foo', 'padelmarket.com', 'SE'), 'https://padelmarket.com/sv-eu/products/foo');
  const r = resolve({ shop: 'padelmarket.com', region: 'ES', url: PM, template: null });
  assert.equal(r.status, 302);
  assert.equal(r.location, utm(PM));
});

test('Padel Market rejects non-product URLs and other hosts', () => {
  for (const url of [
    'https://padelmarket.com/collections/palas',
    'https://padelmarket.com/pages/preguntas-frecuentes',
    'https://padelmarket.com/policies/shipping-policy',
    'https://padelmarket.com/es-eu/collections/palas',
    'https://padelmarket.com/es/products/foo',
    'https://padelmarket.com/it/products/foo',
    'https://evil.com/products/foo',
    'https://padelproshop.com/products/foo',
    'https://www.padelmarket.com.evil.com/products/foo',
    'http://padelmarket.com/products/foo',
  ]) {
    const r = resolve({ shop: 'padelmarket.com', region: 'ES', url, template: AWIN });
    assert.equal(r.status, 400, url);
    assert.equal(r.location, undefined, url);
  }
});

test('Padel Market KV template 302s to www.awin1.com with the encoded product URL', () => {
  const r = resolve({ shop: 'padelmarket.com', region: 'ES', url: PM, template: AWIN });
  assert.equal(r.status, 302);
  const loc = new URL(r.location);
  assert.equal(loc.hostname, 'www.awin1.com');
  assert.equal(loc.protocol, 'https:');
  assert.equal(loc.searchParams.get('awinmid'), '24562');
  assert.equal(loc.searchParams.get('awinaffid'), '3131639');
  assert.equal(loc.searchParams.get('ued'), PM);
  assert.equal(tracked(AWIN, PM_ES), AWIN.replace('{url}', encodeURIComponent(PM_ES)));
});

test('a non-awin template host is rejected for Padel Market', () => {
  assert.equal(tracked('https://evil.com/?u={url}', PM), null);
  assert.equal(tracked('https://www.awin1.com.evil.com/?u={url}', PM), null);
  assert.equal(tracked('https://pin.padelproshop.com/t/t?url={url}', PM, 'padelmarket.com'), null);
  const pinned = resolve({ shop: 'padelmarket.com', region: 'ES', url: PM, template: 'https://pin.padelproshop.com/t/t?url={url}' });
  assert.equal(pinned.location, utm(PM));
  const r = resolve({ shop: 'padelmarket.com', region: 'IT', url: PM, template: 'https://evil.com/?u={url}' });
  assert.equal(r.status, 302);
  assert.equal(r.location, utm(PM));
  assert.equal(new URL(r.location).hostname, 'padelmarket.com');
});

test('isBot flags crawlers and script clients, not mobile browsers', () => {
  assert.equal(isBot('Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'), true);
  assert.equal(isBot('Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)'), true);
  assert.equal(isBot('Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.0; +https://openai.com/gptbot'), true);
  assert.equal(isBot('Mozilla/5.0 (compatible; AhrefsBot/7.0; +http://ahrefs.com/robot/)'), true);
  assert.equal(isBot(''), true);
  assert.equal(isBot(null), true);
  assert.equal(isBot(undefined), true);
  assert.equal(isBot('curl/8.7.1'), true);
  assert.equal(isBot(CHROME), false);
  assert.equal(isBot(SAFARI), false);
});

test('bots get the plain utm URL and do not count a click; browsers are tracked', async () => {
  const day = new Date().toISOString().slice(0, 10);
  const key = 'clicks:' + day + ':padelproshop.com:IT';
  const store = mem({ 'padelproshop.com:IT': IT });
  const qs = 'shop=padelproshop.com&region=it&url=' + encodeURIComponent(raw);
  const pending = [];
  const waitUntil = p => pending.push(p);
  const bot = await go(qs, { AFFILIATE: store.AFFILIATE }, { ua: 'Mozilla/5.0 (compatible; Googlebot/2.1)', waitUntil });
  assert.equal(bot.status, 302);
  assert.equal(bot.location, utm(itUrl));
  assert.equal(bot.robots, 'noindex, nofollow');
  assert.equal(new URL(bot.location).hostname, 'padelproshop.com');
  assert.equal(pending.length, 0);
  assert.equal(store.puts.length, 0);
  assert.equal(store.data[key], undefined);

  const curl = await go(qs, { AFFILIATE: store.AFFILIATE }, { ua: 'curl/8.7.1', waitUntil });
  assert.equal(curl.status, 302);
  assert.equal(curl.location, utm(itUrl));
  assert.equal(curl.robots, 'noindex, nofollow');
  assert.equal(store.puts.length, 0);

  const empty = await go(qs, { AFFILIATE: store.AFFILIATE }, { ua: '', waitUntil });
  assert.equal(empty.status, 302);
  assert.equal(empty.location, utm(itUrl));
  assert.equal(store.puts.length, 0);

  const missing = await go(qs, { AFFILIATE: store.AFFILIATE }, { ua: null, waitUntil });
  assert.equal(missing.status, 302);
  assert.equal(missing.location, utm(itUrl));
  assert.equal(store.puts.length, 0);

  const browser = await go(qs, { AFFILIATE: store.AFFILIATE }, { ua: SAFARI, waitUntil });
  assert.equal(browser.status, 302);
  assert.equal(browser.robots, 'noindex, nofollow');
  assert.equal(new URL(browser.location).hostname, 'pin.padelproshop.com');
  assert.equal(new URL(browser.location).searchParams.get('url'), itUrl);
  assert.equal(pending.length, 1);
  await Promise.all(pending);
  assert.equal(store.data[key], '1');

  const chrome = await go(qs, { AFFILIATE: store.AFFILIATE }, { ua: CHROME, waitUntil });
  assert.equal(chrome.status, 302);
  assert.equal(new URL(chrome.location).hostname, 'pin.padelproshop.com');
  assert.equal(chrome.robots, 'noindex, nofollow');
  await Promise.all(pending);
  assert.equal(store.data[key], '2');

  const bad = await go('shop=evil.com&region=IT&url=' + encodeURIComponent(raw), { AFFILIATE: store.AFFILIATE }, { ua: 'curl/8.7.1', waitUntil });
  assert.equal(bad.status, 400);
  assert.equal(bad.robots, 'noindex, nofollow');
  assert.equal(bad.location, null);
  await Promise.all(pending);
  assert.equal(store.data[key], '2');
  assert.equal(store.puts.length, 2);

  const denied = onRequest();
  assert.equal(denied.status, 405);
  assert.equal(denied.headers.get('x-robots-tag'), 'noindex, nofollow');
  assert.equal(store.puts.length, 2);
});
