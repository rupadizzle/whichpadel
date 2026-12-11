const SHOPS = new Set(['padelproshop.com', 'padelmarket.com']);
const REGIONS = new Set(['GB','IE','ES','PT','FR','IT','DE','NL','BE','SE','US','EU','ROW']);
const PIN = {
  'padelproshop.com': new Set(['pin.padelproshop.com']),
  'padelmarket.com': new Set(['www.awin1.com']),
};
const DEST = {
  'padelproshop.com': new Set(['padelproshop.com']),
  'padelmarket.com': new Set(['padelmarket.com']),
};
const LOCALE = { IT:'it', FR:'fr', ES:'es', PT:'pt', DE:'de' };
const LOCALISE = new Set(['padelproshop.com']);
const PRODUCT = {
  'padelproshop.com': /^\/(?:(?:[a-z]{2}|en-us)\/)?products\//,
  'padelmarket.com': /^\/(?:(?:en(?:-(?:eu|gb|worldwide))?|es-(?:eu|gb|latam|worldwide)|de-eu|fr-eu|it-eu|pt-eu|sv-eu)\/)?products\//,
};
const MAX_URL = 2000;
const HDR = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' };
const CLICK_TTL = 7776000;
const BOT = /bot|crawl|spider|slurp|mediapartners|preview|fetch|headless|lighthouse|python|curl|wget|httpclient|okhttp|go-http|java\/|axios|node-fetch|scrapy|facebookexternalhit|embedly|quora link|whatsapp|telegram|discord|slack|monitor|pingdom|uptime/i;

export function isBot(ua) {
  return !ua || BOT.test(ua);
}

export function hostOf(u) {
  return u.hostname.replace(/^www\./, '').toLowerCase();
}

export function localeUrl(raw, region) {
  const loc = LOCALE[region];
  const u = new URL(raw);
  if (!loc) return u.toString();
  const path = u.pathname.replace(/^\/(?:[a-z]{2}|en-us)(?=\/)/, '');
  if (!path.startsWith('/products/')) return u.toString();
  u.pathname = '/' + loc + path;
  return u.toString();
}

const CTRL = /[\u0000-\u001f\u007f]/;

export function productUrl(raw, shop, region) {
  if (typeof raw !== 'string' || raw.length > MAX_URL || CTRL.test(raw)) return null;
  let u;
  try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== 'https:') return null;
  if (u.port && u.port !== '443') return null;
  if (u.username || u.password) return null;
  u.hash = "";
  const host = hostOf(u);
  if (!(DEST[shop] || new Set()).has(host)) return null;
  const product = PRODUCT[shop];
  if (!product || !product.test(u.pathname)) return null;
  u.hostname = host;
  u.protocol = 'https:';
  const out = u.toString();
  return LOCALISE.has(shop) ? localeUrl(out, region) : out;
}

export function tracked(template, product, shop) {
  if (typeof template !== 'string' || !template.startsWith('https://') || !template.includes('{url}')) return null;
  let out;
  try { out = new URL(template.replace('{url}', encodeURIComponent(product))); } catch { return null; }
  if (out.protocol !== 'https:') return null;
  if (out.port && out.port !== '443') return null;
  if (out.username || out.password) return null;
  const allow = shop ? PIN[shop] : new Set([...PIN['padelproshop.com'], ...PIN['padelmarket.com']]);
  if (!allow || !allow.has(out.hostname.toLowerCase())) return null;
  return out.toString();
}

export function utm(product) {
  const u = new URL(product);
  if (!u.searchParams.has('utm_source')) {
    u.searchParams.set('utm_source', 'whichpadel');
    u.searchParams.set('utm_medium', 'referral');
  }
  return u.toString();
}

export function resolve({ shop, region, url, template }) {
  if (!SHOPS.has(shop) || !REGIONS.has(region)) return { status: 400 };
  const product = productUrl(url, shop, region);
  if (!product) return { status: 400 };
  const dest = tracked(template, product, shop) || utm(product);
  if (!dest || dest.length > MAX_URL * 2 || CTRL.test(dest)) return { status: 400 };
  return { status: 302, location: dest };
}

export async function countClick(kv, shop, region, now = new Date()) {
  if (!kv) return;
  try {
    const key = 'clicks:' + now.toISOString().slice(0, 10) + ':' + shop + ':' + region;
    const cur = await kv.get(key);
    const n = (parseInt(cur, 10) || 0) + 1;
    await kv.put(key, String(n), { expirationTtl: CLICK_TTL });
  } catch {}
}

export async function onRequestGet(ctx) {
  const request = ctx.request;
  const env = ctx.env;
  const q = new URL(request.url).searchParams;
  const shop = q.get('shop') || '';
  const region = (q.get('region') || '').toUpperCase();
  const url = q.get('url') || '';
  const bot = isBot(request.headers.get('user-agent'));
  let template = null;
  if (!bot && env && env.AFFILIATE) {
    try { template = await env.AFFILIATE.get(shop + ':' + region); } catch {}
  }
  const r = resolve({ shop, region, url, template });
  if (r.status === 400) return new Response('Bad request', { status: 400, headers: HDR });
  if (!bot && env && env.AFFILIATE) {
    const pending = countClick(env.AFFILIATE, shop, region);
    if (typeof ctx.waitUntil === 'function') ctx.waitUntil(pending);
  }
  return new Response(null, { status: 302, headers: { ...HDR, location: r.location } });
}

export const onRequest = () => new Response('Method not allowed', { status: 405, headers: HDR });
