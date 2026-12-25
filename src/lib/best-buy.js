import LIVE from '../../data/live-prices.json';
import SOURCES from '../../data/source-urls.json';
import { offersOf, SHOPS, shopHref, shopOpts, affTemplate, conv, REGIONS } from './price.js';
import { pickBuyOffer, buyLabel } from './shop-href.js';

const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };

export function cardOffers(r) {
  const live = LIVE.r && LIVE.r[r.slug];
  const raw = Array.isArray(live) && live.length
    ? live.filter(o => o && o.p > 0 && typeof o.u === 'string' && o.u.startsWith('https://'))
    : offersOf(r);
  // An out-of-stock price is never quoted: with p 0 the shop only wins when nothing priced is left.
  const inStock = raw.some(o => o.s !== 0);
  const out = raw.map((o, i) => ({ d: o.d, u: o.u, p: inStock && o.s === 0 ? 0 : o.p, c: o.c, i }));
  const have = new Set((Array.isArray(live) && live.length ? live : raw).map(o => o.d));
  const urls = SOURCES.rackets && SOURCES.rackets[r.slug];
  if (!Array.isArray(urls)) return out;
  for (const rawUrl of urls) {
    const host = hostOf(rawUrl);
    if (host !== 'padelmarket.com' || have.has(host)) continue;
    const shop = SHOPS[host];
    if (!shop || !shop.go) continue;
    out.push({ d: host, u: rawUrl, p: 0, c: '', i: out.length });
    have.add(host);
  }
  return out;
}

export function affMeta() {
  const out = {};
  for (const [d, s] of Object.entries(SHOPS)) {
    const a = affTemplate(s.affiliate);
    const ar = Array.isArray(s.affRegions) ? s.affRegions : [];
    if (!a && !ar.length) continue;
    out[d] = {
      a, go: !!s.go, ar, n: s.no || [], y: s.delivers || [],
      nm: s.name && s.name !== d ? s.name : d.replace(/\.(com|net|co\.uk|es|de|fr|it|pt)$/, ''),
    };
  }
  return out;
}

const affCapable = d => {
  const s = SHOPS[d];
  return !!(s && (affTemplate(s.affiliate) || (Array.isArray(s.affRegions) && s.affRegions.length)));
};

export function bestCardBuy(r, region, lang, buyTpl, check) {
  const offers = cardOffers(r);
  const cur = REGIONS[region]?.[2] || 'EUR';
  const o = pickBuyOffer(offers, SHOPS, region, cur, conv);
  if (!o) return null;
  const s = SHOPS[o.d] || {};
  const name = s.name && s.name !== o.d ? s.name : o.d;
  return {
    href: shopHref(o.u, s.affiliate, shopOpts(s, o.d, region)),
    label: buyLabel(buyTpl, check, name, o.p, o.c, cur),
    offers: offers.filter(x => affCapable(x.d)).map(x => ({ d: x.d, u: x.u, p: x.p > 0 ? x.p : 0, c: x.c || '', i: x.i })),
  };
}
