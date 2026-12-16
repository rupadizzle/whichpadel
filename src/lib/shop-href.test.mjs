import assert from 'node:assert/strict';
import { shopHref, affTemplate, goHref, shopSn, shopOpts, pickAffOffer, pickBuyOffer, buyLabel } from './shop-href.js';

const raw = 'https://shop.example/rackets/foo';
const tag = 'utm_source=whichpadel&utm_medium=referral';

assert.equal(shopHref(raw, 'PLACEHOLDER'), `${raw}?${tag}`);
assert.equal(shopHref(raw, ''), `${raw}?${tag}`);
assert.equal(shopHref(`${raw}?size=2`, null), `${raw}?size=2&${tag}`);
assert.equal(shopHref(`${raw}?utm_source=keep&x=1`, 'nope'), `${raw}?utm_source=keep&x=1`);
assert.equal(shopHref(`${raw}#reviews`, undefined), `${raw}?${tag}#reviews`);
assert.equal(shopHref(raw, 'https://clk.example/?u={url}'), 'https://clk.example/?u=' + encodeURIComponent(raw));
assert.equal(shopHref('not a url', ''), 'not a url');
assert.equal(shopHref(raw, 'https://clk.example/no-placeholder'), `${raw}?${tag}`);
assert.equal(affTemplate('PLACEHOLDER'), '');
assert.equal(affTemplate('https://clk.example/no-placeholder'), '');
assert.equal(affTemplate('https://clk.example/?u={url}'), 'https://clk.example/?u={url}');

const go = 'https://padelproshop.com/products/foo';
assert.equal(
  shopHref(go, 'PLACEHOLDER', { go: true, shop: 'padelproshop.com', region: 'IT' }),
  '/api/go?shop=padelproshop.com&region=IT&url=' + encodeURIComponent(go),
);
assert.equal(
  goHref('padelproshop.com', 'FR', go),
  '/api/go?shop=padelproshop.com&region=FR&url=' + encodeURIComponent(go),
);
assert.equal(shopHref(go, 'PLACEHOLDER', { go: false, shop: 'padelproshop.com', region: 'IT' }), `${go}?${tag}`);
assert.deepEqual(shopSn('padelproshop.com', { name: 'Padel Pro Shop', affiliate: 'PLACEHOLDER', go: true, affRegions: ['IT', 'FR', 'ES'] }), ['Padel Pro Shop', '', true, ['IT', 'FR', 'ES']]);
assert.deepEqual(shopSn('mantissport.com', { name: 'Mantis', affiliate: 'https://www.awin1.com/cread.php?awinmid=130947&awinaffid=3131639&ued={url}' }), ['Mantis', 'https://www.awin1.com/cread.php?awinmid=130947&awinaffid=3131639&ued={url}', false, []]);
assert.deepEqual(shopSn('decathlon.co.uk', { name: 'Decathlon UK', affiliate: 'https://www.awin1.com/cread.php?awinmid=26895&awinaffid=3131639&ued={url}' }), ['Decathlon UK', 'https://www.awin1.com/cread.php?awinmid=26895&awinaffid=3131639&ued={url}', false, []]);
assert.deepEqual(shopOpts({ go: true }, 'padelproshop.com', 'ES'), { go: true, shop: 'padelproshop.com', region: 'ES' });
assert.deepEqual(shopOpts({ affiliate: 'PLACEHOLDER' }, 'other.com', 'GB'), { go: false, shop: 'other.com', region: 'GB' });

const conv = (n, from, to) => from === to ? n : n * 0.5;
const shops = {
  'padelproshop.com': { name: 'Padel Pro Shop', affiliate: 'PLACEHOLDER', go: true, affRegions: ['FR', 'ES'], delivers: ['FR', 'ES', 'GB'] },
  'padelmarket.com': { name: 'Padel Market', affiliate: 'PLACEHOLDER', go: true, affRegions: ['FR', 'ES'], delivers: ['FR', 'ES'] },
  'decathlon.co.uk': { name: 'Decathlon UK', affiliate: 'https://clk.example/?u={url}', delivers: ['GB'], no: ['FR', 'ES'] },
  'mantissport.com': { name: 'Mantis', affiliate: 'https://clk.example/m?u={url}', delivers: ['GB'] },
  'other.com': { name: 'Other', affiliate: 'PLACEHOLDER', delivers: ['FR', 'GB'] },
};
const offers = [
  { d: 'other.com', u: 'https://other.com/a', p: 10, c: 'EUR', i: 0 },
  { d: 'padelmarket.com', u: 'https://padelmarket.com/a', i: 1 },
  { d: 'padelproshop.com', u: 'https://padelproshop.com/a', p: 80, c: 'EUR', i: 2 },
  { d: 'padelproshop.com', u: 'https://padelproshop.com/b', p: 70, c: 'EUR', i: 3 },
  { d: 'decathlon.co.uk', u: 'https://decathlon.co.uk/a', p: 40, c: 'GBP', i: 4 },
  { d: 'mantissport.com', u: 'https://mantissport.com/a', p: 100, c: 'GBP', i: 5 },
];
assert.equal(pickAffOffer(offers, shops, 'FR', 'EUR', conv).u, 'https://mantissport.com/a');
assert.equal(pickAffOffer(offers.filter(o => o.d !== 'mantissport.com'), shops, 'FR', 'EUR', conv).u, 'https://padelproshop.com/b');
assert.equal(pickAffOffer(offers, shops, 'GB', 'GBP', conv).u, 'https://decathlon.co.uk/a');
assert.equal(pickAffOffer([{ d: 'padelmarket.com', u: 'https://padelmarket.com/a', i: 0 }, { d: 'padelproshop.com', u: 'https://padelproshop.com/a', i: 1 }], shops, 'ES', 'EUR', conv).u, 'https://padelmarket.com/a');
assert.equal(pickAffOffer(offers, shops, 'GB', 'GBP', conv).d, 'decathlon.co.uk');
assert.equal(pickAffOffer([{ d: 'mantissport.com', u: 'https://mantissport.com/a', p: 50, c: 'GBP', i: 1 }, { d: 'decathlon.co.uk', u: 'https://decathlon.co.uk/a', p: 50, c: 'GBP', i: 0 }], shops, 'GB', 'GBP', conv).u, 'https://decathlon.co.uk/a');
assert.equal(pickAffOffer(offers, shops, 'FR', 'EUR', conv).d !== 'decathlon.co.uk', true);
assert.equal(buyLabel('Buy at {s}', 'Check price', 'Mantis', 40, 'GBP', 'GBP'), 'Buy at Mantis · ⟦m|40|GBP|GBP⟧');
assert.equal(buyLabel('Acheter chez {s}', 'Voir le prix', 'Padel Market', 0, '', 'EUR'), 'Voir le prix · Padel Market');
assert.equal(buyLabel('Buy at {s}', 'Check price', 'Mantis', 100, 'GBP', 'EUR'), 'Buy at Mantis · ⟦m|100|GBP|EUR⟧');
const pps = 'https://padelproshop.com/products/foo';
assert.equal(shopHref(pps, 'PLACEHOLDER', shopOpts(shops['padelproshop.com'], 'padelproshop.com', 'FR')), goHref('padelproshop.com', 'FR', pps));

const marketShops = {
  'padelproshop.com': { name: 'Padel Pro Shop', affiliate: 'PLACEHOLDER', go: true, affRegions: ['DE', 'ES', 'FR', 'IT', 'PT'], delivers: ['DE', 'ES', 'FR', 'IT', 'PT', 'GB', 'US', 'EU', 'ROW'] },
  'padelmarket.com': { name: 'Padel Market', affiliate: 'PLACEHOLDER', go: true, affRegions: ['ES', 'PT', 'FR', 'IT', 'DE', 'NL', 'BE', 'IE', 'SE', 'GB', 'US', 'ROW', 'EU'], delivers: ['ES', 'PT', 'FR', 'IT', 'DE', 'NL', 'BE', 'IE', 'SE', 'GB', 'US'] },
};
const pmUrl = 'https://padelmarket.com/products/a';
const ppsUrl = 'https://padelproshop.com/products/a';
const matched = [
  { d: 'padelproshop.com', u: ppsUrl, p: 70, c: 'EUR', i: 0 },
  { d: 'padelmarket.com', u: pmUrl, p: 90, c: 'EUR', i: 1 },
];
const curOf = region => region === 'US' ? 'USD' : region === 'GB' ? 'GBP' : 'EUR';
for (const region of ['GB', 'US', 'ROW', 'EU']) {
  const o = pickBuyOffer(matched, marketShops, region, curOf(region), conv);
  assert.equal(o.d, 'padelmarket.com');
  assert.equal(shopHref(o.u, 'PLACEHOLDER', shopOpts(marketShops[o.d], o.d, region)), goHref('padelmarket.com', region, pmUrl));
}
for (const region of ['ES', 'PT']) {
  const o = pickBuyOffer(matched, marketShops, region, 'EUR', conv);
  assert.equal(o.d, 'padelproshop.com');
  assert.equal(o.u, ppsUrl);
  assert.equal(shopHref(o.u, 'PLACEHOLDER', shopOpts(marketShops[o.d], o.d, region)), goHref('padelproshop.com', region, ppsUrl));
}
const ppsOnly = matched.filter(o => o.d === 'padelproshop.com');
const fallback = pickBuyOffer(ppsOnly, marketShops, 'GB', 'GBP', conv);
assert.equal(fallback.d, 'padelproshop.com');
assert.equal(fallback.u, ppsUrl);
assert.equal(shopHref(fallback.u, 'PLACEHOLDER', shopOpts(marketShops[fallback.d], fallback.d, 'GB')), goHref('padelproshop.com', 'GB', ppsUrl));
const bare = [
  { d: 'padelproshop.com', u: ppsUrl, p: 70, c: 'EUR', i: 0 },
  { d: 'padelmarket.com', u: pmUrl, i: 1 },
];
assert.equal(pickBuyOffer(bare, marketShops, 'US', 'USD', conv).d, 'padelmarket.com');
assert.equal(pickBuyOffer(bare, marketShops, 'GB', 'GBP', conv).u, pmUrl);
assert.equal(pickBuyOffer(matched, marketShops, 'ES', 'EUR', conv, matched[0]).d, 'padelproshop.com');
assert.equal(pickBuyOffer(matched, marketShops, 'PT', 'EUR', conv, matched[0]).u, ppsUrl);
