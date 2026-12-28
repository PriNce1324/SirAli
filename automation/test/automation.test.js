import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { execFileSync } from 'node:child_process';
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
import { getDailyStatus, runDailyPublish, selectNextProducts } from '../src/daily-publisher.js';
import { normalizeProduct, parseCsv, readInboxPool, signAwsV4 } from '../src/product-sources.js';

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
      'products/daily.html',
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
      'kits/home-fitness-routine.html',
      'links/index.html'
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

  it('keeps Amazon affiliate deep links out of every downloadable Gumroad deliverable', () => {
    // Amazon Associates Promotional Limitations: Special Links may not appear in
    // ebooks, PDFs or other downloaded material. Deliverables must route buyers
    // to ZonCompare pages, where the tagged link lives.
    const deliverRoot = path.join(REPO_ROOT, 'gumroad-products');
    assert.ok(fs.existsSync(deliverRoot), 'gumroad-products directory missing');

    const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      return entry.isDirectory() ? walk(full) : [full];
    });

    const offenderPattern = /https?:\/\/(?:www\.)?amazon\.[a-z.]+\/[^\s"'<>)]*[?&](?:amp;)?tag=/i;
    let scannedZips = 0;

    for (const file of walk(deliverRoot)) {
      let content = '';
      if (/\.zip$/i.test(file)) {
        try {
          content = execFileSync('unzip', ['-p', file], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
          scannedZips += 1;
        } catch {
          continue; // unzip unavailable in this environment
        }
      } else if (/\.(html|md|txt|csv|json)$/i.test(file)) {
        content = fs.readFileSync(file, 'utf8');
      } else {
        continue;
      }
      assert.ok(
        !offenderPattern.test(content),
        `Downloadable deliverable must not contain an Amazon Special Link: ${path.relative(REPO_ROOT, file)}`
      );
    }

    assert.ok(scannedZips >= 1, 'expected at least one built Gumroad ZIP to be scanned');
  });
});

describe('Daily 30 publisher (ZonCompare + Gumroad)', () => {
  function makeDailySiteRoot() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zoncompare-daily-'));
    fs.mkdirSync(path.join(root, 'assets', 'data'), { recursive: true });
    fs.copyFileSync(path.join(REPO_ROOT, 'assets', 'data', 'catalog.json'), path.join(root, 'assets', 'data', 'catalog.json'));
    fs.mkdirSync(path.join(root, 'automation', 'queue', 'inbox'), { recursive: true });
    return root;
  }

  function dailyConfig(siteRoot, extraEnv = {}) {
    return loadConfig({
      siteRoot,
      dataDir: path.join(siteRoot, 'data'),
      env: {
        MAIL_PROVIDER: 'outbox',
        AMAZON_AFFILIATE_TAG: 'topreview0a3e-20',
        SITE_BASE_URL: 'https://zoncompare.example.test',
        ...extraEnv
      }
    });
  }

  const catalog = loadCatalog(REPO_ROOT);
  const quietLogger = { log() {} };

  it('selects only unpublished, deduplicated products up to the daily limit', () => {
    const products = [
      { asin: 'AAAAAAAAAA' },
      { asin: 'AAAAAAAAAA' },
      { asin: 'BBBBBBBBBB' },
      { asin: 'CCCCCCCCCC' }
    ];
    const state = { publishedAsins: { BBBBBBBBBB: { date: '2026-01-01' } }, batches: [] };
    const picked = selectNextProducts(products, state, 5);
    assert.deepEqual(picked.map((p) => p.asin), ['AAAAAAAAAA', 'CCCCCCCCCC']);
    assert.equal(selectNextProducts(products, state, 1).length, 1);
  });

  it('publishes a ZonCompare shard + Gumroad bundle with ZonCompare-only links (no raw Amazon affiliate URLs)', async () => {
    const siteRoot = makeDailySiteRoot();
    const config = dailyConfig(siteRoot);
    const report = await runDailyPublish({
      config,
      catalog,
      date: '2026-03-01',
      limit: 30,
      includeRemote: false,
      logger: quietLogger
    });

    assert.equal(report.ok, true);
    assert.equal(report.published, 20, 'all 18 catalog products + 2 guide extras should publish');
    assert.equal(report.shortfall, 10);
    assert.ok(report.warnings.some((w) => /Only 20\/30/.test(w)), 'should warn when sources cannot fill 30');

    const shardPath = path.join(siteRoot, 'assets/data/daily/2026-03-01.json');
    assert.ok(fs.existsSync(shardPath), 'dated shard must exist');
    const shard = JSON.parse(fs.readFileSync(shardPath, 'utf8'));
    assert.equal(shard.products.length, 20);
    assert.ok(shard.products.every((p) => /^[A-Z0-9]{10}$/.test(p.asin)));
    assert.ok(shard.products.every((p) => p.amazonUrl.includes('tag=topreview0a3e-20')));

    const indexPath = path.join(siteRoot, 'assets/data/daily-index.json');
    const index = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
    assert.equal(index.batches[0].date, '2026-03-01');
    assert.equal(index.totalProducts, 20);

    const zipPath = path.join(siteRoot, report.bundleZip);
    assert.ok(fs.existsSync(zipPath), 'Gumroad bundle ZIP must exist');
    const extracted = execFileSync('unzip', ['-p', zipPath, 'index.html'], { encoding: 'utf8' });
    assert.ok(!/amazon\.com\/[^"'<>]*tag=/i.test(extracted), 'Gumroad bundle must not contain raw Amazon affiliate URLs');
    assert.ok(extracted.includes('/products/daily.html#'), 'Gumroad bundle must deep-link to ZonCompare product cards');

    const md = execFileSync('unzip', ['-p', zipPath, 'catalog.md'], { encoding: 'utf8' });
    assert.ok(!/amazon\.com\/[^"'<>]*tag=/i.test(md), 'Gumroad markdown must not contain raw Amazon affiliate URLs');

    const state = JSON.parse(fs.readFileSync(path.join(siteRoot, 'automation/state/daily-publish.json'), 'utf8'));
    assert.equal(Object.keys(state.publishedAsins).length, 20);
  });

  it('never re-publishes the same ASIN on a later day', async () => {
    const siteRoot = makeDailySiteRoot();
    const config = dailyConfig(siteRoot);
    await runDailyPublish({ config, catalog, date: '2026-03-01', limit: 30, includeRemote: false, logger: quietLogger });
    const second = await runDailyPublish({ config, catalog, date: '2026-03-02', limit: 30, includeRemote: false, logger: quietLogger });
    assert.equal(second.published, 0);
    assert.ok(second.warnings.some((w) => /No unpublished products/.test(w)));
  });

  it('pulls new products from the inbox CSV and archives the file', async () => {
    const siteRoot = makeDailySiteRoot();
    const config = dailyConfig(siteRoot);
    const inbox = path.join(siteRoot, 'automation/queue/inbox');
    fs.writeFileSync(
      path.join(inbox, 'batch.csv'),
      'asin,name,category,imageUrl,buyingNote,whyPair\n' +
        'B0TESTROW1,Test Espresso Tamper,Home & kitchen,https://m.media-amazon.com/images/I/x.jpg,Check handle material.,Tampers espresso cleanly.\n' +
        'B0TESTROW2,Test Desk Lamp,Work & tech,,Verify plug type.,Bright task lighting.\n' +
        'not-an-asin,Broken Row,Home & kitchen,,,\n',
      'utf8'
    );

    const report = await runDailyPublish({
      config,
      catalog: { products: [], extraProducts: [], disclosureLine: 'As an Amazon Associate I earn from qualifying purchases.' },
      date: '2026-03-03',
      limit: 30,
      includeRemote: false,
      archiveInbox: true,
      logger: quietLogger
    });

    assert.equal(report.published, 2, 'invalid ASIN rows must be skipped');
    assert.deepEqual(report.products.map((p) => p.asin).sort(), ['B0TESTROW1', 'B0TESTROW2']);
    assert.ok(!fs.existsSync(path.join(inbox, 'batch.csv')), 'inbox file must be archived after publishing');
    assert.ok(fs.existsSync(path.join(siteRoot, 'automation/queue/processed/2026-03-03-batch.csv')));
  });

  it('uploads a daily Gumroad product with a compliant ZonCompare receipt when --apply is used', async () => {
    const siteRoot = makeDailySiteRoot();
    const config = dailyConfig(siteRoot, { GUMROAD_ACCESS_TOKEN: 'test-token' });
    const calls = { created: [], uploaded: [], updated: [] };
    const fakeClient = {
      async listProducts() {
        return { products: [] };
      },
      async createProduct(payload) {
        calls.created.push(payload);
        return { product: { id: 'gum-test-1', name: payload.name, permalink: payload.customPermalink } };
      },
      async uploadLocalFile(file) {
        calls.uploaded.push(file);
        return { filename: path.basename(file), fileUrl: 'https://files.gumroad.com/test.zip', size: 1234 };
      },
      async updateProduct(productId, fields) {
        calls.updated.push({ productId, fields });
        return { success: true };
      }
    };

    const report = await runDailyPublish({
      config,
      catalog,
      date: '2026-03-04',
      limit: 30,
      apply: true,
      includeRemote: false,
      gumroadClient: fakeClient,
      logger: quietLogger
    });

    assert.equal(calls.created.length, 1, 'one daily Gumroad bundle should be created');
    const created = calls.created[0];
    assert.equal(created.customPermalink, 'daily-30-2026-03-04');
    assert.equal(created.priceCents, 100);
    assert.equal(created.customizablePrice, true);
    assert.ok(!/amazon\.com\/[^"'<>]*tag=/i.test(created.description), 'Gumroad description must not carry raw affiliate URLs');
    assert.equal(calls.uploaded.length, 1);
    assert.equal(calls.updated.length, 1);

    const receipt = calls.updated[0].fields.customReceiptText;
    assert.ok(receipt.length <= 500);
    assert.ok(!/amazon\.com\/[^"'<>]*tag=/i.test(receipt), 'receipt must not contain raw Amazon affiliate links');
    assert.ok(receipt.includes('/products/daily.html#daily-30-2026-03-04'), 'receipt must link back to the ZonCompare batch');
    assert.equal(report.gumroadUrl, 'https://siraliraza.gumroad.com/l/daily-30-2026-03-04');

    const index = JSON.parse(fs.readFileSync(path.join(siteRoot, 'assets/data/daily-index.json'), 'utf8'));
    assert.equal(index.batches[0].gumroadUrl, report.gumroadUrl);
  });

  it('reports daily status and exposes it over the automation API', async () => {
    const siteRoot = makeDailySiteRoot();
    const config = dailyConfig(siteRoot);
    const status = getDailyStatus({ config, catalog });
    assert.equal(status.ok, true);
    assert.equal(status.datePublishNeededToday, true);
    assert.equal(status.amazonPaapiConfigured, false);
    assert.equal(status.inbox.pendingCount, 0);

    const engine = new GumroadAmazonAutomation(config, { catalog, enableBackgroundTimer: false });
    const server = createAutomationServer(engine);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    try {
      const res = await fetch(`${baseUrl}/api/daily/status`);
      const json = await res.json();
      assert.equal(res.status, 200);
      assert.equal(json.ok, true);
      assert.ok(json.dailyPageUrl.endsWith('/products/daily.html'));

      // Dev mode (no ADMIN_API_KEY): dry-run trigger is allowed and never uploads to Gumroad.
      const dryRunRes = await fetch(`${baseUrl}/api/daily/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ limit: 5 })
      });
      const dryRunJson = await dryRunRes.json();
      assert.equal(dryRunRes.status, 200);
      assert.equal(dryRunJson.ok, true);
      assert.equal(dryRunJson.gumroad.attempted, false, 'API trigger without apply must not touch Gumroad');
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }

    // With ADMIN_API_KEY configured the same endpoint must reject unauthenticated calls.
    const guardedConfig = dailyConfig(siteRoot, { ADMIN_API_KEY: 'super-secret-admin-key' });
    const guardedEngine = new GumroadAmazonAutomation(guardedConfig, { catalog, enableBackgroundTimer: false });
    const guardedServer = createAutomationServer(guardedEngine);
    await new Promise((resolve) => guardedServer.listen(0, '127.0.0.1', resolve));
    const guardedBase = `http://127.0.0.1:${guardedServer.address().port}`;
    try {
      const unauthorised = await fetch(`${guardedBase}/api/daily/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ limit: 5 })
      });
      assert.equal(unauthorised.status, 401, 'daily run must require the admin key when configured');
    } finally {
      await new Promise((resolve) => guardedServer.close(resolve));
    }
  });

  it('ships the daily page, renderer, and GitHub Action wiring', () => {
    const page = fs.readFileSync(path.join(REPO_ROOT, 'products/daily.html'), 'utf8');
    assert.ok(page.includes('../assets/js/daily.js'), 'daily page must load the renderer');
    assert.ok(page.includes('rel="sponsored nofollow noopener"'), 'nav Amazon link must stay compliant');

    const renderer = fs.readFileSync(path.join(REPO_ROOT, 'assets/js/daily.js'), 'utf8');
    assert.ok(renderer.includes("rel=\"sponsored nofollow noopener\""));
    assert.ok(renderer.includes("tag="), 'renderer must append the affiliate tag');

    const workflow = fs.readFileSync(path.join(REPO_ROOT, '.github/workflows/daily-30-publish.yml'), 'utf8');
    assert.ok(/cron:\s*'17 6 \* \* \*'/.test(workflow), 'daily workflow must run on a daily cron');
    assert.ok(workflow.includes('daily-publish'), 'workflow must call the daily publisher');
    assert.ok(workflow.includes('GUMROAD_ACCESS_TOKEN'), 'workflow must use the Gumroad token secret');

    const deploy = fs.readFileSync(path.join(REPO_ROOT, '.github/workflows/deploy-pages.yml'), 'utf8');
    assert.ok(deploy.includes('products'), 'deploy workflow must ship the products directory');
  });
});
