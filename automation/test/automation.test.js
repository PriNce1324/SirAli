import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  assertNoDirectAmazonAffiliateLinks,
  buildAmazonProductUrl,
  buildBuyerLandingUrl,
  normalizeAsin
} from '../src/affiliate.js';
import { loadConfig } from '../src/config.js';
import { GumroadAmazonAutomation } from '../src/engine.js';
import {
  parseGumroadPing,
  signGumroadPayload,
  verifyGumroadSignature
} from '../src/gumroad.js';
import { loadCatalog, resolveKitForGumroadSale } from '../src/kits.js';
import { createAutomationServer } from '../src/server.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');

function makeTempEnv(extraEnv = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoncompare-auto-test-'));
  const config = loadConfig({
    dataDir,
    siteRoot: REPO_ROOT,
    env: {
      MAIL_PROVIDER: 'outbox',
      AMAZON_AFFILIATE_TAG: 'topreview0a3e-20',
      ...extraEnv
    }
  });
  const catalog = loadCatalog(REPO_ROOT);
  const engine = new GumroadAmazonAutomation(config, { catalog, enableBackgroundTimer: false });
  return { dataDir, config, catalog, engine };
}

describe('Amazon Associates compliance & link building', () => {
  it('builds valid Amazon affiliate URLs with topreview0a3e-20', () => {
    const url = buildAmazonProductUrl('B09XS7JWHH', 'topreview0a3e-20', 'gr_creator');
    assert.equal(url, 'https://www.amazon.com/dp/B09XS7JWHH?tag=topreview0a3e-20&ascsubtag=gr_creator');
  });

  it('rejects invalid ASINs and blocks direct Amazon affiliate links in email bodies', () => {
    assert.throws(() => normalizeAsin('BAD'), /Invalid Amazon ASIN/);
    assert.throws(
      () => assertNoDirectAmazonAffiliateLinks('Buy now https://www.amazon.com/dp/B09XS7JWHH?tag=topreview0a3e-20', 'test'),
      /Amazon Associates policy guard blocked/
    );
    assert.doesNotThrow(() =>
      assertNoDirectAmazonAffiliateLinks('Open your checklist: https://zoncompare.siraliraza008.workers.dev/kits/thank-you.html?kit=faceless-youtube-creator')
    );
  });

  it('builds safe ZonCompare buyer landing URLs', () => {
    const url = buildBuyerLandingUrl('https://zoncompare.siraliraza008.workers.dev', 'faceless-youtube-creator', {
      product: 'faceless-youtube-ai-cashflow',
      name: 'Alex <script>',
      saleId: 'sale-123'
    });
    assert.ok(url.startsWith('https://zoncompare.siraliraza008.workers.dev/kits/thank-you.html?'));
    assert.ok(!url.includes('<script>'));
    assert.ok(url.includes('tag=') === false);
  });
});

describe('Gumroad webhook parsing & HMAC-SHA256 signature verification', () => {
  it('parses Gumroad x-www-form-urlencoded sale & nested fields', () => {
    const raw = 'sale_id=S123&sale_timestamp=2026-12-24T10%3A00%3A00Z&email=Jane%40Example.com&full_name=Jane+Doe&product_permalink=how-to-earn-money-with-ai&product_name=How+to+Earn+Money+with+AI&price=1500&currency=usd&test=false&url_params[campaign]=youtube';
    const ping = parseGumroadPing(raw);
    assert.equal(ping.saleId, 'S123');
    assert.equal(ping.email, 'jane@example.com');
    assert.equal(ping.fullName, 'Jane Doe');
    assert.equal(ping.priceUsd, 15);
    assert.equal(ping.isSale, true);
    assert.equal(ping.isTest, false);
    assert.equal(ping.urlParams.campaign, 'youtube');
  });

  it('validates HMAC-SHA256 X-Gumroad-Signature and rejects tampered/expired signatures', () => {
    const secret = 'whsec_test_12345';
    const body = 'sale_id=ABC&email=test%40example.com';
    const now = 1774000000;
    const header = signGumroadPayload(body, secret, now);

    assert.equal(verifyGumroadSignature(body, header, secret, 300, now).valid, true);
    assert.equal(verifyGumroadSignature(body + '&tampered=1', header, secret, 300, now).valid, false);
    assert.equal(verifyGumroadSignature(body, header, secret, 300, now + 400).valid, false);
  });
});

describe('Gumroad product -> ZonCompare Gear Kit routing', () => {
  it('matches all 4 live siraliraza.gumroad.com products by product_id and permalink, plus fallback', () => {
    const { config, catalog } = makeTempEnv();

    const mapLeads = resolveKitForGumroadSale(
      { productId: 'ahrcxf', productPermalink: 'mapleadspro', productName: 'MapLeads Pro — Google Maps Lead Extractor' },
      config,
      catalog
    );
    assert.equal(mapLeads.kit.slug, 'mapleads-prospecting-desk');

    const kids = resolveKitForGumroadSale(
      { productId: 'xwkdsr', productPermalink: '100-kids-worksheets', productName: 'Kids Worksheets Pack — English, Maths, Drawing & Scissor Skills (100 Printable Pages)' },
      config,
      catalog
    );
    assert.equal(kids.kit.slug, 'kids-learning-family');

    const yt = resolveKitForGumroadSale(
      { productId: 'lcnbda', productPermalink: 'youtube-automation', productName: 'Faceless YouTube AI Cashflow Playbook' },
      config,
      catalog
    );
    assert.equal(yt.kit.slug, 'faceless-youtube-creator');

    const ai = resolveKitForGumroadSale(
      { productId: 'fxkjdu', productPermalink: 'earnwithai', productName: 'How to Earn Money with AI — Sell Digital Products on 20 Websites (2026 Complete Playbook)' },
      config,
      catalog
    );
    assert.equal(ai.kit.slug, 'ai-workflow-setup');

    const fit = resolveKitForGumroadSale(
      { productPermalink: 'my-home-workout', productName: '30 Day Fitness Workout' },
      config,
      catalog
    );
    assert.equal(fit.kit.slug, 'home-fitness-routine');

    const general = resolveKitForGumroadSale(
      { productPermalink: 'random-planner', productName: 'Daily Journal Template' },
      config,
      catalog
    );
    assert.equal(general.kit.slug, 'home-everyday-starter');
  });
});

describe('Bug fixes: multi-purchase refunds, dispute_won, upload plan, and server security', () => {
  it('does not globally suppress a buyer when one of two sales is refunded, and handles dispute_won without creating a sale', async () => {
    const { engine } = makeTempEnv();

    // Buyer buys Product A (MapLeads Pro) and Product B (Kids Worksheets)
    const p1 = new URLSearchParams({
      sale_id: 'MULTI_SALE_A',
      product_id: 'ahrcxf',
      product_permalink: 'mapleadspro',
      product_name: 'MapLeads Pro',
      email: 'multi@example.com',
      full_name: 'Hina Ali',
      price: '200'
    }).toString();
    const p2 = new URLSearchParams({
      sale_id: 'MULTI_SALE_B',
      product_id: 'xwkdsr',
      product_permalink: '100-kids-worksheets',
      product_name: 'Kids Worksheets Pack',
      email: 'multi@example.com',
      full_name: 'Hina Ali',
      price: '100'
    }).toString();

    await engine.handleGumroadWebhook({ rawBody: p1, headers: {} });
    await engine.handleGumroadWebhook({ rawBody: p2, headers: {} });

    // Refund only MULTI_SALE_A
    const ref = await engine.handleGumroadWebhook({
      rawBody: new URLSearchParams({ resource_name: 'refund', sale_id: 'MULTI_SALE_A', email: 'multi@example.com' }).toString(),
      headers: {}
    });
    assert.equal(ref.body.cancelledPendingEmails, 2); // D2 & D6 for MULTI_SALE_A
    assert.equal(ref.body.buyerGloballySuppressed, false);

    // Buyer still receives D2 for valid non-refunded MULTI_SALE_B!
    const d2 = await engine.runDueEmailQueue(Date.now() + 3 * 86400_000);
    assert.equal(d2.sent.length, 1);
    assert.equal(d2.sent[0].step, 'setup-tip');

    // Dispute on MULTI_SALE_B suppresses buyer, then dispute_won reactivates WITHOUT creating a fake sale
    await engine.handleGumroadWebhook({
      rawBody: new URLSearchParams({ resource_name: 'dispute', sale_id: 'MULTI_SALE_B', email: 'multi@example.com' }).toString(),
      headers: {}
    });
    const salesBefore = engine.store.state.sales.length;
    assert.equal(engine.store.getBuyer('multi@example.com').suppressed, true);

    const won = await engine.handleGumroadWebhook({
      rawBody: new URLSearchParams({ resource_name: 'dispute_won', sale_id: 'MULTI_SALE_B', email: 'multi@example.com' }).toString(),
      headers: {}
    });
    assert.equal(won.body.resource, 'dispute_won');
    assert.equal(won.body.reactivated, true);
    assert.equal(engine.store.state.sales.length, salesBefore);
    assert.equal(engine.store.getBuyer('multi@example.com').suppressed, false);
  });

  it('blocks path traversal, supports click beacon CORS, passes productId in preview, and verifies Gumroad upload plan & ZIPs', async () => {
    const { engine } = makeTempEnv();
    const server = createAutomationServer(engine);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      // Path traversal and secret blocking
      const trav = await fetch(`${baseUrl}/..%2f..%2fetc%2fpasswd`);
      assert.equal(trav.status, 403);
      const secretBlock = await fetch(`${baseUrl}/automation/data/store.json`);
      assert.equal(secretBlock.status, 403);

      // Click beacon CORS + POST
      const opt = await fetch(`${baseUrl}/api/events/click`, { method: 'OPTIONS' });
      assert.equal(opt.status, 204);
      assert.equal(opt.headers.get('access-control-allow-origin'), '*');

      const beacon = await fetch(`${baseUrl}/api/events/click`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ asin: 'B09HM94VDS', kitSlug: 'mapleads-prospecting-desk', gumroadProduct: 'mapleadspro' })
      });
      assert.equal(beacon.status, 200);
      assert.equal(engine.store.state.clicks.length, 1);

      // Preview template respects productId & productPermalink
      const prevRes = await fetch(`${baseUrl}/api/templates/preview?productId=xwkdsr&productPermalink=100-kids-worksheets&productName=Kids+Worksheets+Pack`);
      const prevJson = await prevRes.json();
      assert.equal(prevJson.preview.kitSlug, 'kids-learning-family');
      assert.ok(prevJson.preview.html.includes('Kids Worksheets Pack'));

      // Upload plan & generated Gumroad ZIP deliverables
      const planRes = await fetch(`${baseUrl}/api/gumroad/upload-plan`);
      const planJson = await planRes.json();
      assert.equal(planJson.plan.length, 4);
      for (const item of planJson.plan) {
        assert.ok(item.custom_receipt_text.length <= 500);
        assert.ok(!/amazon\.com\/[^"'<>]*tag=/i.test(item.custom_receipt_text));
        assert.ok(fs.existsSync(item.companionZip), `Missing companion ZIP: ${item.companionZip}`);
      }

      // All 20 products catalog API + compliant live-price endpoint + Gumroad every-product catalogs
      const allCatRes = await fetch(`${baseUrl}/api/catalog/all`);
      const allCatJson = await allCatRes.json();
      assert.equal(allCatJson.ok, true);
      assert.equal(allCatJson.productCount, 18);

      const livePriceRes = await fetch(`${baseUrl}/api/amazon/live-prices?asins=B09XS7JWHH`);
      const livePriceJson = await livePriceRes.json();
      assert.equal(livePriceJson.ok, true);
      assert.equal(livePriceJson.configured, false);

      const catPlanPath = path.join(REPO_ROOT, 'gumroad-products/catalogs/catalogs-upload-plan.json');
      assert.ok(fs.existsSync(catPlanPath), 'Missing gumroad catalog upload plan');
      const catPlan = JSON.parse(fs.readFileSync(catPlanPath, 'utf8'));
      assert.equal(catPlan.catalogs[0].productCount, 20);
      for (const c of catPlan.catalogs) {
        assert.ok(fs.existsSync(path.join(REPO_ROOT, c.zipRelPath)), `Missing catalog ZIP: ${c.zipRelPath}`);
      }
    } finally {
      server.close();
    }
  });
});

describe('Static site compliance verification across all HTML pages', () => {
  it('ensures every Amazon affiliate link across the repo carries topreview0a3e-20 and sponsored nofollow, and zero deprecated images', () => {
    const htmlFiles = [
      'index.html',
      'products/index.html',
      'about.html',
      'contact.html',
      'disclosure.html',
      '404.html',
      'guides/index.html',
      'guides/headphones-comparison.html',
      'guides/laptop-comparison.html',
      'guides/fitness-equipment-comparison.html',
      'kits/index.html',
      'kits/thank-you.html',
      'kits/mapleads-pro-desk.html',
      'kits/kids-learning-family.html',
      'kits/faceless-youtube-creator.html',
      'kits/ai-workflow-setup.html',
      'kits/home-everyday-starter.html',
      'kits/home-fitness-routine.html'
    ];

    for (const rel of htmlFiles) {
      const full = path.join(REPO_ROOT, rel);
      assert.ok(fs.existsSync(full), `Missing HTML file: ${rel}`);
      const content = fs.readFileSync(full, 'utf8');
      assert.ok(!content.includes('images-na.ssl-images-amazon.com'), `${rel} still uses deprecated Amazon image domain`);
      const links = [...content.matchAll(/<a\s+[^>]*href="([^"]*amazon\.com[^"]*)"[^>]*>/gi)];
      for (const match of links) {
        const fullTag = match[0];
        const href = match[1].replace(/&amp;/g, '&');
        assert.ok(href.includes('tag=topreview0a3e-20'), `${rel} Amazon link missing tag: ${href}`);
        assert.ok(/rel="[^"]*sponsored[^"]*nofollow[^"]*"/i.test(fullTag), `${rel} Amazon link missing sponsored nofollow: ${fullTag}`);
      }
    }

    // Verify catalog.json has valid m.media-amazon.com images and all kit pagePaths exist
    const catalog = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'assets/data/catalog.json'), 'utf8'));
    for (const p of catalog.products) {
      assert.ok(p.imageUrl.startsWith('https://m.media-amazon.com/'), `Product ${p.asin} has non-media-amazon image: ${p.imageUrl}`);
    }
    for (const k of catalog.kits) {
      assert.ok(fs.existsSync(path.join(REPO_ROOT, k.pagePath)), `Kit ${k.slug} missing pagePath: ${k.pagePath}`);
    }
  });
});
