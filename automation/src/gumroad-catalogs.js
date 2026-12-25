import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { loadConfig } from './config.js';
import { loadCatalog } from './kits.js';

export const EXTRA_GUIDE_PRODUCTS = [
  {
    asin: 'B0CBJ46QZX',
    slug: 'lenovo-14-chromebook-touchscreen',
    name: 'Lenovo 14-inch Touchscreen Chromebook',
    category: 'Work & tech',
    categorySlug: 'work-tech',
    imageUrl: 'https://m.media-amazon.com/images/I/71pLH5eO6jL._AC_UL300_SR300,200_.jpg',
    catalogUrl: 'https://zoncompare.siraliraza008.workers.dev/products/b0cbj46qzx',
    amazonUrl: 'https://www.amazon.com/dp/B0CBJ46QZX?tag=topreview0a3e-20',
    buyingNote: 'Confirm RAM, storage, touchscreen specs, and included charger before ordering.',
    whyPair: 'Practical ChromeOS machine for browser-based AI workflows and everyday portability.'
  },
  {
    asin: 'B0CTMKNWF7',
    slug: 'nicepeople-adjustable-weight-bench',
    name: 'NICEPEOPLE Adjustable Weight Bench',
    category: 'Fitness & wellness',
    categorySlug: 'fitness-wellness',
    imageUrl: 'https://m.media-amazon.com/images/I/719zG2ZrQzL._AC_UL300_SR300,200_.jpg',
    catalogUrl: 'https://zoncompare.siraliraza008.workers.dev/products/b0ctmknwf7',
    amazonUrl: 'https://www.amazon.com/dp/B0CTMKNWF7?tag=topreview0a3e-20',
    buyingNote: 'Verify weight capacity, folded dimensions, and assembly hardware on the Amazon listing.',
    whyPair: 'Structured home strength bench featured in our Home Fitness Gear buying guide.'
  }
];

export function getAll20Products(catalog) {
  const base = Array.isArray(catalog?.products) ? catalog.products.slice() : [];
  const seen = new Set(base.map((p) => p.asin.toUpperCase()));
  for (const ep of EXTRA_GUIDE_PRODUCTS) {
    if (!seen.has(ep.asin.toUpperCase())) base.push(ep);
  }
  return base;
}

function escapeHtml(s) {
  return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function buildCatalogDefinitions(config, catalog) {
  const allProducts = getAll20Products(catalog);
  const siteBase = config.siteBaseUrl;
  const byCat = (slugs) => allProducts.filter((p) => slugs.includes(p.categorySlug));

  return [
    {
      id: 'all-20-amazon-finds',
      title: 'ZonCompare — Complete 20-Product Amazon Finds & Exact-Price Directory (2026)',
      permalink: 'zoncompare-all-20-amazon-finds',
      priceCents: 200,
      customizablePrice: true,
      suggestedPriceCents: 200,
      gumroadDescription: `<p>Get our complete 2026 ZonCompare Buyer Directory covering <strong>20 verified Amazon finds</strong> across Audio, Work &amp; Tech, Home &amp; Kitchen, Beauty, Tools, Outdoor, Games, and Fitness.</p><p>Every item includes buying checks, exact Amazon ASIN, and a direct 1-click deep link to check today's live Amazon price &amp; availability on ZonCompare (<a href="${siteBase}/products/index.html">${siteBase}/products/index.html</a>). <em>As an Amazon Associate we earn from qualifying purchases — you pay no extra fee.</em></p>`,
      customSummary: '20 verified Amazon finds with buying checks and 1-click live Amazon price lookup links.',
      tags: ['amazon-finds', 'buying-guide', 'gear-checklist', 'zoncompare'],
      products: allProducts
    },
    {
      id: 'audio-work-tech-catalog',
      title: 'ZonCompare — Audio, Laptop & Home Office Gear Directory (9 Products)',
      permalink: 'zoncompare-audio-tech-catalog',
      priceCents: 100,
      customizablePrice: true,
      suggestedPriceCents: 200,
      gumroadDescription: `<p>Companion buying directory for headphones, speakers, laptops, mice, smart speakers, and Wi-Fi 7 mesh systems (9 verified Amazon listings with ASINs, buying notes, and direct live-price lookup on ZonCompare). <em>As an Amazon Associate we earn from qualifying purchases.</em></p>`,
      customSummary: '9 verified audio, laptop, mouse & Wi-Fi finds with live Amazon price lookup links.',
      tags: ['headphones', 'laptop', 'home-office', 'gear-checklist'],
      products: byCat(['audio-electronics', 'work-tech'])
    },
    {
      id: 'home-everyday-catalog',
      title: `ZonCompare — Home, Kitchen, Care & Everyday Essentials Directory (${byCat(['home-kitchen', 'beauty-care', 'tools-diy', 'outdoor-living', 'games-play']).length} Products)`,
      permalink: 'zoncompare-home-everyday-catalog',
      priceCents: 100,
      customizablePrice: true,
      suggestedPriceCents: 200,
      gumroadDescription: `<p>${byCat(['home-kitchen', 'beauty-care', 'tools-diy', 'outdoor-living', 'games-play']).length} verified everyday home, kitchen, personal care, DIY tools, outdoor, and family game finds with exact buying checks and 1-click live Amazon price lookup via ZonCompare. <em>As an Amazon Associate we earn from qualifying purchases.</em></p>`,
      customSummary: 'Everyday home, kitchen, care, DIY, outdoor & game finds with live Amazon lookup.',
      tags: ['home-essentials', 'kitchen', 'diy-tools', 'buying-guide'],
      products: byCat(['home-kitchen', 'beauty-care', 'tools-diy', 'outdoor-living', 'games-play'])
    },
    {
      id: 'fitness-wellness-catalog',
      title: 'ZonCompare — Home Fitness & Wellness Gear Directory (6 Products)',
      permalink: 'zoncompare-fitness-wellness-catalog',
      priceCents: 100,
      customizablePrice: true,
      suggestedPriceCents: 200,
      gumroadDescription: `<p>6 verified home fitness finds (resistance bands, dumbbells, adjustable bench, weighted vest, and wearable weights) with safety checks and 1-click live Amazon price lookup on ZonCompare. <em>As an Amazon Associate we earn from qualifying purchases.</em></p>`,
      customSummary: '6 home fitness & wellness finds with safety checks and live Amazon price lookup.',
      tags: ['home-fitness', 'workout-gear', 'wellness', 'buying-guide'],
      products: byCat(['fitness-wellness'])
    }
  ];
}

function renderCatalogHtml({ def, siteBaseUrl, disclosureLine }) {
  const cards = def.products.map((p) => `
    <article class="card">
      <img src="${escapeHtml(p.imageUrl)}" alt="${escapeHtml(p.name)}" width="300" height="200" />
      <div class="cat">${escapeHtml(p.category)} · ASIN: <code>${escapeHtml(p.asin)}</code></div>
      <h3>${escapeHtml(p.name)}</h3>
      <p><strong>Why it makes the list:</strong> ${escapeHtml(p.whyPair)}</p>
      <p><strong>Check before ordering:</strong> ${escapeHtml(p.buyingNote)}</p>
      <p class="price-note"><strong>Exact live Amazon price:</strong> Click below to check today's live price, Prime delivery, and current seller on Amazon.</p>
      <div class="actions">
        <a class="primary" href="${escapeHtml(siteBaseUrl)}/products/index.html#${escapeHtml(p.asin)}">Open exact Amazon link &amp; live price on ZonCompare →</a>
        <a href="${escapeHtml(p.catalogUrl)}">Full ZonCompare buying notes ↗</a>
      </div>
    </article>`).join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(def.title)} | ZonCompare</title>
  <style>
    body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; line-height: 1.55; color: #1e293b; max-width: 920px; margin: 0 auto; padding: 24px 18px; background: #f6f7f9; }
    header { background: #22303f; color: #fff; padding: 24px; border-radius: 12px; margin-bottom: 18px; }
    header h1 { margin: 6px 0; font-size: 1.55rem; }
    header p { margin: 0; color: #dbe4ee; }
    .eyebrow { color: #f5a623; font-weight: 800; text-transform: uppercase; font-size: 0.78rem; letter-spacing: 1px; }
    .notice { background: #fff8e8; border: 1px solid #f3ddb0; border-left: 4px solid #f5a623; padding: 14px 16px; border-radius: 8px; font-size: 0.9rem; margin-bottom: 22px; color: #6b5416; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 18px; }
    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 18px; break-inside: avoid; }
    .card img { width: 100%; height: 180px; object-fit: contain; background: #f8fafc; border-radius: 8px; margin-bottom: 10px; }
    .cat { font-size: 0.78rem; font-weight: 700; color: #d98e0b; text-transform: uppercase; }
    .card h3 { margin: 6px 0 8px; font-size: 1.05rem; color: #0f172a; }
    .card p { margin: 6px 0; font-size: 0.92rem; }
    .price-note { background: #f0fdf4; border: 1px solid #bbf7d0; color: #166534; padding: 8px 10px; border-radius: 7px; font-size: 0.86rem; }
    .actions { display: flex; flex-direction: column; gap: 8px; margin-top: 12px; font-weight: 700; font-size: 0.9rem; }
    a { color: #22303f; }
    a.primary { display: inline-block; background: #f5a623; color: #16202b; text-decoration: none; padding: 10px 14px; border-radius: 8px; text-align: center; }
    footer { margin-top: 26px; font-size: 0.84rem; color: #475569; }
  </style>
</head>
<body>
  <header>
    <div class="eyebrow">ZonCompare · The Everyday Edit · Gumroad Digital Catalog</div>
    <h1>${escapeHtml(def.title)}</h1>
    <p>${def.products.length} verified Amazon finds with buying checks and direct 1-click live price lookup links.</p>
  </header>

  <div class="notice">
    <strong>Why prices link out to Amazon via ZonCompare:</strong> ${escapeHtml(disclosureLine)} Amazon Associates policy prohibits hardcoding stale prices or placing raw affiliate links inside PDF files — clicking any product button below opens your exact product card on ZonCompare with a 1-click link to today's live Amazon price and seller offer.
  </div>

  <div class="grid">
    ${cards}
  </div>

  <footer>
    <p><strong>ZonCompare — The Everyday Edit</strong> · As an Amazon Associate we earn from qualifying purchases (tag: <code>topreview0a3e-20</code>).</p>
    <p>Browse all 20 products online: <a href="${escapeHtml(siteBaseUrl)}/products/index.html">${escapeHtml(siteBaseUrl)}/products/index.html</a></p>
  </footer>
</body>
</html>`;
}

function renderCatalogMarkdown({ def, siteBaseUrl, disclosureLine }) {
  return [
    `# ${def.title}`,
    '',
    `Total verified products: ${def.products.length}`,
    `Browse online with live Amazon price lookup: ${siteBaseUrl}/products/index.html`,
    '',
    ...def.products.map((p) => [
      `## ${p.name}`,
      `- **Category:** ${p.category}`,
      `- **Amazon ASIN:** \`${p.asin}\``,
      `- **Why it makes the list:** ${p.whyPair}`,
      `- **Check before ordering:** ${p.buyingNote}`,
      `- **Check today's exact live Amazon price & affiliate link:** ${siteBaseUrl}/products/index.html#${p.asin}`,
      ''
    ].join('\n')),
    '---',
    disclosureLine
  ].join('\n') + '\n';
}

export function buildGumroadCatalogBundles(config = loadConfig(), catalog = loadCatalog(config.siteRoot)) {
  const defs = buildCatalogDefinitions(config, catalog);
  const outDir = path.join(config.siteRoot, 'gumroad-products', 'catalogs');
  fs.mkdirSync(outDir, { recursive: true });
  const built = [];

  for (const def of defs) {
    const stageDir = path.join(outDir, 'source', def.id);
    fs.mkdirSync(stageDir, { recursive: true });
    const htmlPath = path.join(stageDir, 'catalog.html');
    const mdPath = path.join(stageDir, 'catalog.md');
    fs.writeFileSync(htmlPath, renderCatalogHtml({ def, siteBaseUrl: config.siteBaseUrl, disclosureLine: catalog.disclosureLine }), 'utf8');
    fs.writeFileSync(mdPath, renderCatalogMarkdown({ def, siteBaseUrl: config.siteBaseUrl, disclosureLine: catalog.disclosureLine }), 'utf8');

    const zipPath = path.join(outDir, `${def.id}.zip`);
    if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
    execFileSync('zip', ['-q', '-j', zipPath, htmlPath, mdPath]);

    built.push({
      ...def,
      productCount: def.products.length,
      zipPath,
      zipRelPath: path.relative(config.siteRoot, zipPath),
      zipBytes: fs.statSync(zipPath).size,
      redirectUrl: `${config.siteBaseUrl}/products/index.html`
    });
  }

  fs.writeFileSync(
    path.join(outDir, 'catalogs-upload-plan.json'),
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        shopUrl: config.gumroad.shopUrl,
        catalogs: built.map(({ products, ...rest }) => rest)
      },
      null,
      2
    ),
    'utf8'
  );

  return built;
}
