import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { shopJson, shopJsonUrl } from '../src/worker.js';

const fixture = JSON.parse(fs.readFileSync(new URL('./fixtures/padelmarket.com.json', import.meta.url), 'utf8'));

test('Padel Market Shopify JSON parses the in-stock EUR price', async () => {
  const r = await shopJson(new Response(JSON.stringify(fixture)), 'EUR');
  assert.deepEqual(r, { price: 249.95, currency: 'EUR', inStock: null, method: 'shopify-json' });
});

test('Padel Market Shopify JSON rejects a currency the shop page did not return', async () => {
  const r = await shopJson(new Response(JSON.stringify(fixture)), 'USD');
  assert.equal(r.error, 'currency:EUR');
  const empty = await shopJson(new Response(JSON.stringify({ product: { variants: [{ price: '0.00', price_currency: 'EUR' }] } })), 'EUR');
  assert.equal(empty.error, 'json:noprice');
});

test('Padel Market price fetch uses the es-eu product JSON and leaves other shops unchanged', () => {
  const raw = 'https://padelmarket.com/products/adidas-metalbone-2026-ale-galan-pala';
  assert.equal(shopJsonUrl('padelmarket.com', raw), 'https://padelmarket.com/es-eu/products/adidas-metalbone-2026-ale-galan-pala.json');
  assert.equal(shopJsonUrl('padelmarket.com', 'https://padelmarket.com/es-eu/products/adidas-metalbone-2026-ale-galan-pala'), 'https://padelmarket.com/es-eu/products/adidas-metalbone-2026-ale-galan-pala.json');
  assert.equal(shopJsonUrl('padelmarket.com', raw + '?currency=USD'), 'https://padelmarket.com/es-eu/products/adidas-metalbone-2026-ale-galan-pala.json');
  assert.equal(
    shopJsonUrl('padelmarket.com', 'https://www.padelmarket.com/en-eu/products/foo'),
    'https://www.padelmarket.com/es-eu/products/foo.json',
  );
  assert.equal(
    shopJsonUrl('esprit-padel-shop.com', 'https://esprit-padel-shop.com/en/products/foo?x=1'),
    'https://esprit-padel-shop.com/en/products/foo.json',
  );
});
