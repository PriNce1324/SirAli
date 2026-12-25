import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { collectSourceProducts, slugify } from './product-sources.js';

/**
 * Daily 30 Product Publisher
 * --------------------------
 * Publishes up to N new products per day to BOTH:
 *   1. ZonCompare  → `assets/data/daily/<date>.json` shard + `assets/data/daily-index.json`
 *                    powering `products/daily.html` (each product deep-links to Amazon
 *                    with tag=topreview0a3e-20 from our own site, never from Gumroad).
 *   2. Gumroad     → one daily digital bundle ZIP per day (default), or one Gumroad
 *                    product per item with `--mode individual`.
 *
 * Compliance notes baked in:
 *   - Never invents ASINs / prices / images. Products come from real sources only.
 *   - Never writes a raw Amazon affiliate URL into anything uploaded to Gumroad;
 *     Gumroad bundles only contain ZonCompare deep links (`/products/daily.html#<ASIN>`).
 *   - Never hardcodes Amazon prices on the website; live prices stay on Amazon unless
 *     the (optional) PA-API 5.0 credentials return a real price hint.
 */

export const DAILY_DEFAULT_LIMIT = 30;

export function statePathFor(siteRoot) {
  return path.join(siteRoot, 'automation', 'state', 'daily-publish.json');
}

export function dailyDataDir(automationRoot) {
  return path.join(automationRoot, 'state');
}

export function emptyState() {
  return { version: 1, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), publishedAsins: {}, batches: [] };
}

export function loadDailyState(filePath) {
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return {
      ...emptyState(),
      ...parsed,
      publishedAsins: parsed.publishedAsins || {},
      batches: Array.isArray(parsed.batches) ? parsed.batches : []
    };
  } catch {
    return emptyState();
  }
}

export function saveDailyState(filePath, state) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  state.updatedAt = new Date().toISOString();
  // Keep the ledger compact but auditable (last 400 batches ≈ 13 months at 30/day).
  if (state.batches.length > 400) state.batches = state.batches.slice(0, 400);
  fs.writeFileSync(filePath, JSON.stringify(state, null, 2), 'utf8');
}

/** Picks the next unpublished products, skipping anything already published on any day. */
export function selectNextProducts(products, state, limit = DAILY_DEFAULT_LIMIT) {
  const published = state.publishedAsins || {};
  const seen = new Set();
  const picked = [];
  for (const product of products) {
    if (!product || !product.asin) continue;
    if (published[product.asin]) continue;
    if (seen.has(product.asin)) continue;
    seen.add(product.asin);
    picked.push(product);
    if (picked.length >= limit) break;
  }
  return picked;
}

export function todayUtc(dateArg) {
  if (dateArg) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateArg))) throw new Error(`Invalid --date "${dateArg}" (expected YYYY-MM-DD).`);
    return String(dateArg);
  }
  return new Date().toISOString().slice(0, 10);
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function batchIdFor(date) {
  return `daily-30-${date}`;
}

/** Public site URL where a batch is visible (used for Gumroad receipts/redirects). */
export function batchSiteUrl(siteBaseUrl, batchId) {
  return `${String(siteBaseUrl).replace(/\/+$/, '')}/products/daily.html#${batchId}`;
}

/** Public site URL for one product card on the daily page. */
export function productSiteUrl(siteBaseUrl, asin) {
  return `${String(siteBaseUrl).replace(/\/+$/, '')}/products/daily.html#${asin}`;
}

function renderBundleHtml({ batch, products, siteBaseUrl, disclosureLine }) {
  const cards = products
    .map(
      (p) => `
    <article class="card" id="${escapeHtml(p.asin)}">
      ${p.imageUrl ? `<img src="${escapeHtml(p.imageUrl)}" alt="${escapeHtml(p.name)}" width="300" height="200" loading="lazy" />` : ''}
      <div class="cat">${escapeHtml(p.category)} · ASIN <code>${escapeHtml(p.asin)}</code></div>
      <h3>${escapeHtml(p.name)}</h3>
      <p><strong>Why it made the edit:</strong> ${escapeHtml(p.whyPair)}</p>
      <p><strong>Check before ordering:</strong> ${escapeHtml(p.buyingNote)}</p>
      <p class="price-note"><strong>Exact live Amazon price:</strong> tap the button to open this product's card on ZonCompare and jump straight to today's real price, seller and delivery on Amazon.</p>
      <div class="actions">
        <a class="primary" href="${escapeHtml(productSiteUrl(siteBaseUrl, p.asin))}">Open on ZonCompare → check today's price on Amazon ↗</a>
        ${p.source === 'paapi' && p.priceHint ? `<span class="hint">Last PA-API snapshot: ${escapeHtml(p.priceHint)} — always confirm on Amazon.</span>` : ''}
      </div>
    </article>`
    )
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(batch.title)} | ZonCompare</title>
<style>
  body{font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;line-height:1.55;color:#1e293b;max-width:960px;margin:0 auto;padding:24px 18px;background:#f6f7f9}
  header{background:#22303f;color:#fff;padding:26px;border-radius:12px;margin-bottom:18px}
  header h1{margin:6px 0;font-size:1.5rem}
  header p{margin:0;color:#dbe4ee}
  .eyebrow{color:#f5a623;font-weight:800;text-transform:uppercase;font-size:.78rem;letter-spacing:1px}
  .notice{background:#fff8e8;border:1px solid #f3ddb0;border-left:4px solid #f5a623;padding:14px 16px;border-radius:8px;font-size:.9rem;margin-bottom:22px;color:#6b5416}
  .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:18px}
  .card{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:18px;break-inside:avoid}
  .card img{width:100%;height:180px;object-fit:contain;background:#f8fafc;border-radius:8px;margin-bottom:10px}
  .cat{font-size:.78rem;font-weight:700;color:#d98e0b;text-transform:uppercase}
  .card h3{margin:6px 0 8px;font-size:1.05rem;color:#0f172a}
  .card p{margin:6px 0;font-size:.92rem}
  .price-note{background:#f0fdf4;border:1px solid #bbf7d0;color:#166534;padding:8px 10px;border-radius:7px;font-size:.86rem}
  .actions{display:flex;flex-direction:column;gap:6px;margin-top:12px}
  .hint{font-size:.78rem;color:#64748b}
  a{color:#22303f}
  a.primary{display:inline-block;background:#f5a623;color:#16202b;text-decoration:none;padding:10px 14px;border-radius:8px;text-align:center;font-weight:700;font-size:.9rem}
  footer{margin-top:26px;font-size:.84rem;color:#475569}
</style>
</head>
<body>
  <header>
    <div class="eyebrow">ZonCompare · The Everyday Edit · Daily 30</div>
    <h1>${escapeHtml(batch.title)}</h1>
    <p>${products.length} hand-checked finds published ${escapeHtml(batch.date)} — with direct links to today's live Amazon prices.</p>
  </header>

  <div class="notice">
    <strong>Why the buttons open ZonCompare instead of Amazon directly:</strong> ${escapeHtml(disclosureLine)} Every product below links to its ZonCompare card, where the Amazon affiliate link, buying checks and current price check live.
  </div>

  <div class="grid">
${cards}
  </div>

  <footer>
    <p><strong>ZonCompare — The Everyday Edit</strong> · As an Amazon Associate we earn from qualifying purchases (tag: <code>topreview0a3e-20</code>).</p>
    <p>Browse every daily batch online: <a href="${escapeHtml(String(siteBaseUrl).replace(/\/+$/, ''))}/products/daily.html">${escapeHtml(String(siteBaseUrl).replace(/\/+$/, ''))}/products/daily.html</a></p>
  </footer>
</body>
</html>`;
}

function renderBundleMarkdown({ batch, products, siteBaseUrl, disclosureLine }) {
  return [
    `# ${batch.title}`,
    '',
    `Published: ${batch.date} · ${products.length} products · ZonCompare (The Everyday Edit)`,
    `Browse the live version: ${String(siteBaseUrl).replace(/\/+$/, '')}/products/daily.html#${batch.id}`,
    '',
    '> Every product links to its ZonCompare card, where you can check today\'s exact price on Amazon.',
    '',
    ...products.map((p) =>
      [
        `## ${p.name}`,
        `- **Category:** ${p.category}`,
        `- **Amazon ASIN:** \`${p.asin}\``,
        `- **Why it made the edit:** ${p.whyPair}`,
        `- **Check before ordering:** ${p.buyingNote}`,
        `- **Check today's exact price on Amazon:** ${productSiteUrl(siteBaseUrl, p.asin)}`
      ].join('\n')
    ).map((block) => `${block}\n`),
    '---',
    disclosureLine
  ].join('\n');
}

function renderBundleCsv({ products, siteBaseUrl }) {
  const header = ['asin', 'name', 'category', 'why_it_made_the_edit', 'check_before_ordering', 'zoncompare_live_price_link'];
  const rows = products.map((p) =>
    [
      p.asin,
      p.name,
      p.category,
      p.whyPair,
      p.buyingNote,
      productSiteUrl(siteBaseUrl, p.asin)
    ].map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')
  );
  return [header.join(','), ...rows].join('\n') + '\n';
}

/**
 * Builds the Gumroad-ready daily ZIP for one batch.
 * Contains index.html, catalog.md, products.csv — ZonCompare links only.
 */
export function buildDailyBundleZip({ siteRoot, batch, products, siteBaseUrl, disclosureLine }) {
  const outDir = path.join(siteRoot, 'gumroad-products', 'daily');
  const stageDir = path.join(outDir, 'source', batch.id);
  fs.mkdirSync(stageDir, { recursive: true });

  const htmlPath = path.join(stageDir, 'index.html');
  const mdPath = path.join(stageDir, 'catalog.md');
  const csvPath = path.join(stageDir, 'products.csv');
  fs.writeFileSync(htmlPath, renderBundleHtml({ batch, products, siteBaseUrl, disclosureLine }), 'utf8');
  fs.writeFileSync(mdPath, renderBundleMarkdown({ batch, products, siteBaseUrl, disclosureLine }), 'utf8');
  fs.writeFileSync(csvPath, renderBundleCsv({ products, siteBaseUrl }), 'utf8');

  const zipPath = path.join(outDir, `${batch.id}.zip`);
  if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
  execFileSync('zip', ['-q', '-j', zipPath, htmlPath, mdPath, csvPath]);

  return { zipPath, zipRelPath: path.relative(siteRoot, zipPath), zipBytes: fs.statSync(zipPath).size, stageDir };
}

/** Writes the ZonCompare side: dated shard + merged index used by products/daily.html. */
export function writeZonCompareBatch({ siteRoot, batch, products, siteBaseUrl }) {
  const dailyDir = path.join(siteRoot, 'assets', 'data', 'daily');
  fs.mkdirSync(dailyDir, { recursive: true });

  const shard = {
    id: batch.id,
    date: batch.date,
    title: batch.title,
    publishedAt: batch.publishedAt,
    siteUrl: batchSiteUrl(siteBaseUrl, batch.id),
    count: products.length,
    disclosure: 'As an Amazon Associate we earn from qualifying purchases.',
    products
  };
  const shardPath = path.join(dailyDir, `${batch.date}.json`);
  fs.writeFileSync(shardPath, JSON.stringify(shard, null, 2), 'utf8');

  const indexPath = path.join(siteRoot, 'assets', 'data', 'daily-index.json');
  let index = { brand: 'ZonCompare', updatedAt: '', totalProducts: 0, batches: [] };
  try {
    index = { ...index, ...JSON.parse(fs.readFileSync(indexPath, 'utf8')) };
  } catch {
    /* first run */
  }
  index.batches = (index.batches || []).filter((b) => b.id !== batch.id);
  index.batches.unshift({
    id: batch.id,
    date: batch.date,
    title: batch.title,
    count: products.length,
    shard: `assets/data/daily/${batch.date}.json`,
    siteUrl: batchSiteUrl(siteBaseUrl, batch.id),
    gumroadUrl: batch.gumroadUrl || '',
    asins: products.map((p) => p.asin)
  });
  index.batches.sort((a, b) => String(b.date).localeCompare(String(a.date)));
  index.totalProducts = index.batches.reduce((sum, b) => sum + Number(b.count || 0), 0);
  index.updatedAt = new Date().toISOString();
  fs.writeFileSync(indexPath, JSON.stringify(index, null, 2), 'utf8');

  return { shardPath, indexPath, shardRelPath: path.relative(siteRoot, shardPath) };
}

function gumroadReceiptText({ batch, siteBaseUrl, count }) {
  return (
    `Thanks for your ZonCompare Daily 30 (${batch.date}) order — ${count} hand-checked finds inside. ` +
    `Open the live list (with today's exact Amazon prices) at ${batchSiteUrl(siteBaseUrl, batch.id)}. ` +
    `As an Amazon Associate we earn from qualifying purchases.`
  ).slice(0, 500);
}

function gumroadDescription({ batch, products }) {
  const bullets = products
    .slice(0, 30)
    .map((p) => `<li>${escapeHtml(p.name)} — <code>${escapeHtml(p.asin)}</code></li>`)
    .join('');
  return (
    `<p><strong>${escapeHtml(batch.title)}</strong> — ${products.length} hand-checked Amazon finds published ${escapeHtml(batch.date)} by ZonCompare (The Everyday Edit).</p>` +
    `<p>Includes an HTML + Markdown + CSV checklist. Every item links to its ZonCompare product card, where you can check today's exact price, seller and delivery on Amazon in one tap.</p>` +
    `<ul>${bullets}</ul>` +
    `<p><em>As an Amazon Associate we earn from qualifying purchases — you never pay extra.</em></p>`
  );
}

/**
 * Runs one daily publishing cycle.
 *
 * @param {object} opts
 * @param {object} opts.config        loaded automation config
 * @param {object} opts.catalog       loaded catalog.json
 * @param {string} [opts.date]        YYYY-MM-DD (defaults to today UTC)
 * @param {number} [opts.limit]       how many products (default 30)
 * @param {boolean} [opts.apply]      actually upload to Gumroad (requires access token)
 * @param {string} [opts.mode]        'batch' (one Gumroad product/day) | 'individual' (one per item)
 * @param {boolean} [opts.dryRun]     build + write ZonCompare data but skip Gumroad network calls
 * @param {string[]} [opts.paapiKeywords]
 * @param {boolean} [opts.includeRemote]
 * @param {object} [opts.gumroadClient] injectable for tests
 */
export async function runDailyPublish({
  config,
  catalog,
  date,
  limit = DAILY_DEFAULT_LIMIT,
  apply = false,
  mode = 'batch',
  dryRun = false,
  paapiKeywords = [],
  includeRemote = true,
  archiveInbox = false,
  gumroadClient = null,
  fetchImpl = globalThis.fetch,
  logger = console
} = {}) {
  const siteRoot = config.siteRoot;
  const batchDate = todayUtc(date);
  const max = Math.max(1, Math.min(200, Number(limit) || DAILY_DEFAULT_LIMIT));
  const statePath = statePathFor(siteRoot);
  const state = loadDailyState(statePath);

  const collected = await collectSourceProducts({
    config,
    catalog,
    inboxDir: path.join(siteRoot, 'automation', 'queue', 'inbox'),
    includeRemote,
    paapiKeywords,
    fetchImpl
  });

  const selected = selectNextProducts(collected.products, state, max);
  const batch = {
    id: batchIdFor(batchDate),
    date: batchDate,
    title: `ZonCompare Daily 30 — ${batchDate} Amazon Finds`,
    publishedAt: new Date().toISOString(),
    gumroadUrl: ''
  };

  if (!selected.length) {
    return {
      ok: true,
      date: batchDate,
      published: 0,
      mode,
      applied: false,
      statePath,
      sourceReport: collected.report,
      warnings: [
        'No unpublished products available. Add rows to automation/queue/inbox/*.json|csv, add AMAZON_PAAPI_* keys, or let the remote ZonCompare catalog source run.'
      ]
    };
  }

  // 1. ZonCompare side (always written: it is our own compliant affiliate surface).
  const written = writeZonCompareBatch({ siteRoot, batch, products: selected, siteBaseUrl: config.siteBaseUrl });

  // 2. Gumroad-ready bundle.
  const zip = buildDailyBundleZip({
    siteRoot,
    batch,
    products: selected,
    siteBaseUrl: config.siteBaseUrl,
    disclosureLine: catalog.disclosureLine || 'As an Amazon Associate we earn from qualifying purchases.'
  });

  const result = {
    ok: true,
    date: batchDate,
    mode,
    published: selected.length,
    requested: max,
    shortfall: Math.max(0, max - selected.length),
    zoncCompareShard: written.shardRelPath,
    dailyIndex: path.relative(siteRoot, written.indexPath),
    bundleZip: zip.zipRelPath,
    bundleBytes: zip.zipBytes,
    products: selected.map((p) => ({ asin: p.asin, name: p.name, category: p.category, source: p.source })),
    sourceReport: collected.report,
    gumroad: { attempted: false, created: [], skippedReason: '' },
    warnings: []
  };

  if (result.shortfall > 0) {
    result.warnings.push(
      `Only ${selected.length}/${max} unpublished products were available from configured sources. Add inbox files or PA-API 5.0 keys to reach 30/day.`
    );
  }

  // 3. Gumroad side.
  const canApply = apply && Boolean(config.gumroad.accessToken) && !dryRun;
  if (!apply) {
    result.gumroad.skippedReason = 'Dry run: pass --apply (and set GUMROAD_ACCESS_TOKEN) to upload to Gumroad.';
  } else if (!config.gumroad.accessToken) {
    result.gumroad.skippedReason = 'Missing GUMROAD_ACCESS_TOKEN — ZonCompare batch published, Gumroad upload skipped.';
    result.warnings.push(result.gumroad.skippedReason);
  } else if (dryRun) {
    result.gumroad.skippedReason = '--dry-run set: no Gumroad network calls made.';
  }

  if (canApply) {
    result.gumroad.attempted = true;
    let client = gumroadClient;
    if (!client) {
      const { GumroadClient } = await import('./gumroad.js');
      client = new GumroadClient(config.gumroad.accessToken, fetchImpl);
    }

    if (mode === 'individual') {
      // One Gumroad digital product per Amazon find (opt-in; heavier, but each item is sellable on its own).
      const existing = await client.listProducts().catch(() => ({ products: [] }));
      const bySlug = new Map((existing.products || []).map((p) => [p.custom_permalink || p.permalink, p]));
      for (const product of selected) {
        const permalink = slugify(`zoncompare-pick-${product.asin}-${product.name}`).slice(0, 60);
        if (bySlug.get(permalink)) {
          result.gumroad.created.push({ asin: product.asin, permalink, status: 'exists' });
          continue;
        }
        const created = await client.createProduct({
          name: `ZonCompare Pick — ${product.name}`,
          description:
            `<p><strong>${escapeHtml(product.name)}</strong> (ASIN <code>${escapeHtml(product.asin)}</code>) — a hand-checked ZonCompare find.</p>` +
            `<p>Why it made the edit: ${escapeHtml(product.whyPair)}</p>` +
            `<p>Check before ordering: ${escapeHtml(product.buyingNote)}</p>` +
            `<p>Check today's exact price on Amazon via ZonCompare: <a href="${productSiteUrl(config.siteBaseUrl, product.asin)}">open product card</a>.</p>` +
            `<p><em>As an Amazon Associate we earn from qualifying purchases.</em></p>`,
          customPermalink: permalink,
          priceCents: 100,
          customizablePrice: true,
          suggestedPriceCents: 200,
          customSummary: `Buying checklist for ${product.name} (${product.asin}).`,
          tags: ['amazon-finds', 'buying-checklist', 'zoncompare'],
          draft: false
        });
        result.gumroad.created.push({ asin: product.asin, permalink, status: 'created', id: created.product?.id || '' });
      }
      batch.gumroadUrl = `${(config.gumroad.shopUrl || 'https://siraliraza.gumroad.com/').replace(/\/+$/, '')}`;
    } else {
      const permalink = slugify(batch.id);
      const existing = await client.listProducts().catch(() => ({ products: [] }));
      const found = (existing.products || []).find((p) => (p.custom_permalink || p.permalink) === permalink);

      if (found) {
        result.gumroad.created.push({ permalink, status: 'exists', id: found.id });
        batch.gumroadUrl = `https://siraliraza.gumroad.com/l/${permalink}`;
      } else {
        const created = await client.createProduct({
          name: batch.title,
          description: gumroadDescription({ batch, products: selected }),
          customPermalink: permalink,
          priceCents: 100,
          customizablePrice: true,
          suggestedPriceCents: 200,
          customSummary: `${selected.length} hand-checked Amazon finds for ${batch.date} — live price links via ZonCompare.`,
          tags: ['daily-30', 'amazon-finds', 'buying-guide', 'zoncompare'],
          draft: false
        });
        const productId = created.product?.id || '';
        batch.gumroadUrl = `https://siraliraza.gumroad.com/l/${permalink}`;
        result.gumroad.created.push({ permalink, status: 'created', id: productId });

        // Attach the bundle + compliant receipt text pointing back to ZonCompare.
        if (productId) {
          const uploaded = await client.uploadLocalFile(zip.zipPath);
          result.gumroad.file = { filename: uploaded.filename, size: uploaded.size, fileUrl: uploaded.fileUrl };
          await client.updateProduct(productId, {
            customReceiptText: gumroadReceiptText({ batch, siteBaseUrl: config.siteBaseUrl, count: selected.length }),
            buttonText: 'Open your Daily 30 list'
          });
          result.gumroad.receiptUpdated = true;
        }
      }
    }
  }

  // 4. Persist ledger + refresh the site index with the Gumroad URL.
  for (const product of selected) {
    state.publishedAsins[product.asin] = {
      batchId: batch.id,
      date: batch.date,
      gumroadUrl: batch.gumroadUrl || '',
      publishedAt: batch.publishedAt
    };
  }
  state.batches.unshift({
    id: batch.id,
    date: batch.date,
    count: selected.length,
    gumroadUrl: batch.gumroadUrl || '',
    applied: Boolean(result.gumroad.attempted),
    asins: selected.map((p) => p.asin)
  });
  saveDailyState(statePath, state);
  writeZonCompareBatch({ siteRoot, batch, products: selected, siteBaseUrl: config.siteBaseUrl });

  // 5. Optionally archive consumed inbox files so tomorrow starts clean.
  if (archiveInbox) {
    const inboxDir = path.join(siteRoot, 'automation', 'queue', 'inbox');
    const processedDir = path.join(siteRoot, 'automation', 'queue', 'processed');
    const moved = [];
    if (fs.existsSync(inboxDir)) {
      fs.mkdirSync(processedDir, { recursive: true });
      for (const file of fs.readdirSync(inboxDir).filter((f) => /\.(json|csv)$/i.test(f))) {
        try {
          fs.renameSync(path.join(inboxDir, file), path.join(processedDir, `${batchDate}-${file}`));
          moved.push(file);
        } catch {
          /* best effort */
        }
      }
    }
    result.archivedInboxFiles = moved;
  }

  result.gumroadUrl = batch.gumroadUrl || '';
  result.statePath = statePath;
  result.totalPublishedAsins = Object.keys(state.publishedAsins).length;
  result.batches = state.batches.length;
  logger.log?.(`Daily 30 ${batch.date}: ${selected.length} products → ZonCompare ${written.shardRelPath}${batch.gumroadUrl ? ` · Gumroad ${batch.gumroadUrl}` : ''}`);
  return result;
}

/** Read-only status used by the CLI + dashboard endpoint. */
export function getDailyStatus({ config, catalog }) {
  const siteRoot = config.siteRoot;
  const statePath = statePathFor(siteRoot);
  const state = loadDailyState(statePath);
  const inboxDir = path.join(siteRoot, 'automation', 'queue', 'inbox');
  const inboxFiles = fs.existsSync(inboxDir) ? fs.readdirSync(inboxDir).filter((f) => /\.(json|csv)$/i.test(f)) : [];
  const dailyDir = path.join(siteRoot, 'assets', 'data', 'daily');
  const shards = fs.existsSync(dailyDir) ? fs.readdirSync(dailyDir).filter((f) => f.endsWith('.json')).sort() : [];
  const lastBatch = state.batches[0] || null;
  const lastDate = lastBatch?.date || null;
  const today = new Date().toISOString().slice(0, 10);

  return {
    ok: true,
    today,
    datePublishNeededToday: lastDate !== today,
    lastBatch,
    totalPublishedAsins: Object.keys(state.publishedAsins).length,
    batchCount: state.batches.length,
    shardCount: shards.length,
    shards,
    inbox: { dir: path.relative(siteRoot, inboxDir), pendingFiles: inboxFiles, pendingCount: inboxFiles.length },
    pool: {
      verifiedCatalogProducts: (catalog?.products || []).length,
      extraGuideProducts: (catalog?.extraProducts || []).length
    },
    gumroad: {
      hasAccessToken: Boolean(config.gumroad.accessToken),
      shopUrl: config.gumroad.shopUrl || 'https://siraliraza.gumroad.com/',
      mode: process.env.DAILY_GUMROAD_MODE || 'batch'
    },
    amazonPaapiConfigured: Boolean(config.amazonPaaPi?.accessKey && config.amazonPaaPi?.secretKey),
    dailyPageUrl: `${config.siteBaseUrl}/products/daily.html`
  };
}
