import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

/**
 * Product source adapters for the Daily 30 pipeline.
 *
 * Every adapter returns the same normalized product shape:
 *   {
 *     asin, slug, name, category, categorySlug,
 *     imageUrl, catalogUrl, amazonUrl, buyingNote, whyPair,
 *     source, verified, priceHint?
 *   }
 *
 * Hard rule (Amazon Associates): we never invent ASINs, prices or images.
 * Products come from real sources only — the verified local catalog, a
 * user-supplied inbox export, Amazon PA-API 5.0, or the live ZonCompare catalog.
 */

export const ASIN_RE = /^[A-Z0-9]{10}$/;

export const CATEGORY_MAP = {
  'audio & electronics': { label: 'Audio & electronics', slug: 'audio-electronics' },
  'audio-electronics': { label: 'Audio & electronics', slug: 'audio-electronics' },
  'work & tech': { label: 'Work & tech', slug: 'work-tech' },
  'home office & tech': { label: 'Work & tech', slug: 'work-tech' },
  'work-tech': { label: 'Work & tech', slug: 'work-tech' },
  'home & kitchen': { label: 'Home & kitchen', slug: 'home-kitchen' },
  'home-kitchen': { label: 'Home & kitchen', slug: 'home-kitchen' },
  'beauty & care': { label: 'Beauty & personal care', slug: 'beauty-care' },
  'beauty-care': { label: 'Beauty & personal care', slug: 'beauty-care' },
  'tools & diy': { label: 'Tools & DIY', slug: 'tools-diy' },
  'tools-diy': { label: 'Tools & DIY', slug: 'tools-diy' },
  'outdoor & living': { label: 'Outdoor & living', slug: 'outdoor-living' },
  'outdoor-living': { label: 'Outdoor & living', slug: 'outdoor-living' },
  'games & play': { label: 'Games & play', slug: 'games-play' },
  'games-play': { label: 'Games & play', slug: 'games-play' },
  'fitness & wellness': { label: 'Fitness & wellness', slug: 'fitness-wellness' },
  'fitness-wellness': { label: 'Fitness & wellness', slug: 'fitness-wellness' }
};

export function slugify(input) {
  return String(input || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function normalizeCategory(input) {
  const key = String(input || '').trim().toLowerCase();
  return CATEGORY_MAP[key] || { label: String(input || 'Everyday finds').trim() || 'Everyday finds', slug: slugify(input || 'everyday') };
}

export function amazonUrlFor(asin, tag) {
  return `https://www.amazon.com/dp/${asin}?tag=${encodeURIComponent(tag)}`;
}

/**
 * Normalizes any loose product record (local catalog, inbox JSON/CSV, PA-API item,
 * live catalog API) into the pipeline product shape. Returns null for unusable rows.
 */
export function normalizeProduct(raw, { amazonAssociateTag, siteBaseUrl, source = 'unknown' } = {}) {
  if (!raw || typeof raw !== 'object') return null;
  const asin = String(raw.asin || raw.ASIN || raw.Asin || '').trim().toUpperCase();
  if (!ASIN_RE.test(asin)) return null;

  const name = String(raw.name || raw.title || raw.productName || raw.Name || '').trim();
  if (!name) return null;

  const cat = normalizeCategory(raw.category || raw.categorySlug || raw.category_slug || raw.Category || 'Everyday finds');
  const slug = String(raw.slug || '').trim() || slugify(name);

  const imageUrl = String(raw.imageUrl || raw.image_url || raw.image || raw.ImageUrl || '').trim();
  const tag = amazonAssociateTag || 'topreview0a3e-20';
  const base = (siteBaseUrl || 'https://zoncompare.siraliraza008.workers.dev').replace(/\/+$/, '');

  return {
    asin,
    slug,
    name,
    category: cat.label,
    categorySlug: cat.slug,
    imageUrl: /^https:\/\//i.test(imageUrl) ? imageUrl : '',
    catalogUrl: String(raw.catalogUrl || raw.catalog_url || '').trim() || `${base}/products/${asin.toLowerCase()}`,
    amazonUrl: amazonUrlFor(asin, tag),
    buyingNote:
      String(raw.buyingNote || raw.buying_note || raw.note || '').trim() ||
      'Confirm the exact model number, included accessories, seller, and shipping terms on the Amazon listing before ordering.',
    whyPair:
      String(raw.whyPair || raw.why_pair || raw.why || '').trim() ||
      'Hand-checked pick from the ZonCompare everyday edit.',
    source: String(raw.source || source),
    verified: raw.verified === true || source === 'catalog' || source === 'paapi'
  };
}

function dedupe(products) {
  const seen = new Set();
  const out = [];
  for (const p of products) {
    if (!p) continue;
    if (seen.has(p.asin)) continue;
    seen.add(p.asin);
    out.push(p);
  }
  return out;
}

/** Source 1 — the verified local catalog (`assets/data/catalog.json` + guide extras). */
export function readCatalogPool(catalog, { amazonAssociateTag, siteBaseUrl } = {}) {
  const extras = Array.isArray(catalog?.extraProducts) ? catalog.extraProducts : [];
  const rows = [...(catalog?.products || []), ...extras];
  return dedupe(
    rows.map((p) => normalizeProduct({ ...p, source: 'catalog' }, { amazonAssociateTag, siteBaseUrl, source: 'catalog' }))
  );
}

/** Parses a tiny CSV (header row + quoted fields) — no dependency needed. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  const src = String(text || '').replace(/^\uFEFF/, '');

  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"' && src[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch !== '\r') {
      field += ch;
    }
  }
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }

  const nonEmpty = rows.filter((r) => r.some((c) => String(c).trim() !== ''));
  if (!nonEmpty.length) return [];
  const header = nonEmpty[0].map((h) => String(h).trim().toLowerCase().replace(/\s+/g, '_'));
  return nonEmpty.slice(1).map((r) => Object.fromEntries(header.map((h, idx) => [h, String(r[idx] ?? '').trim()])));
}

/**
 * Source 2 — the local inbox (`automation/queue/inbox/*.json|*.csv`).
 * Drop an Amazon SiteStripe / PA-API / spreadsheet export here and the next daily
 * run picks it up. Files are archived to `automation/queue/processed/` after use.
 */
export function readInboxPool(inboxDir, { amazonAssociateTag, siteBaseUrl, archive = false } = {}) {
  if (!inboxDir || !fs.existsSync(inboxDir)) return { products: [], files: [] };
  const files = fs
    .readdirSync(inboxDir)
    .filter((f) => /\.(json|csv)$/i.test(f))
    .sort();
  const products = [];
  const used = [];

  for (const file of files) {
    const abs = path.join(inboxDir, file);
    let rows = [];
    try {
      const raw = fs.readFileSync(abs, 'utf8');
      if (/\.json$/i.test(file)) {
        const parsed = JSON.parse(raw);
        rows = Array.isArray(parsed) ? parsed : parsed.products || parsed.items || [];
      } else {
        rows = parseCsv(raw);
      }
    } catch (err) {
      used.push({ file, error: `Unreadable: ${err.message}`, count: 0 });
      continue;
    }
    const normalized = rows
      .map((r) => normalizeProduct({ ...r, source: 'inbox' }, { amazonAssociateTag, siteBaseUrl, source: 'inbox' }))
      .filter(Boolean);
    products.push(...normalized);
    used.push({ file, count: normalized.length });

    if (archive && normalized.length) {
      const processedDir = path.join(path.dirname(inboxDir), 'processed');
      fs.mkdirSync(processedDir, { recursive: true });
      try {
        fs.renameSync(abs, path.join(processedDir, `${new Date().toISOString().slice(0, 10)}-${file}`));
      } catch {
        /* best effort */
      }
    }
  }

  return { products: dedupe(products), files: used };
}

/* ------------------------------------------------------------------ *
 * Source 3 — Amazon Product Advertising API 5.0 (real ASINs + live prices)
 * Only used when AMAZON_PAAPI_ACCESS_KEY / AMAZON_PAAPI_SECRET_KEY are set.
 * ------------------------------------------------------------------ */

function sha256Hex(payload) {
  return crypto.createHash('sha256').update(payload, 'utf8').digest('hex');
}

function hmac(key, payload) {
  return crypto.createHmac('sha256', key).update(payload, 'utf8').digest();
}

/**
 * Generic AWS Signature V4 signer (PA-API 5.0 requires SigV4, service ProductAdvertisingAPI).
 */
export function signAwsV4({ method = 'POST', url, headers = {}, body = '', accessKey, secretKey, region = 'us-east-1', service = 'ProductAdvertisingAPI', now = new Date() }) {
  const parsed = new URL(url);
  const amzDate = `${now.toISOString().replace(/[-:]/g, '').split('.')[0]}Z`;
  const dateStamp = amzDate.slice(0, 8);

  const signedHeaderMap = {
    ...headers,
    host: parsed.host,
    'x-amz-date': amzDate
  };
  // content-length must not be signed but must be present for the request.
  delete signedHeaderMap['content-length'];
  delete signedHeaderMap['Content-Length'];

  const sortedKeys = Object.keys(signedHeaderMap)
    .map((k) => k.toLowerCase())
    .sort();
  const lowerMap = Object.fromEntries(Object.entries(signedHeaderMap).map(([k, v]) => [k.toLowerCase(), String(v).trim()]));

  const canonicalHeaders = sortedKeys.map((k) => `${k}:${lowerMap[k]}\n`).join('');
  const signedHeaders = sortedKeys.join(';');
  const payloadHash = sha256Hex(body);

  const canonicalRequest = [method.toUpperCase(), parsed.pathname || '/', parsed.search.replace(/^\?/, ''), canonicalHeaders, signedHeaders, payloadHash].join('\n');
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, credentialScope, sha256Hex(canonicalRequest)].join('\n');

  const kDate = hmac(`AWS4${secretKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  const kSigning = hmac(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');

  return {
    amzDate,
    authorization: `AWS4-HMAC-SHA256 Credential=${accessKey}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    signedHeaders: lowerMap
  };
}

function paapiPickImage(item) {
  const imgs = item?.Images?.Primary;
  return imgs?.Large?.URL || imgs?.Medium?.URL || imgs?.Small?.URL || '';
}

/**
 * Source 3 — SearchItems call. Returns normalized products carrying a real live price hint.
 */
export async function fetchPaapiProducts({ keywords, limit = 10, config, fetchImpl = globalThis.fetch, searchIndex = 'All' }) {
  const { accessKey, secretKey, partnerTag, marketplace = 'www.amazon.com' } = config.amazonPaaPi || {};
  if (!accessKey || !secretKey) {
    return { configured: false, products: [], errors: ['PA-API 5.0 credentials not configured.'] };
  }
  const host = marketplace === 'www.amazon.co.uk' ? 'webservices.amazon.co.uk' : marketplace === 'www.amazon.ca' ? 'webservices.amazon.ca' : 'webservices.amazon.com';
  const url = `https://${host}/paapi5/searchitems`;
  const body = JSON.stringify({
    Keywords: keywords,
    SearchIndex: searchIndex,
    ItemCount: Math.min(10, Math.max(1, limit)),
    PartnerTag: partnerTag,
    PartnerType: 'Associates',
    Marketplace: marketplace,
    Resources: ['ItemInfo.Title', 'ItemInfo.Features', 'Images.Primary.Large', 'Images.Primary.Medium', 'Offers.Listings.Price', 'ItemInfo.ByLineInfo']
  });

  const sig = signAwsV4({
    method: 'POST',
    url,
    body,
    accessKey,
    secretKey,
    headers: {
      'content-encoding': 'amz-1.0',
      'content-type': 'application/json; charset=utf-8',
      'x-amz-target': 'com.amazon.paapi5.v1.ProductAdvertisingAPIv1.SearchItems'
    }
  });

  let res;
  try {
    res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        ...sig.signedHeaders,
        authorization: sig.authorization,
        'content-encoding': 'amz-1.0',
        'content-type': 'application/json; charset=utf-8',
        'x-amz-target': 'com.amazon.paapi5.v1.ProductAdvertisingAPIv1.SearchItems'
      },
      body
    });
  } catch (err) {
    return { configured: true, products: [], errors: [`PA-API request failed: ${err.message}`] };
  }

  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = json?.Errors?.map((e) => `${e.Code}: ${e.Message}`).join('; ') || res.statusText;
    return { configured: true, products: [], errors: [`PA-API ${res.status} — ${msg}`] };
  }

  const items = json?.SearchResult?.Items || [];
  const products = items
    .map((item) => {
      const price = item?.Offers?.Listings?.[0]?.Price;
      const p = normalizeProduct(
        {
          asin: item.ASIN,
          name: item?.ItemInfo?.Title?.DisplayValue || '',
          category: keywords,
          imageUrl: paapiPickImage(item),
          buyingNote: 'Live Amazon listing data — confirm seller, model number and included accessories before ordering.',
          priceHint: price ? `${price.DisplayAmount}` : ''
        },
        { amazonAssociateTag: config.amazonAssociateTag, siteBaseUrl: config.siteBaseUrl, source: 'paapi' }
      );
      if (p && price?.DisplayAmount) p.priceHint = price.DisplayAmount;
      return p;
    })
    .filter(Boolean);

  return { configured: true, products, errors: [] };
}

/** Source 4 — the live ZonCompare catalog API (optional, graceful). */
export async function fetchRemoteCatalog({ siteBaseUrl, fetchImpl = globalThis.fetch, timeoutMs = 8000 } = {}) {
  const base = String(siteBaseUrl || '').replace(/\/+$/, '');
  if (!base) return { products: [], errors: ['No siteBaseUrl configured.'] };
  const candidates = [`${base}/api/products?limit=1000`, `${base}/assets/data/catalog.json`];
  const errors = [];

  for (const url of candidates) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const res = await fetchImpl(url, { signal: controller?.signal, headers: { Accept: 'application/json' } });
      if (!res.ok) {
        errors.push(`${url} → HTTP ${res.status}`);
        continue;
      }
      const json = await res.json();
      const rows = Array.isArray(json) ? json : json.products || json.items || [];
      const products = rows
        .map((r) => normalizeProduct({ ...r, source: 'remote' }, { amazonAssociateTag: 'topreview0a3e-20', siteBaseUrl: base, source: 'remote' }))
        .filter(Boolean);
      if (products.length) return { products: dedupe(products), errors };
      errors.push(`${url} → no usable products`);
    } catch (err) {
      errors.push(`${url} → ${err.message}`);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  return { products: [], errors };
}

/**
 * Collects and de-duplicates candidates from every enabled source, in priority order:
 *   inbox → verified catalog → PA-API → live remote catalog
 * Returns candidates plus a per-source report so the CLI can print an honest summary.
 */
export async function collectSourceProducts({ config, catalog, inboxDir, includeRemote = true, paapiKeywords = [], fetchImpl }) {
  const opts = { amazonAssociateTag: config.amazonAssociateTag, siteBaseUrl: config.siteBaseUrl };
  const report = [];
  const all = [];

  const inbox = readInboxPool(inboxDir, { ...opts, archive: false });
  all.push(...inbox.products);
  report.push({ source: 'inbox', count: inbox.products.length, detail: inbox.files });

  const local = readCatalogPool(catalog, opts);
  all.push(...local);
  report.push({ source: 'catalog', count: local.length, detail: [] });

  const paapiConfigured = Boolean(config.amazonPaaPi?.accessKey && config.amazonPaaPi?.secretKey);
  if (paapiConfigured && paapiKeywords.length) {
    const seen = new Set(all.map((p) => p.asin));
    const found = [];
    const errors = [];
    for (const keywords of paapiKeywords) {
      const res = await fetchPaapiProducts({ keywords, limit: 10, config, fetchImpl });
      found.push(...res.products.filter((p) => !seen.has(p.asin) && (seen.add(p.asin), true)));
      errors.push(...res.errors);
    }
    all.push(...found);
    report.push({ source: 'paapi', count: found.length, detail: errors });
  } else {
    report.push({
      source: 'paapi',
      count: 0,
      detail: [paapiConfigured ? 'No PA-API keywords provided.' : 'PA-API 5.0 not configured (needs AMAZON_PAAPI_ACCESS_KEY + AMAZON_PAAPI_SECRET_KEY).']
    });
  }

  if (includeRemote) {
    const remote = await fetchRemoteCatalog({ siteBaseUrl: config.siteBaseUrl, fetchImpl });
    all.push(...remote.products);
    report.push({ source: 'remote', count: remote.products.length, detail: remote.errors });
  }

  return { products: dedupe(all), report };
}
