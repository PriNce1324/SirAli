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

describe('End-to-end automation pipeline (sale -> drip -> refund -> click)', () => {
  it('processes sale idempotently, sends compliant D0 email, advances D2/D6, and cancels on refund', async () => {
    const { engine, dataDir } = makeTempEnv({ GUMROAD_WEBHOOK_SECRET: 'my_hmac_secret' });

    const rawPing = new URLSearchParams({
      sale_id: 'SALE_E2E_1',
      product_permalink: 'faceless-youtube-ai-cashflow',
      product_name: 'Faceless YouTube AI Cashflow Guide',
      email: 'sarah@example.com',
      full_name: 'Sarah Ahmed',
      price: '1200',
      test: 'true'
    }).toString();
    const sig = signGumroadPayload(rawPing, 'my_hmac_secret');

    // 1. First webhook ping -> accepted, D0 welcome email delivered
    const r1 = await engine.handleGumroadWebhook({
      rawBody: rawPing,
      headers: { 'x-gumroad-signature': sig }
    });
    assert.equal(r1.status, 200);
    assert.equal(r1.body.duplicate, false);
    assert.equal(r1.body.sale.kitSlug, 'faceless-youtube-creator');
    assert.equal(r1.body.emailsDeliveredNow.length, 1);

    // Verify outbox file exists and contains ZERO direct amazon.com affiliate links
    const outboxFiles = fs.readdirSync(path.join(dataDir, 'outbox')).filter((f) => f.endsWith('.html'));
    assert.equal(outboxFiles.length, 1);
    const emailHtml = fs.readFileSync(path.join(dataDir, 'outbox', outboxFiles[0]), 'utf8');
    assert.ok(emailHtml.includes('ZonCompare'));
    assert.ok(!/amazon\.com\/[^"']*tag=topreview0a3e-20/.test(emailHtml));

    // 2. Duplicate retried Gumroad ping -> idempotently ignored
    const r2 = await engine.handleGumroadWebhook({
      rawBody: rawPing,
      headers: { 'x-gumroad-signature': sig }
    });
    assert.equal(r2.status, 200);
    assert.equal(r2.body.duplicate, true);

    // 3. Advance +3 days -> D2 email delivered, D6 still pending
    const d2 = await engine.runDueEmailQueue(Date.now() + 3 * 86400_000);
    assert.equal(d2.sent.length, 1);
    assert.equal(d2.sent[0].step, 'setup-tip');

    // 4. Simulate refund -> cancels pending D6 email!
    const refundBody = new URLSearchParams({ resource_name: 'refund', sale_id: 'SALE_E2E_1', email: 'sarah@example.com' }).toString();
    const refundRes = await engine.handleGumroadWebhook({
      rawBody: refundBody,
      headers: { 'x-gumroad-signature': signGumroadPayload(refundBody, 'my_hmac_secret') }
    });
    assert.equal(refundRes.status, 200);
    assert.equal(refundRes.body.cancelledPendingEmails, 1);

    // 5. Advancing +10 days now sends 0 emails for refunded buyer
    const afterRefund = await engine.runDueEmailQueue(Date.now() + 10 * 86400_000);
    assert.equal(afterRefund.sent.length, 0);
  });

  it('serves HTTP webhook, tracked /go/:asin redirect, unsubscribe, and dashboard', async () => {
    const { engine } = makeTempEnv();
    const server = createAutomationServer(engine);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      // Dashboard HTML loads
      const dashRes = await fetch(`${baseUrl}/dashboard`);
      assert.equal(dashRes.status, 200);
      const dashHtml = await dashRes.text();
      assert.ok(dashHtml.includes('Automation Control Panel'));

      // Static buyer thank-you page loads
      const kitRes = await fetch(`${baseUrl}/kits/thank-you.html?kit=faceless-youtube-creator`);
      assert.equal(kitRes.status, 200);
      const kitHtml = await kitRes.text();
      assert.ok(kitHtml.includes('topreview0a3e-20'));

      // Webhook ping via HTTP
      const pingBody = new URLSearchParams({
        sale_id: 'HTTP_SALE_1',
        product_permalink: 'how-to-earn-money-with-ai',
        product_name: 'How to Earn Money with AI Guide',
        email: 'omar@example.com',
        full_name: 'Omar Ali'
      }).toString();
      const whRes = await fetch(`${baseUrl}/webhooks/gumroad`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: pingBody
      });
      assert.equal(whRes.status, 200);
      const whJson = await whRes.json();
      assert.equal(whJson.ok, true);
      assert.equal(whJson.sale.kitSlug, 'ai-workflow-setup');

      // Tracked Amazon click redirect enforces tag=topreview0a3e-20
      const goRes = await fetch(`${baseUrl}/go/B09HM94VDS?kit=ai-workflow-setup&product=how-to-earn-money-with-ai&sale=HTTP_SALE_1`, {
        redirect: 'manual'
      });
      assert.equal(goRes.status, 302);
      assert.equal(goRes.headers.get('location'), 'https://www.amazon.com/dp/B09HM94VDS?tag=topreview0a3e-20&ascsubtag=gr_ai-workflow-setup');

      // Verify click was logged in stats
      const statsRes = await fetch(`${baseUrl}/api/stats`);
      const statsJson = await statsRes.json();
      assert.equal(statsJson.stats.totalAmazonClicks, 1);
      assert.equal(statsJson.stats.totalSales, 1);
    } finally {
      server.close();
    }
  });
});

describe('Static site compliance verification across all HTML pages', () => {
  it('ensures every Amazon affiliate link across the repo carries topreview0a3e-20 and sponsored nofollow', () => {
    const htmlFiles = [
      'index.html',
      'about.html',
      'contact.html',
      'disclosure.html',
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
      'kits/home-everyday-starter.html'
    ];

    for (const rel of htmlFiles) {
      const full = path.join(REPO_ROOT, rel);
      assert.ok(fs.existsSync(full), `Missing HTML file: ${rel}`);
      const content = fs.readFileSync(full, 'utf8');
      const links = [...content.matchAll(/<a\s+[^>]*href="([^"]*amazon\.com[^"]*)"[^>]*>/gi)];
      for (const match of links) {
        const fullTag = match[0];
        const href = match[1].replace(/&amp;/g, '&');
        assert.ok(href.includes('tag=topreview0a3e-20'), `${rel} Amazon link missing tag: ${href}`);
        assert.ok(/rel="[^"]*sponsored[^"]*nofollow[^"]*"/i.test(fullTag), `${rel} Amazon link missing sponsored nofollow: ${fullTag}`);
      }
    }
  });
});
