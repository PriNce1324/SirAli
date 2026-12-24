// Compliant Amazon Associates link builder & policy guardrails

export const ASIN_REGEX = /^[A-Z0-9]{10}$/;
export const TAG_REGEX = /^[a-z0-9]+-[a-z0-9]+(-\d+)?$/i;

export function sanitizeSlug(input) {
  return String(input || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export function sanitizePlainText(input, maxLen = 120) {
  return String(input || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[<>&"'`]/g, '')
    .trim()
    .slice(0, maxLen);
}

export function normalizeAsin(asin) {
  const clean = String(asin || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!ASIN_REGEX.test(clean)) {
    throw new Error(`Invalid Amazon ASIN: "${asin}"`);
  }
  return clean;
}

export function validateAffiliateTag(tag) {
  const clean = String(tag || '').trim();
  if (!TAG_REGEX.test(clean)) {
    throw new Error(`Invalid Amazon Associates tracking ID: "${tag}"`);
  }
  return clean;
}

export function buildAmazonProductUrl(asin, affiliateTag, subTag = '') {
  const cleanAsin = normalizeAsin(asin);
  const tag = validateAffiliateTag(affiliateTag);
  const url = new URL(`https://www.amazon.com/dp/${cleanAsin}`);
  url.searchParams.set('tag', tag);
  const cleanSub = sanitizeSlug(subTag);
  if (cleanSub) {
    url.searchParams.set('ascsubtag', cleanSub);
  }
  return url.toString();
}

export function buildAmazonSearchUrl(query, affiliateTag) {
  const tag = validateAffiliateTag(affiliateTag);
  const url = new URL('https://www.amazon.com/s');
  url.searchParams.set('k', String(query || 'everyday finds').trim().slice(0, 120));
  url.searchParams.set('tag', tag);
  return url.toString();
}

export function buildBuyerLandingUrl(siteBaseUrl, kitSlug, params = {}) {
  const base = String(siteBaseUrl || 'https://zoncompare.siraliraza008.workers.dev').replace(/\/+$/, '');
  const url = new URL(`${base}/kits/thank-you.html`);
  const cleanKit = sanitizeSlug(kitSlug);
  if (cleanKit) url.searchParams.set('kit', cleanKit);
  const cleanProduct = sanitizeSlug(params.product || params.productSlug || '');
  if (cleanProduct) url.searchParams.set('product', cleanProduct);
  const cleanName = sanitizePlainText(params.name || '', 48);
  if (cleanName) url.searchParams.set('name', cleanName);
  const cleanSale = sanitizePlainText(params.saleId || '', 64);
  if (cleanSale) url.searchParams.set('sale', cleanSale);
  url.searchParams.set('src', sanitizeSlug(params.source || 'gumroad'));
  return url.toString();
}

export function buildStaticKitPageUrl(siteBaseUrl, pagePath) {
  const base = String(siteBaseUrl || 'https://zoncompare.siraliraza008.workers.dev').replace(/\/+$/, '');
  const cleanPath = String(pagePath || 'kits/index.html').replace(/^\/+/, '');
  return `${base}/${cleanPath}`;
}

export function buildTrackedGoUrl(publicBaseUrl, asin, params = {}) {
  const cleanAsin = normalizeAsin(asin);
  const base = String(publicBaseUrl || 'http://localhost:8787').replace(/\/+$/, '');
  const url = new URL(`${base}/go/${cleanAsin}`);
  if (params.kit) url.searchParams.set('kit', sanitizeSlug(params.kit));
  if (params.product) url.searchParams.set('product', sanitizeSlug(params.product));
  if (params.saleId) url.searchParams.set('sale', sanitizePlainText(params.saleId, 64));
  if (params.source) url.searchParams.set('src', sanitizeSlug(params.source));
  return url.toString();
}

/**
 * Amazon Associates Operating Agreement compliance guard:
 * Special Links (amazon.com with affiliate tag) MUST NOT be sent directly in emails.
 * Automated buyer emails must route customers to our own ZonCompare website first.
 */
export function assertNoDirectAmazonAffiliateLinks(content, label = 'email') {
  const text = String(content || '');
  const affiliateUrlPattern = /https?:\/\/(?:www\.)?amazon\.[a-z.]+\/[^\s"'<>]*[?&]tag=[a-z0-9_-]+/gi;
  const matches = text.match(affiliateUrlPattern);
  if (matches && matches.length > 0) {
    throw new Error(
      `Amazon Associates policy guard blocked direct affiliate link in ${label}: ${matches[0]}. Route buyers to ZonCompare pages instead.`
    );
  }
  return true;
}
