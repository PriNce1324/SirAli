import fs from 'node:fs';
import path from 'node:path';
import { buildBuyerLandingUrl, buildStaticKitPageUrl, sanitizeSlug } from './affiliate.js';

export function loadCatalog(siteRoot) {
  const catalogPath = path.join(siteRoot, 'assets', 'data', 'catalog.json');
  return JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
}

export function findKitBySlug(catalog, kitSlug, defaultSlug = 'home-everyday-starter') {
  const clean = sanitizeSlug(kitSlug);
  return (
    catalog.kits.find((k) => k.slug === clean || k.id === clean) ||
    catalog.kits.find((k) => k.slug === defaultSlug) ||
    catalog.kits[0]
  );
}

export function getKitProducts(catalog, kitSlug, defaultSlug = 'home-everyday-starter') {
  const kit = findKitBySlug(catalog, kitSlug, defaultSlug);
  const byAsin = new Map(catalog.products.map((p) => [p.asin.toUpperCase(), p]));
  const products = (kit.productAsins || [])
    .map((asin) => byAsin.get(String(asin).toUpperCase()))
    .filter(Boolean);
  return { kit, products };
}

/**
 * Matches a Gumroad sale/product to the best configured productRule and ZonCompare Gear Kit.
 * Matching priority:
 * 1. Exact Gumroad product_id match
 * 2. Exact Gumroad product_permalink / short_product_id match
 * 3. Keyword match in product_name or permalink
 * 4. Configured defaultKitSlug
 */
export function resolveKitForGumroadSale(sale, config, catalog) {
  const productId = String(sale.productId || '').trim().toLowerCase();
  const permalink = sanitizeSlug(sale.productPermalink || '');
  const shortId = String(sale.shortProductId || '').trim().toLowerCase();
  const productName = String(sale.productName || '').toLowerCase();
  const haystack = `${permalink} ${productName}`;

  let matchedRule = null;
  let matchReason = 'default-fallback';

  for (const rule of config.productRules || []) {
    if (rule.enabled === false) continue;
    const m = rule.match || {};
    if (productId && Array.isArray(m.productIds) && m.productIds.some((id) => String(id).toLowerCase() === productId)) {
      matchedRule = rule;
      matchReason = `product_id:${productId}`;
      break;
    }
    if (permalink && Array.isArray(m.permalinks) && m.permalinks.some((p) => sanitizeSlug(p) === permalink)) {
      matchedRule = rule;
      matchReason = `permalink:${permalink}`;
      break;
    }
    if (shortId && Array.isArray(m.productIds) && m.productIds.some((id) => String(id).toLowerCase() === shortId)) {
      matchedRule = rule;
      matchReason = `short_product_id:${shortId}`;
      break;
    }
  }

  if (!matchedRule) {
    let bestScore = 0;
    const normalizedText = haystack.replace(/[-_]+/g, ' ');
    for (const rule of config.productRules || []) {
      if (rule.enabled === false) continue;
      const keywords = (rule.match && rule.match.keywords) || [];
      let score = 0;
      for (const kw of keywords) {
        const cleanKw = String(kw || '').toLowerCase().trim();
        if (!cleanKw) continue;
        const escaped = cleanKw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i');
        if (re.test(normalizedText)) {
          score += cleanKw.length;
        }
      }
      if (score > bestScore) {
        bestScore = score;
        matchedRule = rule;
        matchReason = `keyword-score:${score}`;
      }
    }
  }

  const kitSlug = (matchedRule && matchedRule.kitSlug) || config.defaultKitSlug || 'home-everyday-starter';
  const { kit, products } = getKitProducts(catalog, kitSlug, config.defaultKitSlug);
  const guidePath = (matchedRule && matchedRule.guidePath) || kit.guidePath || 'guides/index.html';
  const guideTitle = (matchedRule && matchedRule.guideTitle) || kit.guideTitle || 'ZonCompare buying guides';

  const redirectUrl = buildBuyerLandingUrl(config.siteBaseUrl, kit.slug, {
    product: permalink || sanitizeSlug(sale.productName || 'gumroad-guide'),
    name: sale.fullName ? String(sale.fullName).split(/\s+/)[0] : '',
    saleId: sale.saleId || '',
    source: 'gumroad'
  });

  const staticPageUrl = buildStaticKitPageUrl(config.siteBaseUrl, kit.pagePath);
  const guideUrl = buildStaticKitPageUrl(config.siteBaseUrl, guidePath);

  const receiptTemplate =
    (matchedRule && matchedRule.receiptCta) ||
    `Thanks for your purchase! Pair your guide with our optional ${kit.title} on ZonCompare: {{redirectUrl}} (As an Amazon Associate we earn from qualifying purchases.)`;

  let receiptText = receiptTemplate.replace(/\{\{redirectUrl\}\}/g, redirectUrl);
  if (receiptText.length > 500) {
    receiptText = receiptText.slice(0, 497) + '...';
  }

  return {
    ruleId: matchedRule ? matchedRule.id : 'default',
    ruleLabel: matchedRule ? matchedRule.label : 'Default Companion Kit',
    matchReason,
    kit,
    products,
    guidePath,
    guideTitle,
    guideUrl,
    redirectUrl,
    staticPageUrl,
    receiptText,
    welcomeTip:
      (matchedRule && matchedRule.welcomeTip) ||
      'Pick one practical step from your new guide today, and use our companion gear checklist only if something genuinely improves your setup.'
  };
}
