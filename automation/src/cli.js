import fs from 'node:fs';
import path from 'node:path';
import { loadConfig } from './config.js';
import { GumroadAmazonAutomation } from './engine.js';
import { GumroadClient } from './gumroad.js';
import { loadCatalog, resolveKitForGumroadSale } from './kits.js';
import { buildGumroadCatalogBundles } from './gumroad-catalogs.js';
import { runDailyPublish, getDailyStatus, statePathFor, DAILY_DEFAULT_LIMIT } from './daily-publisher.js';
import { createAutomationServer } from './server.js';

function getArg(flag, fallback = '') {
  const idx = process.argv.indexOf(flag);
  if (idx === -1 || idx + 1 >= process.argv.length) return fallback;
  return process.argv[idx + 1];
}

function hasFlag(flag) {
  return process.argv.includes(flag);
}

async function main() {
  const cmd = process.argv[2] || 'start';
  const config = loadConfig();
  const catalog = loadCatalog(config.siteRoot);
  const engine = new GumroadAmazonAutomation(config, { catalog, enableBackgroundTimer: cmd === 'start' });

  if (cmd === 'start') {
    const server = createAutomationServer(engine);
    engine.startScheduler(60_000);
    server.listen(config.port, config.host, () => {
      console.log(`\n🚀 ZonCompare Gumroad -> Amazon Affiliate Automation running!`);
      console.log(`   Site:              http://localhost:${config.port}/`);
      console.log(`   Gear Kits Hub:     http://localhost:${config.port}/kits/index.html`);
      console.log(`   Buyer Landing:     http://localhost:${config.port}/kits/thank-you.html`);
      console.log(`   Control Panel:     http://localhost:${config.port}/dashboard`);
      console.log(`   Gumroad Webhook:   POST http://localhost:${config.port}${config.gumroad.webhookPath}`);
      console.log(`   Amazon Tag:        ${config.amazonAssociateTag}`);
      console.log(`   Mail Provider:     ${config.mail.provider}\n`);
    });
    return;
  }

  if (cmd === 'simulate-sale') {
    const productName = getArg('--product', 'MapLeads Pro — Google Maps Lead Extractor');
    const permalink = getArg('--permalink', 'mapleadspro');
    const productId = getArg('--product-id', 'ahrcxf');
    const email = getArg('--email', 'alex.buyer@example.com');
    const fullName = getArg('--name', 'Alex Khan');
    const rawPing = engine.simulateGumroadPingPayload({
      productName,
      productPermalink: permalink,
      productId,
      email,
      fullName
    });
    const result = await engine.handleGumroadWebhook({
      rawBody: rawPing,
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      pathSecret: config.gumroad.pingPathSecret || ''
    });
    console.log(JSON.stringify(result.body, null, 2));
    return;
  }

  if (cmd === 'run-queue') {
    const advance = Number(getArg('--advance-minutes', '0'));
    const nowMs = Date.now() + advance * 60_000;
    if (advance > 0) {
      const cutoff = new Date(nowMs).toISOString();
      for (const job of engine.store.state.queue) {
        if (job.status === 'pending' && job.dueAt <= cutoff) job.dueAt = new Date().toISOString();
      }
      engine.store.save();
    }
    const result = await engine.runDueEmailQueue();
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  if (cmd === 'build-links') {
    const links = engine.buildAllKitLinks();
    console.log(`\nZonCompare Amazon Affiliate Tag: ${config.amazonAssociateTag}\n`);
    for (const kit of links) {
      console.log(`=== ${kit.title} (${kit.kitSlug}) ===`);
      console.log(`Static Kit URL:          ${kit.staticPageUrl}`);
      console.log(`Post-Purchase Redirect:  ${kit.redirectUrl}`);
      for (const p of kit.products) {
        console.log(`  - ${p.name} (${p.asin}): ${p.amazonUrl}`);
      }
      console.log('');
    }
    return;
  }

  if (cmd === 'export-csv') {
    const outDir = path.join(config.dataDir, 'exports');
    fs.mkdirSync(outDir, { recursive: true });
    const salesPath = path.join(outDir, 'gumroad-sales.csv');
    const clicksPath = path.join(outDir, 'amazon-clicks.csv');
    fs.writeFileSync(salesPath, engine.exportSalesCsv(), 'utf8');
    fs.writeFileSync(clicksPath, engine.exportClicksCsv(), 'utf8');
    console.log(`Exported:\n  ${salesPath}\n  ${clicksPath}`);
    return;
  }

  if (cmd === 'gumroad-verify-live') {
    const live = await engine.verifyLiveGumroadProducts();
    console.log(`\nLive Gumroad Shop Verification (${live.shopUrl}) — ${live.checkedAt}\n`);
    for (const p of live.products) {
      if (p.ok) {
        console.log(`✓ ${p.url}`);
        console.log(`  Live Title:   ${p.liveName}`);
        console.log(`  Live ID:      ${p.liveProductId} (${p.idMatches ? 'matches config' : 'ID MISMATCH'})`);
        console.log(`  Published:    ${p.published ? 'YES' : 'NO'} · Price: ${p.priceFormatted || 'n/a'}`);
        console.log(`  Matched Kit:  ${p.matchedKit}`);
        console.log(`  Redirect URL: ${p.redirectUrl}\n`);
      } else {
        console.log(`✗ ${p.url} — ${p.error}\n`);
      }
    }
    return;
  }

  if (cmd === 'gumroad-sync') {
    const client = new GumroadClient(config.gumroad.accessToken);
    const data = await client.listProducts();
    const products = data.products || [];
    console.log(`Found ${products.length} product(s) in your Gumroad account:\n`);
    for (const prod of products) {
      const resolved = resolveKitForGumroadSale(
        {
          productId: prod.id,
          productPermalink: prod.custom_permalink || prod.permalink || '',
          productName: prod.name
        },
        config,
        catalog
      );
      console.log(`- ${prod.name} (id: ${prod.id}, permalink: ${prod.custom_permalink || prod.permalink || 'n/a'})`);
      console.log(`  Matched Kit:  ${resolved.kit.title} (${resolved.matchReason})`);
      console.log(`  Redirect URL: ${resolved.redirectUrl}`);
      console.log(`  Receipt Text: ${resolved.receiptText}\n`);
    }
    return;
  }

  if (cmd === 'gumroad-update-receipts') {
    const apply = hasFlag('--apply');
    const client = new GumroadClient(config.gumroad.accessToken);
    const plan = engine.buildGumroadUploadPlan();
    const data = await client.listProducts();
    const products = data.products || [];
    const byId = new Map(products.map((p) => [p.id, p]));
    const bySlug = new Map(products.map((p) => [p.custom_permalink || p.permalink, p]));
    console.log(`${apply ? 'APPLYING' : 'DRY-RUN (pass --apply to save)'} Gumroad API v2 updates for ${plan.length} configured product(s):\n`);
    for (const item of plan) {
      const target = byId.get(item.productId) || bySlug.get(item.permalink);
      console.log(`- ${item.title} (${item.gumroadUrl})`);
      console.log(`  Matched:               ${target ? `${target.name} [id: ${target.id}]` : 'NOT FOUND in Gumroad account'}`);
      console.log(`  custom_receipt_text:   ${item.custom_receipt_text}`);
      console.log(`  custom_summary:        ${item.custom_summary}`);
      console.log(`  Companion ZIP ready:   ${item.companionZip || 'none'}`);
      if (apply && target) {
        await client.updateProduct(target.id, {
          customReceiptText: item.custom_receipt_text,
          buttonText: item.custom_view_content_button_text,
          customSummary: item.custom_summary
        });
        console.log('  ✓ Updated receipt text & summary on Gumroad via API v2!');
      }
      console.log('');
    }
    return;
  }

  if (cmd === 'gumroad-publish') {
    const apply = hasFlag('--apply');
    const uploadFiles = hasFlag('--upload-files');
    const createMaster = hasFlag('--create-master');
    const client = new GumroadClient(config.gumroad.accessToken);
    const plan = engine.buildGumroadUploadPlan();

    const data = await client.listProducts();
    const products = data.products || [];
    const byId = new Map(products.map((p) => [p.id, p]));
    const bySlug = new Map(products.map((p) => [p.custom_permalink || p.permalink, p]));

    console.log(`\n🚀 Gumroad API v2 ${apply ? 'PUBLISH / UPDATE' : 'DRY-RUN'} (${plan.length} products configured)\n`);
    for (const item of plan) {
      const target = byId.get(item.productId) || bySlug.get(item.permalink);
      console.log(`=== ${item.title} (${item.gumroadUrl}) ===`);
      if (!target) {
        console.log('  ⚠ Not found in Gumroad account by ID/permalink.');
        continue;
      }
      console.log(`  Found on Gumroad: ${target.name} (id: ${target.id})`);
      console.log(`  Receipt Text:     ${item.custom_receipt_text}`);
      if (apply) {
        await client.updateProduct(target.id, {
          customReceiptText: item.custom_receipt_text,
          buttonText: item.custom_view_content_button_text,
          customSummary: item.custom_summary
        });
        console.log('  ✓ Receipt text + summary updated via Gumroad API v2.');
      }
      if (uploadFiles && item.companionZip && fs.existsSync(item.companionZip)) {
        if (apply) {
          const uploaded = await client.uploadLocalFile(item.companionZip);
          console.log(`  ✓ Uploaded companion file (${uploaded.filename}, ${uploaded.size} bytes): ${uploaded.fileUrl}`);
        } else {
          console.log(`  [DRY-RUN] Would upload companion ZIP: ${item.companionZip}`);
        }
      }
      console.log('');
    }

    if (createMaster) {
      const masterZip = path.join(config.siteRoot, 'gumroad-products', 'zoncompare-gumroad-affiliate-starter-pack.zip');
      const permalink = 'zoncompare-gear-kits-pack';
      const existingMaster = bySlug.get(permalink);
      const payload = {
        name: 'ZonCompare — Gumroad Buyer Gear Checklists & Affiliate Automation Pack',
        description: '<p>Ready-to-use companion gear checklists and Gumroad → Amazon Affiliate workflow templates built by ZonCompare (The Everyday Edit). Includes printable HTML/Markdown buying checklists and compliant post-purchase templates.</p>',
        customPermalink: permalink,
        priceCents: 0,
        customizablePrice: true,
        suggestedPriceCents: 200,
        customSummary: 'Independent gear checklists & Gumroad buyer companion templates from ZonCompare.',
        tags: ['digital-products', 'gumroad', 'amazon-affiliate', 'buying-guides'],
        draft: false
      };
      if (existingMaster) {
        console.log(`Master pack already exists on Gumroad: ${existingMaster.id}`);
      } else if (apply) {
        const created = await client.createProduct(payload);
        console.log(`✓ Created Gumroad product: ${created.product?.name || payload.name} (id: ${created.product?.id || 'created'})`);
        if (fs.existsSync(masterZip)) {
          const up = await client.uploadLocalFile(masterZip);
          console.log(`✓ Uploaded pack file: ${up.fileUrl}`);
        }
      } else {
        console.log('[DRY-RUN] Would create Gumroad product:', JSON.stringify(payload, null, 2));
      }
    }
    return;
  }

  if (cmd === 'gumroad-register-ping') {
    const client = new GumroadClient(config.gumroad.accessToken);
    const webhookUrl = getArg('--url', `${config.publicBaseUrl}${config.gumroad.webhookPath}`);
    const resources = ['sale', 'refund', 'dispute', 'dispute_won'];
    for (const resource of resources) {
      const res = await client.registerResourceSubscription(resource, webhookUrl);
      console.log(`Registered Gumroad ${resource} ping -> ${webhookUrl}:`, res.success ? 'OK' : res);
    }
    return;
  }

  if (cmd === 'build-gumroad-catalogs') {
    const built = buildGumroadCatalogBundles(config, catalog);
    console.log(`\nBuilt ${built.length} Every-Product Gumroad Digital Catalog ZIPs in gumroad-products/catalogs/:\n`);
    for (const c of built) {
      console.log(`  ✓ ${c.zipRelPath} (${c.productCount} products, ${c.zipBytes} bytes)`);
      console.log(`    Title:     ${c.title}`);
      console.log(`    Permalink: https://siraliraza.gumroad.com/l/${c.permalink}\n`);
    }
    return;
  }

  if (cmd === 'gumroad-create-catalogs') {
    const apply = hasFlag('--apply');
    const built = buildGumroadCatalogBundles(config, catalog);
    console.log(`\n🛍️  Gumroad API v2 — ${apply ? 'CREATING & UPLOADING' : 'DRY-RUN'} Every-Product Catalogs (${built.length} bundles)\n`);
    if (!apply) {
      for (const c of built) {
        console.log(`- ${c.title}`);
        console.log(`  Permalink: /l/${c.permalink}`);
        console.log(`  Price:     $${(c.priceCents / 100).toFixed(0)}+ (pay what you want)`);
        console.log(`  Products:  ${c.productCount}`);
        console.log(`  ZIP File:  ${c.zipRelPath}`);
      }
      console.log('\nPass --apply with GUMROAD_ACCESS_TOKEN set in automation/.env to publish directly to siraliraza.gumroad.com.');
      return;
    }

    const client = new GumroadClient(config.gumroad.accessToken);
    const existing = await client.listProducts();
    const bySlug = new Map((existing.products || []).map((p) => [p.custom_permalink || p.permalink, p]));

    for (const c of built) {
      const found = bySlug.get(c.permalink);
      if (found) {
        console.log(`✓ Already exists on Gumroad: ${found.name} (id: ${found.id})`);
        const uploaded = await client.uploadLocalFile(c.zipPath);
        console.log(`  ✓ Uploaded updated catalog ZIP (${uploaded.filename}, ${uploaded.size} bytes): ${uploaded.fileUrl}`);
        continue;
      }
      const created = await client.createProduct({
        name: c.title,
        description: c.gumroadDescription,
        customPermalink: c.permalink,
        priceCents: c.priceCents,
        customizablePrice: c.customizablePrice,
        suggestedPriceCents: c.suggestedPriceCents,
        customSummary: c.customSummary,
        tags: c.tags,
        draft: false
      });
      const prodId = created.product?.id || '';
      console.log(`✓ Created on Gumroad: ${c.title} (id: ${prodId})`);
      if (prodId && fs.existsSync(c.zipPath)) {
        const uploaded = await client.uploadLocalFile(c.zipPath);
        console.log(`  ✓ Uploaded catalog ZIP (${uploaded.filename}): ${uploaded.fileUrl}`);
      }
    }
    return;
  }

  if (cmd === 'daily-publish') {
    const limit = Number(getArg('--limit', String(process.env.DAILY_LIMIT || DAILY_DEFAULT_LIMIT)));
    const date = getArg('--date', '');
    const mode = getArg('--mode', process.env.DAILY_GUMROAD_MODE || 'batch');
    const apply = hasFlag('--apply');
    const dryRun = hasFlag('--dry-run');
    const archiveInbox = hasFlag('--archive-inbox');
    const includeRemote = !hasFlag('--no-remote');
    const paapiKeywords = getArg('--paapi-keywords', process.env.DAILY_PAAPI_KEYWORDS || '')
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean);

    const report = await runDailyPublish({
      config,
      catalog,
      date,
      limit,
      apply,
      mode,
      dryRun,
      includeRemote,
      archiveInbox,
      paapiKeywords
    });

    console.log(`\n📅 Daily ${limit} publish run — ${report.date} (mode: ${report.mode})\n`);
    for (const src of report.sourceReport || []) {
      const detail = Array.isArray(src.detail) ? src.detail.filter((d) => typeof d === 'string') : [];
      console.log(`  source ${src.source.padEnd(8)} → ${String(src.count).padStart(3)} candidate(s)${detail.length ? ` · ${detail.join(' | ')}` : ''}`);
    }
    console.log('');
    console.log(`  ZonCompare shard:  ${report.zoncCompareShard || 'n/a'}`);
    console.log(`  Daily index:       ${report.dailyIndex || 'n/a'}`);
    console.log(`  Gumroad bundle:    ${report.bundleZip || 'n/a'}${report.bundleBytes ? ` (${report.bundleBytes} bytes)` : ''}`);
    console.log(`  Published:         ${report.published}/${report.requested} products`);
    console.log(`  Gumroad URL:       ${report.gumroadUrl || '(not uploaded)'}`);
    if (report.gumroad?.skippedReason) console.log(`  Gumroad note:      ${report.gumroad.skippedReason}`);
    if (report.gumroad?.file) console.log(`  Gumroad file:      ${report.gumroad.file.filename} → ${report.gumroad.file.fileUrl}`);
    if (report.gumroad?.created?.length) {
      console.log('  Gumroad products:');
      for (const c of report.gumroad.created) console.log(`    - ${c.permalink} (${c.status}${c.id ? `, id: ${c.id}` : ''})`);
    }
    for (const w of report.warnings || []) console.log(`  ⚠ ${w}`);
    console.log(`\n  Site page:         ${config.siteBaseUrl}/products/daily.html`);
    console.log(`  Ledger:            ${path.relative(config.siteRoot, report.statePath || '')}\n`);
    return;
  }

  if (cmd === 'daily-status') {
    const status = getDailyStatus({ config, catalog });
    console.log(JSON.stringify(status, null, 2));
    return;
  }

  if (cmd === 'daily-reset') {
    if (!hasFlag('--yes')) {
      console.log('This clears the daily ledger so every ASIN can be published again.');
      console.log('Re-run with: node src/cli.js daily-reset --yes');
      return;
    }
    const file = statePathFor(config.siteRoot);
    if (fs.existsSync(file)) fs.unlinkSync(file);
    console.log(`Cleared daily publish ledger: ${path.relative(config.siteRoot, file)}`);
    return;
  }

  if (cmd === 'gumroad-links') {
    console.log(`\nReady-to-Paste Gumroad Redirect URLs & Receipt Copy (${config.gumroad.shopUrl || 'siraliraza.gumroad.com'})\n`);
    const plan = engine.buildGumroadUploadPlan();
    for (const item of plan) {
      console.log(`=== ${item.label} ===`);
      console.log(`Gumroad URL:   ${item.gumroadUrl}`);
      console.log(`Product ID:    ${item.productId}`);
      console.log(`Matched Kit:   ${item.kitTitle}`);
      console.log(`Redirect URL:  ${item.redirectUrl}`);
      console.log(`Static Kit:    ${item.staticPageUrl}`);
      console.log(`Receipt Text:  ${item.custom_receipt_text}`);
      console.log(`Companion ZIP: ${item.companionZip || 'not built yet'}\n`);
    }
    return;
  }

  console.log(
    'Usage: node src/cli.js <start|simulate-sale|run-queue|build-links|export-csv|gumroad-links|gumroad-verify-live|gumroad-sync|gumroad-update-receipts|gumroad-publish|gumroad-register-ping|build-gumroad-catalogs|gumroad-create-catalogs|daily-publish|daily-status|daily-reset>'
  );
}

main().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});
