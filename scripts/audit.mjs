// CI dependency check: fails on any high or critical advisory except the ones listed below.
// The domutils advisories have no usable fix yet: astro (via svgo/css-select) and postcss-html (via htmlparser2)
// need domutils 3, the fix is in 4, and forcing 4 breaks css-select. Build-time only; nothing ships to visitors.
// Recheck and empty this list once those packages move to domutils 4.
import { execFileSync } from 'node:child_process';

const IGNORE = new Set([
  'GHSA-42h4-gpjh-8xhf', 'GHSA-qx47-vpjg-465w', 'GHSA-f3vc-4w2g-4762',
  'GHSA-5pwf-qwq7-cwxj', 'GHSA-pvqx-4ghw-x6gp', 'GHSA-67qx-9g9r-35qr',
]);

let out;
try { out = execFileSync('npm', ['audit', '--json'], { encoding: 'utf8' }); }
catch (e) { out = e.stdout; } // npm audit exits 1 when it finds anything
const report = JSON.parse(out);
if (!report.vulnerabilities) { console.error('AUDIT FAIL: no report from npm audit', report.error || report); process.exit(1); }

const bad = new Map();
for (const v of Object.values(report.vulnerabilities))
  for (const a of v.via)
    if (typeof a === 'object' && (a.severity === 'high' || a.severity === 'critical') && !IGNORE.has(a.url.split('/').pop()))
      bad.set(a.url, `${a.severity} ${a.name}: ${a.title}`);

if (bad.size) { for (const [url, t] of bad) console.error(t, url); console.error(`AUDIT FAIL: ${bad.size} advisories`); process.exit(1); }
console.log('AUDIT PASS');
