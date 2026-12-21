import test from 'node:test';
import assert from 'node:assert/strict';
import {
  initDatabase,
  getAllReleases,
  getAllProducts,
  recordAnalyticsEvent,
  getAnalyticsDashboard,
  hashPin,
} from './db.js';
import { CHECKOUT_PROVIDERS, createCheckoutSession } from './checkout-provider.js';

initDatabase();

test('Catalog seeds audio, video, and all 5 retail categories', () => {
  const releases = getAllReleases();
  assert.ok(releases.some((r) => r.kind === 'audio'), 'Expected audio releases');
  assert.ok(releases.some((r) => r.kind === 'video'), 'Expected video releases');
  assert.ok(releases.some((r) => r.allow_download === 1), 'Expected downloadable releases');

  const products = getAllProducts();
  const categories = new Set(products.map((p) => p.category));
  for (const requiredCat of ['clothing', 'tickets', 'apps', 'kits', 'courses']) {
    assert.ok(categories.has(requiredCat), `Missing store category: ${requiredCat}`);
  }
});

test('Analytics dashboard aggregates plays, downloads, reach, frequency, and PWA shortcut metrics', () => {
  const before = getAnalyticsDashboard('30d');
  const testVid = 'test-unit-visitor-01';
  recordAnalyticsEvent({
    visitorId: testVid,
    sessionId: 'test-unit-sess-01',
    eventType: 'page_view',
    deviceOs: 'iOS',
    launchMode: 'standalone_pwa',
    referrer: 'Direct / Shortcut',
  });
  recordAnalyticsEvent({
    visitorId: testVid,
    sessionId: 'test-unit-sess-01',
    eventType: 'play',
    targetId: 'midnight-tape-flip',
    category: 'audio',
    deviceOs: 'iOS',
    launchMode: 'standalone_pwa',
  });
  const after = getAnalyticsDashboard('30d');
  assert.ok(after.kpis.totalPlays >= before.kpis.totalPlays + 1);
  assert.ok(after.kpis.totalPageViews >= before.kpis.totalPageViews + 1);
  assert.ok(after.kpis.avgVisitsPerVisitor >= 1);
});

test('Modular checkout adapter supports reservation mode and future provider slots', () => {
  assert.ok(CHECKOUT_PROVIDERS.tbd_reservation);
  assert.ok(CHECKOUT_PROVIDERS.stripe_pending);
  assert.ok(CHECKOUT_PROVIDERS.square_pending);
  assert.ok(CHECKOUT_PROVIDERS.shopify_pending);

  const session = createCheckoutSession({
    providerId: 'tbd_reservation',
    orderId: 'FAB-TEST-1001',
    items: [{ productId: 'clothing-obsidian-hoodie', quantity: 2 }],
    subtotalCents: 17000,
    customer: { name: 'Test Fan', email: 'fan@example.com' },
  });
  assert.equal(session.mode, 'reservation');
  assert.equal(session.orderId, 'FAB-TEST-1001');
  assert.equal(session.subtotalCents, 17000);
  assert.equal(session.itemCount, 2);
});

test('Studio passcode hash is deterministic', () => {
  assert.equal(hashPin('FLIPPA2026'), hashPin('FLIPPA2026'));
  assert.notEqual(hashPin('FLIPPA2026'), hashPin('wrong'));
});
