// Site feature switches.
// ACCOUNTS: magic-link sign-in and synced saved lists (ACCT D1 and the EMAIL binding). /api/auth/*, /api/saved,
// /api/news and /api/alert return 503 only where ACCT or EMAIL is not bound (EMAIL is production-only).
// When false, sign-in is hidden and price alerts and newsletters go to /api/subscribe (SUBSCRIBERS KV).
export const ACCOUNTS = true;
// BF_PROMO: Black Friday message in the top bar and link in the header menu. Set true again for next season.
export const BF_PROMO = false;
