import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Parses Gumroad's application/x-www-form-urlencoded Ping / Resource Subscription payload.
 * Preserves nested bracketed keys such as url_params[source] or custom_fields[name].
 */
export function parseGumroadPing(rawBody) {
  const params = new URLSearchParams(rawBody);
  const flat = {};
  const nested = {};

  for (const [rawKey, value] of params.entries()) {
    const bracket = rawKey.match(/^([^\[]+)\[([^\]]+)\]$/);
    if (bracket) {
      const parent = bracket[1];
      const child = bracket[2];
      if (!nested[parent] || typeof nested[parent] !== 'object') nested[parent] = {};
      nested[parent][child] = value;
    } else {
      flat[rawKey] = value;
    }
  }

  const parseBool = (v) => String(v || '').toLowerCase() === 'true';
  const priceCents = flat.price !== undefined && flat.price !== '' ? Number(flat.price) : 0;

  const resourceName = (flat.resource_name || (parseBool(flat.refunded) ? 'refund' : 'sale')).toLowerCase();
  const isRefund = resourceName === 'refund' || parseBool(flat.refunded);
  const isDispute = resourceName === 'dispute';
  const isCancellation = resourceName === 'cancellation' || resourceName === 'subscription_ended';
  const isDisputeWon = resourceName === 'dispute_won';

  return {
    resourceName,
    isRefund,
    isDispute,
    isCancellation,
    isDisputeWon,
    isSale: !isRefund && !isDispute && !isCancellation && !isDisputeWon,
    isTest: parseBool(flat.test),
    isRecurringCharge: parseBool(flat.is_recurring_charge) || parseBool(flat.is_recurring_billing),
    refunded: isRefund,
    disputed: isDispute,
    saleId: flat.sale_id || '',
    orderNumber: flat.order_number || '',
    saleTimestamp: flat.sale_timestamp || new Date().toISOString(),
    sellerId: flat.seller_id || '',
    productId: flat.product_id || '',
    shortProductId: flat.short_product_id || '',
    productPermalink: flat.product_permalink || '',
    productName: flat.product_name || 'Gumroad Digital Guide',
    email: (flat.email || '').trim().toLowerCase(),
    fullName: (flat.full_name || '').trim(),
    purchaserId: flat.purchaser_id || '',
    subscriptionId: flat.subscription_id || '',
    ipCountry: flat.ip_country || '',
    priceCents: Number.isFinite(priceCents) ? priceCents : 0,
    priceUsd: Number.isFinite(priceCents) ? Number((priceCents / 100).toFixed(2)) : 0,
    currency: (flat.currency || 'usd').toUpperCase(),
    recurrence: flat.recurrence || '',
    offerCode: flat.offer_code || '',
    licenseKey: flat.license_key || '',
    retryCount: flat.retry_count ? Number(flat.retry_count) : 0,
    urlParams: nested.url_params || {},
    variants: nested.variants || {},
    customFields: nested.custom_fields || {},
    raw: flat
  };
}

/**
 * Verifies Gumroad HMAC-SHA256 Ping signature header:
 *   X-Gumroad-Signature: t=<unix_seconds>,v1=<hex_hmac_sha256_of_"t.rawBody">
 */
export function verifyGumroadSignature(rawBody, signatureHeader, secret, toleranceSeconds = 300, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (!secret) {
    return { valid: true, mode: 'unconfigured-secret', reason: 'No GUMROAD_WEBHOOK_SECRET configured (dev mode).' };
  }
  if (!signatureHeader || typeof signatureHeader !== 'string') {
    return { valid: false, mode: 'hmac-sha256', reason: 'Missing X-Gumroad-Signature header.' };
  }

  const parts = Object.fromEntries(
    signatureHeader
      .split(',')
      .map((segment) => segment.trim())
      .map((segment) => {
        const idx = segment.indexOf('=');
        return idx === -1 ? [segment, ''] : [segment.slice(0, idx), segment.slice(idx + 1)];
      })
  );

  const timestamp = Number(parts.t);
  const providedHex = String(parts.v1 || '').toLowerCase();

  if (!Number.isFinite(timestamp) || !providedHex) {
    return { valid: false, mode: 'hmac-sha256', reason: 'Malformed X-Gumroad-Signature header.' };
  }

  if (Math.abs(nowSeconds - timestamp) > toleranceSeconds) {
    return { valid: false, mode: 'hmac-sha256', reason: 'Signature timestamp outside allowed clock tolerance.' };
  }

  const signedPayload = `${timestamp}.${rawBody}`;
  const expectedHex = crypto.createHmac('sha256', secret).update(signedPayload, 'utf8').digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  let providedBuf;
  try {
    providedBuf = Buffer.from(providedHex, 'hex');
  } catch {
    return { valid: false, mode: 'hmac-sha256', reason: 'Signature is not valid hex.' };
  }

  if (expectedBuf.length !== providedBuf.length || !crypto.timingSafeEqual(expectedBuf, providedBuf)) {
    return { valid: false, mode: 'hmac-sha256', reason: 'Invalid HMAC-SHA256 signature.' };
  }

  return { valid: true, mode: 'hmac-sha256', reason: 'Valid Gumroad HMAC-SHA256 signature.' };
}

export function signGumroadPayload(rawBody, secret, timestamp = Math.floor(Date.now() / 1000)) {
  const sig = crypto.createHmac('sha256', secret).update(`${timestamp}.${rawBody}`, 'utf8').digest('hex');
  return `t=${timestamp},v1=${sig}`;
}

export function constantTimeEquals(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifyGumroadWebhookRequest({ rawBody, headers, pathSecret, config }) {
  const webhookSecret = config.gumroad.webhookSecret;
  const expectedPathSecret = config.gumroad.pingPathSecret;
  const expectedSellerId = config.gumroad.expectedSellerId;
  const tolerance = config.gumroad.signatureToleranceSeconds || 300;

  // 1. Verify HMAC-SHA256 signature if configured
  if (webhookSecret) {
    const headerSig = headers['x-gumroad-signature'] || headers['X-Gumroad-Signature'];
    const sigCheck = verifyGumroadSignature(rawBody, headerSig, webhookSecret, tolerance);
    if (!sigCheck.valid) {
      return { ok: false, status: 401, error: sigCheck.reason };
    }
  }

  // 2. Verify path secret if configured
  if (expectedPathSecret) {
    if (!constantTimeEquals(pathSecret || '', expectedPathSecret)) {
      return { ok: false, status: 404, error: 'Invalid webhook path secret.' };
    }
  }

  // 3. Parse payload
  const ping = parseGumroadPing(rawBody);

  // 4. Optional seller_id pinning
  if (expectedSellerId && ping.sellerId && !constantTimeEquals(ping.sellerId, expectedSellerId)) {
    return { ok: false, status: 403, error: 'seller_id mismatch.' };
  }

  if (!ping.saleId && !ping.email) {
    return { ok: false, status: 400, error: 'Missing sale_id and email in Gumroad ping payload.' };
  }

  return { ok: true, status: 200, ping };
}

/**
 * Public unauthenticated Gumroad product JSON endpoint (GET /l/:permalink.json).
 * Works for any published Gumroad product without an API key.
 */
export async function getPublicGumroadProductJson(shopUrl, permalink, fetchImpl = globalThis.fetch) {
  const cleanShop = String(shopUrl || 'https://siraliraza.gumroad.com').replace(/\/+$/, '');
  const cleanSlug = String(permalink || '').replace(/^\/+/, '').replace(/\.json$/i, '');
  if (!cleanSlug) throw new Error('Missing Gumroad product permalink.');
  const url = `${cleanShop}/l/${encodeURIComponent(cleanSlug)}.json`;
  const res = await fetchImpl(url, { headers: { Accept: 'application/json' } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`Public Gumroad JSON ${url} failed (${res.status}): ${data.message || res.statusText}`);
  }
  return data;
}

/**
 * Official 2026 Gumroad REST API v2 client (native fetch, zero dependencies).
 * Docs: https://gumroad.com/api
 */
export class GumroadClient {
  constructor(accessToken, fetchImpl = globalThis.fetch) {
    this.accessToken = String(accessToken || '').trim();
    this.fetch = fetchImpl;
    this.baseUrl = 'https://api.gumroad.com/v2';
  }

  ensureToken() {
    if (!this.accessToken) {
      throw new Error(
        'Missing GUMROAD_ACCESS_TOKEN. Create one in Gumroad -> Settings -> Advanced -> Applications, paste GUMROAD_ACCESS_TOKEN=... into your local automation/.env file (never share tokens in chat), then re-run.'
      );
    }
  }

  async request(method, endpoint, formBody = null) {
    this.ensureToken();
    const url = new URL(`${this.baseUrl}${endpoint}`);
    const headers = {
      Authorization: `Bearer ${this.accessToken}`,
      Accept: 'application/json'
    };

    const init = { method, headers };
    if (formBody && (method === 'POST' || method === 'PUT')) {
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
      const cleanBody = { access_token: this.accessToken };
      for (const [k, v] of Object.entries(formBody)) {
        if (v !== undefined && v !== null) {
          cleanBody[k] = Array.isArray(v) ? JSON.stringify(v) : String(v);
        }
      }
      init.body = new URLSearchParams(cleanBody).toString();
    } else {
      url.searchParams.set('access_token', this.accessToken);
    }

    const res = await this.fetch(url.toString(), init);
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.success === false) {
      throw new Error(`Gumroad API ${method} ${endpoint} failed (${res.status}): ${json.message || res.statusText}`);
    }
    return json;
  }

  async listProducts() {
    return this.request('GET', '/products');
  }

  async getProduct(productId) {
    return this.request('GET', `/products/${encodeURIComponent(productId)}`);
  }

  async getSale(saleId) {
    return this.request('GET', `/sales/${encodeURIComponent(saleId)}`);
  }

  async verifySaleActive(saleId) {
    const data = await this.getSale(saleId);
    const sale = data.sale || {};
    return {
      valid: Boolean(data.success && sale.id),
      refunded: Boolean(sale.refunded),
      chargedBack: Boolean(sale.chargedback),
      sale
    };
  }

  /**
   * Creates a digital product on Gumroad via POST /v2/products.
   */
  async createProduct({
    name,
    description,
    customPermalink,
    priceCents = 200,
    currency = 'usd',
    customizablePrice = false,
    suggestedPriceCents = null,
    customSummary = '',
    tags = [],
    draft = false
  }) {
    const payload = {
      native_type: 'digital',
      name,
      description: description || '',
      price: String(Math.max(0, Math.round(Number(priceCents || 0)))),
      price_currency_type: currency,
      customizable_price: customizablePrice ? 'true' : 'false',
      draft: draft ? 'true' : 'false'
    };
    if (customPermalink) payload.custom_permalink = String(customPermalink).toLowerCase().replace(/[^a-z0-9_-]/g, '');
    if (suggestedPriceCents !== null && suggestedPriceCents !== undefined) {
      payload.suggested_price_cents = String(Math.round(Number(suggestedPriceCents)));
    }
    if (customSummary) payload.custom_summary = String(customSummary).slice(0, 128);
    if (Array.isArray(tags) && tags.length) payload.tags = tags.slice(0, 10);

    return this.request('POST', '/products', payload);
  }

  /**
   * Updates an existing Gumroad product via PUT /v2/products/:id (2026 API v2 fields).
   * Note: uses custom_receipt_text (<=500 chars) and custom_view_content_button_text (<=26 chars);
   * omits deprecated custom_receipt and never injects direct Amazon affiliate URLs into receipts.
   */
  async updateProduct(productId, fields = {}) {
    const payload = {};
    if (fields.customReceiptText !== undefined) {
      const text = String(fields.customReceiptText).slice(0, 500);
      if (/amazon\.com\/[^"'<>]*tag=/i.test(text)) {
        throw new Error('Amazon Associates policy guard blocked direct Amazon affiliate link in Gumroad receipt.');
      }
      payload.custom_receipt_text = text;
    }
    if (fields.buttonText) {
      payload.custom_view_content_button_text = String(fields.buttonText).slice(0, 26);
    }
    if (fields.customSummary !== undefined) {
      payload.custom_summary = String(fields.customSummary).slice(0, 128);
    }
    if (fields.description !== undefined) {
      if (/amazon\.com\/[^"'<>]*tag=/i.test(String(fields.description))) {
        throw new Error('Amazon Associates policy guard blocked direct Amazon affiliate link in Gumroad description.');
      }
      payload.description = String(fields.description);
    }
    if (fields.customHtml !== undefined) {
      payload.custom_html = String(fields.customHtml);
    }
    return this.request('PUT', `/products/${encodeURIComponent(productId)}`, payload);
  }

  async updateProductReceipt(productId, customReceiptText, buttonText = 'Open Guide') {
    return this.updateProduct(productId, { customReceiptText, buttonText });
  }

  async publishProduct(productId) {
    return this.request('PUT', `/products/${encodeURIComponent(productId)}/enable`);
  }

  /**
   * Official Gumroad API v2 4-step file upload flow:
   *   1. POST /v2/files/presign
   *   2. PUT bytes to each part's presigned_url (captures ETag)
   *   3. POST /v2/files/complete
   *   Returns canonical file_url ready to attach to a product.
   */
  async uploadLocalFile(filePath) {
    this.ensureToken();
    const absPath = path.resolve(filePath);
    if (!fs.existsSync(absPath)) {
      throw new Error(`File not found: ${absPath}`);
    }
    const fileBuf = fs.readFileSync(absPath);
    const filename = path.basename(absPath);
    const presign = await this.request('POST', '/files/presign', {
      filename,
      file_size: String(fileBuf.length)
    });

    const parts = presign.parts || [];
    const partSize = 100 * 1024 * 1024;
    const completedParts = [];

    for (const part of parts) {
      const start = (part.part_number - 1) * partSize;
      const end = Math.min(start + partSize, fileBuf.length);
      const chunk = fileBuf.subarray(start, end);
      const putRes = await this.fetch(part.presigned_url, {
        method: 'PUT',
        body: chunk
      });
      if (!putRes.ok) {
        throw new Error(`Gumroad S3 part ${part.part_number} upload failed (${putRes.status})`);
      }
      const etag = putRes.headers.get('etag') || putRes.headers.get('ETag') || '';
      completedParts.push({ part_number: part.part_number, etag });
    }

    await this.request('POST', '/files/complete', {
      upload_id: presign.upload_id,
      key: presign.key,
      parts: JSON.stringify(completedParts)
    });

    return { filename, fileUrl: presign.file_url, size: fileBuf.length };
  }

  async listSubscribers(productId) {
    return this.request('GET', `/products/${encodeURIComponent(productId)}/subscribers`);
  }

  async registerResourceSubscription(resourceName, postUrl) {
    return this.request('POST', '/resource_subscriptions', {
      resource_name: resourceName,
      post_url: postUrl
    });
  }
}
