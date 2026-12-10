import fs from 'fs';
const S = 'https://whichpadel.com';
const keep = JSON.parse(fs.readFileSync('data/index-set.json', 'utf8'));
const removed = JSON.parse(fs.readFileSync('qa/mc465-removed.json', 'utf8'));
const EXPECT = { rackets: 322, 'best-en': 28, 'best-locales': 135, 'brands-players-compare': 49, shoes: 16, 'core-en': 33, 'core-locales': 149 };
const REDIRECTED = ['/padel-clothing/', '/es/ropa-padel/', '/guides/best-padel-clothing-brands/'];
const errs = [];
const fail = m => errs.push(m);
const fileOf = u => u === '/' ? 'dist/index.html' : 'dist' + (u.endsWith('/') ? u : u + '/') + 'index.html';
const root = fs.readFileSync('dist/sitemap.xml', 'utf8');
if (!root.includes('<sitemapindex')) fail('sitemap.xml is not a sitemap index');
const children = [...root.matchAll(/<loc>https:\/\/whichpadel\.com(\/sitemaps\/[^<]+\.xml)<\/loc>/g)].map(m => m[1]);
if (children.length !== 7) fail('sitemap index has ' + children.length + ' children');
const locs = [];
const byGroup = {};
for (const u of children) {
  const group = u.split('/').pop().replace(/\.xml$/, '');
  const xml = fs.readFileSync('dist' + u, 'utf8');
  const found = [...xml.matchAll(/<loc>https:\/\/whichpadel\.com([^<]*)<\/loc>/g)].map(m => m[1]);
  byGroup[group] = found.length;
  locs.push(...found);
  if (xml.includes('<sitemapindex')) fail(u + ' is a sitemap index');
}
if (locs.length !== 732) fail('sitemap locs ' + locs.length);
const keepSet = new Set(keep);
const locSet = new Set(locs);
const redirects = fs.readFileSync('public/_redirects', 'utf8');
if (keep.length !== 735) fail('index-set ' + keep.length);
if (removed.length !== 697) fail('removal list ' + removed.length);
for (const u of locs) if (!keepSet.has(u)) fail('sitemap url not kept ' + u);
for (const u of keep) {
  if (locSet.has(u)) continue;
  if (!REDIRECTED.includes(u)) fail('kept url missing from sitemap ' + u);
  if (!redirects.includes(u + ' ') && !redirects.includes(u.replace(/\/$/, ' '))) fail('kept url is not a page or a redirect ' + u);
  if (fs.existsSync(fileOf(u))) fail('redirected url also built as a page ' + u);
}
if (locSet.size !== locs.length) fail('duplicate sitemap locs');
for (const [g, n] of Object.entries(EXPECT)) if (byGroup[g] !== n) fail('group ' + g + ' ' + byGroup[g] + ' want ' + n);
const robotsOf = h => (h.match(/<meta name="robots" content="([^"]*)"/) || [])[1] || '';
const canonOf = h => (h.match(/<link rel="canonical" href="([^"]*)"/) || [])[1] || '';
for (const u of keep) {
  if (REDIRECTED.includes(u)) continue;
  const f = fileOf(u);
  if (!fs.existsSync(f)) { fail('missing page ' + u); continue; }
  const h = fs.readFileSync(f, 'utf8');
  const robots = robotsOf(h);
  if (/noindex/i.test(robots)) fail('kept noindex ' + u + ' ' + robots);
  if (canonOf(h) !== S + u) fail('kept canonical ' + u + ' ' + canonOf(h));
}
for (const u of removed) {
  if (keepSet.has(u)) fail('url in both lists ' + u);
  const f = fileOf(u);
  if (!fs.existsSync(f)) { fail('removed page missing ' + u); continue; }
  const h = fs.readFileSync(f, 'utf8');
  if (robotsOf(h) !== 'noindex,follow') fail('removed robots ' + u + ' ' + robotsOf(h));
}
const hrefs = new Map();
for (const u of keep) {
  const h = fs.existsSync(fileOf(u)) ? fs.readFileSync(fileOf(u), 'utf8') : '';
  const set = new Set();
  for (const m of h.matchAll(/<a\b[^>]*?\bhref="([^"]+)"/g)) {
    let p = m[1].split('#')[0].split('?')[0];
    if (p.startsWith(S)) p = p.slice(S.length);
    if (p.startsWith('/')) set.add(p);
  }
  hrefs.set(u, set);
}
const orphans = [];
const racketLocs = fs.existsSync('dist/sitemaps/rackets.xml') ? [...fs.readFileSync('dist/sitemaps/rackets.xml', 'utf8').matchAll(/<loc>https:\/\/whichpadel\.com([^<]*)<\/loc>/g)].map(m => m[1]) : [];
for (const r of racketLocs) {
  let hit = false;
  for (const [page, set] of hrefs) { if (page !== r && set.has(r)) { hit = true; break; } }
  if (!hit) orphans.push(r);
}
if (orphans.length) fail('racket pages with no kept inlink ' + orphans.length + ' ' + orphans.slice(0, 12).join(' '));
console.log('INDEXQA ' + (errs.length ? 'FAIL' : 'PASS') + ' indexed ' + locs.length + ' removed ' + removed.length + ' groups ' + JSON.stringify(byGroup) + (orphans.length ? '' : ' rackets-linked ' + (byGroup.rackets || 0)));
errs.slice(0, 40).forEach(e => console.log(' ', e));
process.exit(errs.length ? 1 : 0);
