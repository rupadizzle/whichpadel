import { pages, url, LANGS, alternates, BEST_KEYS } from '../i18n/routes.js';
import { allRackets, brandList, players, slugify, bySlug } from './data.js';
import { pickL } from '../i18n/lists.js';
import { SHOE_CHECKED } from './shoes.js';
import { BALL_CHECKED } from './balls.js';
import { BAG_CHECKED } from './bags.js';
import { isIndexed, indexedAlternates } from './indexing.js';

const S = 'https://whichpadel.com';
const LANG_PREFIX = ['es', 'fr', 'pt', 'it', 'de'];
export const SITEMAP_GROUPS = ['rackets', 'best-en', 'best-locales', 'brands-players-compare', 'shoes', 'core-en', 'core-locales'];

const iso = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '') ? s : null;
const newest = rs => {
  const ds = [];
  for (const r of rs || []) { const d = iso(r && r.priceChecked); if (d) ds.push(d); }
  ds.sort();
  return ds.length ? ds[ds.length - 1] : null;
};
const brandBy = new Map(brandList.map(b => [b.slug, b.rackets]));
const playerBy = new Map(players.map(p => [p.slug, p.rackets]));

export function groupOf(pathname) {
  const parts = pathname.split('/').filter(Boolean);
  const lang = LANG_PREFIX.includes(parts[0]) ? parts[0] : 'en';
  if (lang === 'en' && parts[0] === 'rackets' && parts.length === 2 && parts[1] !== 'compare' && parts[1] !== 'year' && parts[1] !== 'page') return 'rackets';
  if (pathname === '/best/' || (lang === 'en' && parts[0] === 'best')) return 'best-en';
  if (lang !== 'en' && ['mejores', 'meilleures', 'melhores', 'migliori', 'beste'].includes(parts[1]) && parts.length === 3) return 'best-locales';
  if (lang === 'en' && parts[0] === 'brands' && parts.length === 2) return 'brands-players-compare';
  if (lang === 'en' && parts[0] === 'players' && parts.length === 2) return 'brands-players-compare';
  if (lang === 'en' && parts[0] === 'compare' && parts.length === 2) return 'brands-players-compare';
  if (pathname === '/shoes/' || (lang === 'en' && parts[0] === 'shoes' && parts.length === 2)) return 'shoes';
  if (lang !== 'en' && ['zapatillas', 'chaussures', 'sapatilhas', 'scarpe', 'schuhe'].includes(parts[1]) && parts.length === 2) return 'shoes';
  return lang === 'en' ? 'core-en' : 'core-locales';
}

function shownBrand(slug) {
  const rated = brandBy.get(slug) || [];
  const more = allRackets.filter(r => slugify(r.brand) === slug && isIndexed(`/rackets/${r.slug}/`) && !rated.some(x => x.slug === r.slug));
  return [...rated, ...more];
}

function dateFor(p, lang) {
  if (p.type === 'racket') return iso(bySlug[p.id]?.priceChecked);
  if (p.type === 'shoe' || p.type === 'shoeList' || p.type === 'shoes' || p.type === 'shoeBrand') return iso(SHOE_CHECKED);
  if (p.type === 'ball' || p.type === 'balls') return iso(BALL_CHECKED);
  if (p.type === 'bag' || p.type === 'bags') return iso(BAG_CHECKED);
  if (p.type === 'best') return newest(pickL(p.id, lang).slice(0, 10));
  if (p.type === 'bestIndex') return newest(BEST_KEYS.slice(0, 4).flatMap(k => pickL(k, lang).slice(0, 3)));
  if (p.type === 'brand') return newest(shownBrand(p.id));
  if (p.type === 'player') return newest(playerBy.get(p.id));
  return null;
}

let cached = null;
export function sitemapEntries() {
  if (cached) return cached;
  const out = [];
  const seen = new Set();
  for (const p of pages()) {
    if (p.type === 'saved') continue;
    for (const lang of LANGS) {
      const loc = url(p.type, lang, p.id);
      if (!loc || !isIndexed(loc) || seen.has(loc)) continue;
      seen.add(loc);
      out.push({ loc, group: groupOf(loc), lastmod: dateFor(p, lang), alternates: indexedAlternates(alternates(loc)) });
    }
  }
  cached = out;
  return out;
}

function hreflang(e) {
  const a = e.alternates;
  if (!a || Object.keys(a).length < 2) return '';
  return Object.entries(a).map(([l, h]) => `<xhtml:link rel="alternate" hreflang="${l}" href="${S}${h}"/>`).join('') + `<xhtml:link rel="alternate" hreflang="x-default" href="${S}${a.en || e.loc}"/>`;
}

export function renderGroup(group) {
  const urls = sitemapEntries().filter(e => e.group === group);
  const body = urls.map(e => `<url><loc>${S}${e.loc}</loc>${e.lastmod ? `<lastmod>${e.lastmod}</lastmod>` : ''}${hreflang(e)}</url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${body}\n</urlset>\n`;
}

export function renderIndex() {
  const body = SITEMAP_GROUPS.map(g => `<sitemap><loc>${S}/sitemaps/${g}.xml</loc></sitemap>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</sitemapindex>\n`;
}
