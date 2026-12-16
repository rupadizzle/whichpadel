// Outbound shop link. A real https affiliate template wraps the product URL untouched.
// Every other shop URL gets utm_source=whichpadel and utm_medium=referral.
import { tk } from './money.js';
export const affTemplate = a => typeof a === 'string' && a.startsWith('https://') && a.includes('{url}') ? a : '';
export function goHref(shop, region, url) {
  const q = new URLSearchParams();
  q.set('shop', shop);
  q.set('region', region || '');
  q.set('url', url);
  return '/api/go?' + q.toString();
}
export function shopSn(k, s = {}) {
  const name = s.name && s.name !== k ? s.name : k.replace(/\.(com|net|co\.uk|es|de|fr|it|pt)$/, '');
  return [name, affTemplate(s.affiliate), !!s.go, Array.isArray(s.affRegions) ? s.affRegions : []];
}
export function shopHref(url, affiliate, opts) {
  if (opts && opts.go && opts.shop) return goHref(opts.shop, opts.region || '', url);
  if (affTemplate(affiliate)) return affiliate.replace('{url}', encodeURIComponent(url));
  try {
    const u = new URL(url);
    if (!u.searchParams.has('utm_source')) {
      u.searchParams.set('utm_source', 'whichpadel');
      u.searchParams.set('utm_medium', 'referral');
    }
    return u.toString();
  } catch { return url; }
}
export const shopOpts = (s, d, region) => ({ go: !!(s && s.go), shop: d, region });
const shopAff = (s, region) => !!(s && (affTemplate(s.affiliate) || (Array.isArray(s.affRegions) && s.affRegions.includes(region))));
const shopShown = (s, o, region) => {
  if (!s) return false;
  if ((s.no || []).includes(region)) return false;
  if (region === 'US' && (!(s.delivers || []).includes('US') || !(o.p > 0) || o.c !== 'USD')) return false;
  return true;
};
export function pickAffOffer(offers, shops, region, cur, conv) {
  const ok = [];
  (offers || []).forEach((o, n) => {
    if (!o || !o.u || !o.d) return;
    const s = shops[o.d];
    if (!shopAff(s, region) || !shopShown(s, o, region)) return;
    ok.push({ ...o, i: o.i ?? n });
  });
  const priced = ok.filter(o => o.p > 0);
  const pool = priced.length ? priced : ok;
  pool.sort((a, b) => {
    const av = a.p > 0 ? (a.c === cur ? a.p : conv(a.p, a.c, cur)) : Infinity;
    const bv = b.p > 0 ? (b.c === cur ? b.p : conv(b.p, b.c, cur)) : Infinity;
    return av - bv || a.i - b.i;
  });
  return pool[0] || null;
}
const PPS = 'padelproshop.com';
const PM = 'padelmarket.com';
const regionTracked = (shops, host, region) => {
  const s = shops && shops[host];
  return !!(s && Array.isArray(s.affRegions) && s.affRegions.includes(region));
};
const cheapestOffer = (list, cur, conv) => {
  const priced = list.filter(o => o.p > 0);
  const pool = (priced.length ? priced : list).slice();
  pool.sort((a, b) => {
    const av = a.p > 0 ? (a.c === cur ? a.p : conv(a.p, a.c, cur)) : Infinity;
    const bv = b.p > 0 ? (b.c === cur ? b.p : conv(b.p, b.c, cur)) : Infinity;
    return av - bv || (a.i ?? 0) - (b.i ?? 0);
  });
  return pool[0] || null;
};
export function pickBuyOffer(offers, shops, region, cur, conv, chosen) {
  const list = (offers || []).filter(o => o && o.u && o.d);
  const base = chosen !== undefined ? chosen : pickAffOffer(list, shops, region, cur, conv);
  if (!regionTracked(shops, PPS, region) && regionTracked(shops, PM, region)) {
    const pm = list.find(o => o.d === PM);
    if (pm) return pm;
  }
  if (base) return base;
  if (!regionTracked(shops, PPS, region)) {
    const pps = list.filter(o => o.d === PPS && shopShown(shops[PPS], o, region));
    return cheapestOffer(pps, cur, conv);
  }
  return null;
}
export function buyLabel(buyTpl, check, name, price, cur, disp) {
  if (price > 0) return buyTpl.replace('{s}', name) + ' · ' + tk(price, cur, disp || cur);
  return check + ' · ' + name;
}
