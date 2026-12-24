import crypto from 'node:crypto';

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

  // 2. Verify path secret if configured (either HMAC secret or path secret must be satisfied)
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
 * Minimal Gumroad REST API v2 client (native fetch, zero dependencies).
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
      throw new Error('Missing GUMROAD_ACCESS_TOKEN. Create one in Gumroad -> Settings -> Advanced -> Applications.');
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
      const params = new URLSearchParams({ access_token: this.accessToken, ...formBody });
      init.body = params.toString();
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

  async updateProductReceipt(productId, customReceiptText, buttonText = '') {
    const payload = {
      custom_receipt_text: String(customReceiptText || '').slice(0, 500),
      custom_receipt: String(customReceiptText || '').slice(0, 500)
    };
    if (buttonText) {
      payload.custom_view_content_button_text = String(buttonText).slice(0, 26);
    }
    return this.request('PUT', `/products/${encodeURIComponent(productId)}`, payload);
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
