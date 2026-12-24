import fs from 'node:fs';
import path from 'node:path';
import { loadConfig } from './config.js';
import { GumroadAmazonAutomation } from './engine.js';
import { GumroadClient } from './gumroad.js';
import { loadCatalog, resolveKitForGumroadSale } from './kits.js';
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
    const productName = getArg('--product', 'Faceless YouTube AI Cashflow Guide');
    const permalink = getArg('--permalink', 'faceless-youtube-ai-cashflow');
    const email = getArg('--email', 'alex.buyer@example.com');
    const fullName = getArg('--name', 'Alex Khan');
    const rawPing = engine.simulateGumroadPingPayload({
      productName,
      productPermalink: permalink,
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
      console.log(`Post-Purchase Redirect URL: ${kit.redirectUrl}`);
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
    const data = await client.listProducts();
    const products = data.products || [];
    console.log(`${apply ? 'APPLYING' : 'DRY-RUN (pass --apply to save)'} receipt updates for ${products.length} Gumroad product(s):\n`);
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
      console.log(`- ${prod.name} -> ${resolved.kit.title}`);
      console.log(`  custom_receipt_text: ${resolved.receiptText}`);
      if (apply) {
        await client.updateProductReceipt(prod.id, resolved.receiptText, 'Open Guide');
        console.log('  ✓ Updated on Gumroad!');
      }
    }
    return;
  }

  if (cmd === 'gumroad-register-ping') {
    const client = new GumroadClient(config.gumroad.accessToken);
    const webhookUrl = getArg('--url', `${config.publicBaseUrl}${config.gumroad.webhookPath}`);
    const resources = ['sale', 'refund', 'dispute'];
    for (const resource of resources) {
      const res = await client.registerResourceSubscription(resource, webhookUrl);
      console.log(`Registered Gumroad ${resource} ping -> ${webhookUrl}:`, res.success ? 'OK' : res);
    }
    return;
  }

  if (cmd === 'gumroad-links') {
    console.log(`\nReady-to-Paste Gumroad Redirect URLs & Receipt Copy (${config.gumroad.shopUrl || 'siraliraza.gumroad.com'})\n`);
    for (const rule of config.productRules || []) {
      if (!rule.gumroadUrl) continue;
      const samplePermalink = (rule.match.permalinks && rule.match.permalinks[0]) || rule.id;
      const sampleName = rule.label.replace(/\s*\([^)]*\)\s*$/, '');
      const resolved = resolveKitForGumroadSale(
        {
          productId: (rule.match.productIds && rule.match.productIds[0]) || '',
          productPermalink: samplePermalink,
          productName: sampleName
        },
        config,
        catalog
      );
      console.log(`=== ${rule.label} ===`);
      console.log(`Gumroad URL:   ${rule.gumroadUrl}`);
      console.log(`Product ID:    ${(rule.match.productIds || []).join(', ') || 'n/a'}`);
      console.log(`Matched Kit:   ${resolved.kit.title} (${resolved.matchReason})`);
      console.log(`Redirect URL:  ${resolved.redirectUrl}`);
      console.log(`Static Kit:    ${resolved.staticPageUrl}`);
      console.log(`Receipt Text:  ${resolved.receiptText}\n`);
    }
    return;
  }

  console.log('Usage: node src/cli.js <start|simulate-sale|run-queue|build-links|export-csv|gumroad-links|gumroad-sync|gumroad-update-receipts|gumroad-register-ping>');
}

main().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});
