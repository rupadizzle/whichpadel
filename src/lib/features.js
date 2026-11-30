// Site feature switches.
// ACCOUNTS: magic-link sign-in and synced saved lists, backed by the ACCT D1 database and the EMAIL
// (Cloudflare Email Sending) binding. /api/auth/*, /api/saved, /api/news and /api/alert return 503 only
// where ACCT or EMAIL is not bound (EMAIL is production-only). When false, sign-in is hidden and price
// alerts and newsletters go to /api/subscribe (SUBSCRIBERS KV).
export const ACCOUNTS = true;
