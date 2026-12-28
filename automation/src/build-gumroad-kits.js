import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { loadConfig } from './config.js';
import { loadCatalog } from './kits.js';
import { assertNoDirectAmazonAffiliateLinks, buildBuyerLandingUrl } from './affiliate.js';

function escapeHtml(s) {
  return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function buildPrintableChecklistHtml({ title, subtitle, gumroadUrl, kit, products, disclosureLine, staticPageUrl, redirectUrl }) {
  const cards = products.map((p) => `
    <article class="item">
      <div class="badge">${escapeHtml(p.category)}</div>
      <h3>${escapeHtml(p.name)}</h3>
      <p><strong>Why it pairs well:</strong> ${escapeHtml(p.whyPair)}</p>
      <p><strong>Check before ordering:</strong> ${escapeHtml(p.buyingNote)}</p>
      <div class="links">
        <a href="${escapeHtml(p.catalogUrl)}">View on ZonCompare ↗ (price checked on Amazon)</a>
      </div>
    </article>`).join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)} | ZonCompare Companion Guide</title>
  <style>
    body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; line-height: 1.55; color: #1e293b; max-width: 820px; margin: 0 auto; padding: 28px 20px; background: #f8fafc; }
    header { background: #22303f; color: #fff; padding: 24px; border-radius: 12px; margin-bottom: 20px; }
    header h1 { margin: 6px 0 8px; font-size: 1.65rem; }
    header p { margin: 0; color: #dbe4ee; }
    .eyebrow { text-transform: uppercase; letter-spacing: 1px; font-size: 0.78rem; color: #f5a623; font-weight: 700; }
    .notice { background: #fff; border: 1px solid #cbd5e1; border-left: 4px solid #f5a623; padding: 14px 16px; border-radius: 8px; font-size: 0.92rem; margin-bottom: 20px; }
    .tips { background: #fff; border: 1px solid #e2e8f0; padding: 18px 20px; border-radius: 10px; margin-bottom: 22px; }
    .tips h2 { margin-top: 0; font-size: 1.15rem; color: #22303f; }
    .tips li { margin-bottom: 8px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 16px; }
    .item { background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 18px; break-inside: avoid; }
    .badge { display: inline-block; font-size: 0.75rem; font-weight: 700; color: #22303f; background: #eef2f6; padding: 3px 9px; border-radius: 999px; }
    .item h3 { margin: 10px 0 8px; font-size: 1.05rem; color: #0f172a; }
    .item p { margin: 6px 0; font-size: 0.92rem; }
    .links { display: flex; gap: 14px; flex-wrap: wrap; margin-top: 12px; font-weight: 700; font-size: 0.9rem; }
    a { color: #b45309; }
    footer { margin-top: 28px; padding-top: 16px; border-top: 1px solid #cbd5e1; font-size: 0.84rem; color: #475569; }
    @media print { body { background: #fff; padding: 0; } header { background: #fff; color: #111; border: 2px solid #22303f; } header p { color: #334155; } }
  </style>
</head>
<body>
  <header>
    <div class="eyebrow">ZonCompare · The Everyday Edit · Companion Gear Checklist</div>
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(subtitle)}</p>
  </header>

  <div class="notice">
    <strong>Independent disclosure:</strong> ${escapeHtml(disclosureLine)} We do not display live Amazon prices or ratings inside this printable guide — click through to verify the exact seller offer, price, and return terms on Amazon.
  </div>

  <section class="tips">
    <h2>Quick Setup &amp; Buying Checklist</h2>
    <ul>
      ${(kit.setupTips || []).map((t) => `<li><strong>${escapeHtml(t.title)}:</strong> ${escapeHtml(t.body)}</li>`).join('\n      ')}
      <li><strong>Your Gumroad product:</strong> <a href="${escapeHtml(gumroadUrl)}">${escapeHtml(gumroadUrl)}</a></li>
      <li><strong>Interactive ZonCompare page:</strong> <a href="${escapeHtml(staticPageUrl)}">${escapeHtml(staticPageUrl)}</a></li>
    </ul>
  </section>

  <h2>Considered Finds to Compare on Amazon</h2>
  <div class="grid">
    ${cards}
  </div>

  <footer>
    <p><strong>ZonCompare — The Everyday Edit</strong> · As an Amazon Associate I earn from qualifying purchases. Amazon and the Amazon logo are trademarks of Amazon.com, Inc. or its affiliates.</p>
    <p>Companion redirect link: <a href="${escapeHtml(redirectUrl)}">${escapeHtml(redirectUrl)}</a></p>
  </footer>
</body>
</html>`;
}

function buildMarkdownChecklist({ title, subtitle, kit, products, staticPageUrl, redirectUrl, disclosureLine }) {
  const lines = [
    `# ${title}`,
    '',
    `> ${subtitle}`,
    '',
    `**Live ZonCompare page:** ${staticPageUrl}`,
    `**Buyer companion page:** ${redirectUrl}`,
    '',
    `## Quick Setup & Buying Tips`,
    ...(kit.setupTips || []).map((t) => `- **${t.title}:** ${t.body}`),
    '',
    `## Gear Checklist (Verify Price & Availability on Amazon)`,
    ...products.map((p) => [
      `### ${p.name} (${p.asin})`,
      `- **Category:** ${p.category}`,
      `- **Why it pairs well:** ${p.whyPair}`,
      `- **What to check before ordering:** ${p.buyingNote}`,
      `- **ZonCompare details (live Amazon price link lives here):** ${p.catalogUrl}`,
      ''
    ].join('\n')),
    '---',
    disclosureLine,
    'Amazon and the Amazon logo are trademarks of Amazon.com, Inc. or its affiliates.'
  ];
  return lines.join('\n') + '\n';
}

function main() {
  const config = loadConfig();
  const catalog = loadCatalog(config.siteRoot);
  const productsByAsin = new Map((catalog.products || []).map((p) => [p.asin, p]));
  const outRoot = path.join(config.siteRoot, 'gumroad-products');
  fs.mkdirSync(outRoot, { recursive: true });

  const uploadPlan = [];

  for (const rule of config.productRules || []) {
    if (!rule.gumroadUrl) continue;
    const permalink = (rule.match?.permalinks && rule.match.permalinks[0]) || rule.id;
    const productId = (rule.match?.productIds && rule.match.productIds[0]) || '';
    const cleanTitle = rule.label.replace(/\s*\([^)]*\)\s*$/, '');
    const kit = (catalog.kits || []).find((k) => k.slug === rule.kitSlug);
    if (!kit) continue;

    const kitProducts = (kit.productAsins || []).map((a) => productsByAsin.get(a)).filter(Boolean);
    const bundleName = `${kit.slug}-checklist`;
    const stageDir = path.join(outRoot, 'source', bundleName);
    fs.mkdirSync(stageDir, { recursive: true });

    const staticPageUrl = `${config.siteBaseUrl}/${kit.pagePath}`;
    const redirectUrl = buildBuyerLandingUrl(config.siteBaseUrl, kit.slug, { product: permalink, src: 'gumroad' });

    const html = buildPrintableChecklistHtml({
      title: `${cleanTitle} — Companion Gear Checklist`,
      subtitle: kit.summary,
      gumroadUrl: rule.gumroadUrl,
      kit,
      products: kitProducts,
      disclosureLine: catalog.disclosureLine,
      staticPageUrl,
      redirectUrl
    });
    const md = buildMarkdownChecklist({
      title: `${cleanTitle} — Companion Gear Checklist`,
      subtitle: kit.summary,
      kit,
      products: kitProducts,
      staticPageUrl,
      redirectUrl,
      disclosureLine: catalog.disclosureLine
    });

    // Amazon Associates Promotional Limitations: no Special Links (tag=) inside a
    // downloadable product, ebook or PDF. Buyers are routed to ZonCompare instead,
    // where the affiliate link is allowed to live.
    assertNoDirectAmazonAffiliateLinks(html, 'Gumroad checklist (html)');
    assertNoDirectAmazonAffiliateLinks(md, 'Gumroad checklist (markdown)');

    const htmlPath = path.join(stageDir, 'checklist.html');
    const mdPath = path.join(stageDir, 'checklist.md');
    fs.writeFileSync(htmlPath, html, 'utf8');
    fs.writeFileSync(mdPath, md, 'utf8');

    const zipPath = path.join(outRoot, `${bundleName}.zip`);
    if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
    execFileSync('zip', ['-q', '-j', zipPath, htmlPath, mdPath]);

    const receiptText = (rule.receiptCta || `Thanks for your order! Explore our optional ${kit.title} on ZonCompare: {{redirectUrl}} (As an Amazon Associate I earn from qualifying purchases.)`)
      .replace(/\{\{redirectUrl\}\}/g, redirectUrl)
      .slice(0, 500);

    uploadPlan.push({
      productTitle: cleanTitle,
      gumroadUrl: rule.gumroadUrl,
      gumroadProductId: productId,
      permalink,
      matchedKit: kit.title,
      redirectUrl,
      staticPageUrl,
      receiptText,
      customSummary: `Includes optional companion gear checklist from ZonCompare (tag: ${config.amazonAssociateTag}).`.slice(0, 128),
      zipFile: path.relative(config.siteRoot, zipPath),
      zipBytes: fs.statSync(zipPath).size,
      htmlSource: path.relative(config.siteRoot, htmlPath),
      markdownSource: path.relative(config.siteRoot, mdPath)
    });
  }

  // Build combined Master Pack ZIP for uploading as a standalone Gumroad lead-magnet / bonus product
  const masterStage = path.join(outRoot, 'source', 'zoncompare-gumroad-affiliate-starter-pack');
  fs.mkdirSync(masterStage, { recursive: true });
  for (const item of uploadPlan) {
    const srcDir = path.dirname(path.join(config.siteRoot, item.htmlSource));
    const dstDir = path.join(masterStage, path.basename(srcDir));
    fs.mkdirSync(dstDir, { recursive: true });
    fs.copyFileSync(path.join(srcDir, 'checklist.html'), path.join(dstDir, 'checklist.html'));
    fs.copyFileSync(path.join(srcDir, 'checklist.md'), path.join(dstDir, 'checklist.md'));
  }
  fs.writeFileSync(
    path.join(masterStage, 'README-START-HERE.md'),
    [
      '# ZonCompare — Gumroad Buyer Gear Checklists & Affiliate Automation Pack',
      '',
      'Thank you for downloading the ZonCompare Companion Gear Checklist Pack!',
      '',
      'Inside this archive:',
      ...uploadPlan.map((u) => `- **${u.productTitle}** → \`${path.basename(path.dirname(u.htmlSource))}/checklist.html\` (\`${u.redirectUrl}\`)`),
      '',
      '## Amazon Associates Transparency',
      catalog.disclosureLine,
      '',
      'Amazon and the Amazon logo are trademarks of Amazon.com, Inc. or its affiliates.'
    ].join('\n') + '\n',
    'utf8'
  );
  const masterZipPath = path.join(outRoot, 'zoncompare-gumroad-affiliate-starter-pack.zip');
  if (fs.existsSync(masterZipPath)) fs.unlinkSync(masterZipPath);
  execFileSync('zip', ['-q', '-r', masterZipPath, '.'], { cwd: masterStage });

  // Write structured upload-plan.json and human README-GUMROAD-UPLOAD.md
  fs.writeFileSync(
    path.join(outRoot, 'upload-plan.json'),
    JSON.stringify({ generatedAt: new Date().toISOString(), brand: config.brand, amazonAssociateTag: config.amazonAssociateTag, products: uploadPlan, masterZip: path.relative(config.siteRoot, masterZipPath) }, null, 2),
    'utf8'
  );

  const readmeLines = [
    '# Ready-to-Upload Gumroad Digital Products (`siraliraza.gumroad.com`)',
    '',
    `Generated: ${new Date().toISOString()} · Amazon Associates Tag: \`${config.amazonAssociateTag}\``,
    '',
    'Every ZIP in this folder is a complete, self-contained digital bonus checklist ready to upload to Gumroad — either automatically via Gumroad API v2 (`npm --prefix automation run gumroad-publish -- --apply --upload-files`) or manually inside Gumroad → Products → Content.',
    '',
    '## Ready ZIP Bundles',
    ...uploadPlan.map((u) => [
      `### ${u.productTitle}`,
      `- **Gumroad Listing:** ${u.gumroadUrl} (Product ID: \`${u.gumroadProductId}\`)`,
      `- **Upload File:** \`${u.zipFile}\` (${u.zipBytes} bytes)`,
      `- **Buyer Redirect URL:** \`${u.redirectUrl}\``,
      `- **Custom Receipt Text (≤500 chars):**`,
      `  > ${u.receiptText}`,
      `- **Custom Summary (≤128 chars):**`,
      `  > ${u.customSummary}`,
      ''
    ].join('\n')),
    '### Bonus Standalone Lead Magnet / Free+ Product',
    `- **Upload File:** \`gumroad-products/zoncompare-gumroad-affiliate-starter-pack.zip\` (${fs.statSync(masterZipPath).size} bytes)`,
    '- **Suggested Title:** ZonCompare — Gumroad Buyer Gear Checklists & Affiliate Automation Pack',
    '- **Suggested Permalink:** `zoncompare-gear-kits-pack`',
    '- **Suggested Price:** `$0+` (pay what you want, suggested `$2`)',
    ''
  ];
  fs.writeFileSync(path.join(outRoot, 'README-GUMROAD-UPLOAD.md'), readmeLines.join('\n'), 'utf8');

  console.log(`Built ${uploadPlan.length} product checklist ZIPs + 1 master pack in gumroad-products/:`);
  for (const u of uploadPlan) {
    console.log(`  ✓ ${u.zipFile} (${u.zipBytes} bytes) -> ${u.gumroadUrl}`);
  }
  console.log(`  ✓ ${path.relative(config.siteRoot, masterZipPath)} (${fs.statSync(masterZipPath).size} bytes)`);
}

main();
