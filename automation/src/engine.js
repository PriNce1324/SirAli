import crypto from 'node:crypto';
import {
  buildAmazonProductUrl,
  buildBuyerLandingUrl,
  sanitizePlainText,
  sanitizeSlug
} from './affiliate.js';
import { renderBuyerEmail } from './email-templates.js';
import { GumroadClient, verifyGumroadWebhookRequest } from './gumroad.js';
import { loadCatalog, resolveKitForGumroadSale } from './kits.js';
import { sendEmail } from './mailer.js';
import { AutomationStore } from './store.js';

export class GumroadAmazonAutomation {
  constructor(config, options = {}) {
    this.config = config;
    this.catalog = options.catalog || loadCatalog(config.siteRoot);
    this.store = options.store || new AutomationStore(config.dataDir);
    this.fetchImpl = options.fetchImpl || globalThis.fetch;
    this.gumroadClient = options.gumroadClient || new GumroadClient(config.gumroad.accessToken, this.fetchImpl);
    this.enableBackgroundTimer = options.enableBackgroundTimer !== false;
    this.timer = null;
  }

  startScheduler(intervalMs = 60_000) {
    if (!this.enableBackgroundTimer || this.timer) return;
    this.timer = setInterval(() => {
      this.runDueEmailQueue().catch(() => {});
    }, intervalMs);
    if (typeof this.timer.unref === 'function') this.timer.unref();
  }

  stopScheduler() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async mirrorSaleToGoogleSheet(saleRecord) {
    if (!this.config.sheetsWebhookUrl) return { synced: false };
    try {
      const res = await this.fetchImpl(this.config.sheetsWebhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          timestamp: saleRecord.receivedAt,
          saleId: saleRecord.saleId,
          buyerName: saleRecord.fullName,
          buyerEmail: saleRecord.email,
          productName: saleRecord.productName,
          kitTitle: saleRecord.kitTitle,
          redirectUrl: saleRecord.redirectUrl,
          status: saleRecord.status
        })
      });
      return { synced: res.ok };
    } catch (err) {
      this.store.logEvent('sheets_sync_error', { error: err.message });
      return { synced: false, error: err.message };
    }
  }

  async handleGumroadWebhook({ rawBody, headers, pathSecret = '' }) {
    const verification = verifyGumroadWebhookRequest({
      rawBody,
      headers,
      pathSecret,
      config: this.config
    });

    if (!verification.ok) {
      return { status: verification.status, body: { ok: false, error: verification.error } };
    }

    const ping = verification.ping;

    // Optional API v2 verification before enrolling buyer
    if (this.config.gumroad.verifyWithApi && this.config.gumroad.accessToken && ping.isSale && ping.saleId && !ping.isTest) {
      try {
        const check = await this.gumroadClient.verifySaleActive(ping.saleId);
        if (!check.valid || check.refunded || check.chargedBack) {
          return {
            status: 200,
            body: { ok: true, ignored: true, reason: 'Gumroad API sale check indicated invalid/refunded/chargedback sale.' }
          };
        }
      } catch (err) {
        this.store.logEvent('gumroad_api_verify_error', { saleId: ping.saleId, error: err.message });
      }
    }

    // Handle refunds, disputes, cancellations
    if (ping.isRefund || ping.isDispute || ping.isCancellation) {
      const reason = ping.isRefund ? 'refund' : ping.isDispute ? 'dispute' : 'cancellation';
      const res = ping.saleId
        ? this.store.markSaleRefunded(ping.saleId, reason)
        : this.store.suppressBuyerByEmail(ping.email, reason);
      this.store.logEvent(`gumroad_${reason}`, {
        saleId: ping.saleId,
        email: ping.email,
        cancelledPendingEmails: res.cancelledCount || 0
      });
      this.store.save();
      return {
        status: 200,
        body: {
          ok: true,
          event: reason,
          saleId: ping.saleId,
          cancelledPendingEmails: res.cancelledCount || 0
        }
      };
    }

    // Handle valid sale (or test sale ping)
    const saleId = ping.saleId || `gr_${crypto.randomBytes(6).toString('hex')}`;
    if (this.store.findSaleById(saleId)) {
      return {
        status: 200,
        body: { ok: true, duplicate: true, saleId, message: 'Duplicate ping ignored (idempotent).' }
      };
    }

    const resolved = resolveKitForGumroadSale({ ...ping, saleId }, this.config, this.catalog);
    const saleRecord = {
      saleId,
      receivedAt: new Date().toISOString(),
      saleTimestamp: ping.saleTimestamp || new Date().toISOString(),
      email: ping.email,
      fullName: ping.fullName,
      productId: ping.productId,
      productPermalink: ping.productPermalink,
      productName: ping.productName,
      priceUsd: ping.priceUsd,
      currency: ping.currency,
      ipCountry: ping.ipCountry,
      isTest: ping.isTest,
      kitSlug: resolved.kit.slug,
      kitTitle: resolved.kit.title,
      ruleId: resolved.ruleId,
      matchReason: resolved.matchReason,
      redirectUrl: resolved.redirectUrl,
      staticPageUrl: resolved.staticPageUrl,
      guideUrl: resolved.guideUrl,
      receiptText: resolved.receiptText,
      status: ping.isTest ? 'test_processed' : 'active',
      refunded: false,
      amazonClicks: 0
    };

    const { created } = this.store.recordSale(saleRecord);
    if (!created) {
      return { status: 200, body: { ok: true, duplicate: true, saleId } };
    }

    // Schedule the 3-step post-purchase onboarding email sequence (unless buyer already unsubscribed)
    const buyer = this.store.getOrCreateBuyer(ping.email, ping.fullName);
    const nowMs = Date.now();
    if (buyer && !buyer.suppressed && !buyer.unsubscribed) {
      for (const seq of this.config.emailSequence || []) {
        const dueAt = new Date(nowMs + Number(seq.delayMinutes || 0) * 60_000).toISOString();
        this.store.enqueueEmailJob({
          id: crypto.randomUUID(),
          saleId,
          email: buyer.email,
          fullName: buyer.fullName,
          productName: saleRecord.productName,
          kitSlug: resolved.kit.slug,
          step: seq.step,
          dueAt,
          status: 'pending',
          createdAt: new Date(nowMs).toISOString()
        });
      }
    }

    this.store.logEvent('gumroad_sale_processed', {
      saleId,
      productName: saleRecord.productName,
      kitSlug: resolved.kit.slug,
      matchReason: resolved.matchReason,
      isTest: ping.isTest
    });
    this.store.save();

    // Deliver any immediately due emails (D0 welcome) right away
    const deliveryResults = await this.runDueEmailQueue();

    // Optional Google Sheet webhook mirror
    const sheetSync = await this.mirrorSaleToGoogleSheet(saleRecord);

    return {
      status: 200,
      body: {
        ok: true,
        duplicate: false,
        saleId,
        sale: saleRecord,
        emailsDeliveredNow: deliveryResults.sent,
        sheetSync
      }
    };
  }

  async runDueEmailQueue(nowMs = Date.now()) {
    const nowIso = new Date(nowMs).toISOString();
    const dueJobs = this.store.getDueEmailJobs(nowIso);
    const sent = [];
    const skipped = [];

    for (const job of dueJobs) {
      const buyer = this.store.state.buyers[job.email];
      const sale = this.store.findSaleById(job.saleId);

      // Double-check suppression or refund before sending!
      if (!buyer || buyer.suppressed || buyer.unsubscribed || (sale && sale.refunded)) {
        job.status = 'cancelled';
        job.cancelReason = (sale && sale.refunded) ? 'refund' : 'suppressed';
        skipped.push({ id: job.id, step: job.step, reason: job.cancelReason });
        continue;
      }

      const seqConfig = (this.config.emailSequence || []).find((s) => s.step === job.step);
      if (!seqConfig) {
        job.status = 'cancelled';
        job.cancelReason = 'unknown_step';
        continue;
      }

      const resolved = resolveKitForGumroadSale(
        {
          saleId: job.saleId,
          productId: sale?.productId || '',
          productPermalink: sale?.productPermalink || '',
          productName: sale?.productName || job.productName || ''
        },
        this.config,
        this.catalog
      );

      const unsubscribeUrl = `${this.config.publicBaseUrl}/unsubscribe?token=${encodeURIComponent(buyer.unsubscribeToken)}`;
      const rendered = renderBuyerEmail({
        step: job.step,
        buyer,
        sale: sale || { productName: job.productName },
        resolved,
        sequenceConfig: seqConfig,
        config: this.config,
        unsubscribeUrl
      });

      try {
        const delivery = await sendEmail(rendered, this.config);
        this.store.recordSentEmail(job, delivery, rendered);
        sent.push({ id: job.id, step: job.step, to: job.email, deliveryId: delivery.id });
      } catch (err) {
        job.attempts = (job.attempts || 0) + 1;
        job.lastError = err.message;
        if (job.attempts >= 3) job.status = 'failed';
        skipped.push({ id: job.id, step: job.step, error: err.message });
      }
    }

    this.store.save();
    return { processed: dueJobs.length, sent, skipped };
  }

  simulateGumroadPingPayload(overrides = {}) {
    const randomSuffix = crypto.randomBytes(3).toString('hex');
    return new URLSearchParams({
      resource_name: overrides.resourceName || 'sale',
      sale_id: overrides.saleId || `sim_${randomSuffix}`,
      sale_timestamp: new Date().toISOString(),
      seller_id: overrides.sellerId || this.config.gumroad.expectedSellerId || 'seller_zoncompare',
      product_id: overrides.productId || '',
      product_permalink: overrides.productPermalink || 'faceless-youtube-ai-cashflow',
      product_name: overrides.productName || 'Faceless YouTube AI Cashflow Guide',
      email: overrides.email || `buyer.${randomSuffix}@example.com`,
      full_name: overrides.fullName || 'Alex Khan',
      price: String(overrides.priceCents ?? 900),
      currency: 'usd',
      ip_country: 'PK',
      test: overrides.test === false ? 'false' : 'true'
    }).toString();
  }

  handleUnsubscribeToken(token) {
    const result = this.store.unsubscribeByToken(token);
    this.store.save();
    return result;
  }

  recordAmazonClick(input) {
    const asin = String(input.asin || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const entry = this.store.recordClick({
      ...input,
      asin,
      tag: this.config.amazonAssociateTag
    });
    this.store.save();
    return entry;
  }

  buildAmazonRedirectUrl(asin, meta = {}) {
    const subTag = meta.kit ? `gr_${meta.kit}` : (meta.product ? `gr_${meta.product}` : 'zoncompare');
    return buildAmazonProductUrl(asin, this.config.amazonAssociateTag, subTag);
  }

  getUnsubscribePreviewUrl(token = 'preview-token') {
    return `${this.config.publicBaseUrl}/unsubscribe?token=${encodeURIComponent(token)}`;
  }

  previewEmailTemplate({ productName, productPermalink, fullName, email, step }) {
    const resolved = resolveKitForGumroadSale(
      { productName: productName || 'Faceless YouTube AI Cashflow Guide', productPermalink: productPermalink || '' },
      this.config,
      this.catalog
    );
    const seqConfig = (this.config.emailSequence || []).find((s) => s.step === step) || this.config.emailSequence[0];
    return renderBuyerEmail({
      step: seqConfig.step,
      buyer: { fullName: fullName || 'Alex Khan', email: email || 'alex@example.com' },
      sale: { productName: productName || 'Faceless YouTube AI Cashflow Guide' },
      resolved,
      sequenceConfig: seqConfig,
      config: this.config,
      unsubscribeUrl: this.getUnsubscribePreviewUrl('preview-token')
    });
  }

  exportSalesCsv() {
    const headers = ['sale_id', 'received_at', 'buyer_name', 'buyer_email', 'product_name', 'price_usd', 'kit_slug', 'redirect_url', 'status', 'amazon_clicks'];
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = this.store.state.sales.map((s) =>
      [s.saleId, s.receivedAt, s.fullName, s.email, s.productName, s.priceUsd, s.kitSlug, s.redirectUrl, s.status, s.amazonClicks || 0]
        .map(esc)
        .join(',')
    );
    return [headers.join(','), ...rows].join('\n');
  }

  exportClicksCsv() {
    const headers = ['timestamp', 'asin', 'product_name', 'kit_slug', 'gumroad_product', 'sale_id', 'source', 'amazon_tag', 'affiliate_url'];
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = this.store.state.clicks.map((c) => {
      const url = /^[A-Z0-9]{10}$/.test(c.asin || '')
        ? buildAmazonProductUrl(c.asin, this.config.amazonAssociateTag, c.kitSlug ? `gr_${c.kitSlug}` : '')
        : '';
      return [c.timestamp, c.asin, c.productName, c.kitSlug, c.gumroadProduct, c.saleId, c.source, c.tag, url]
        .map(esc)
        .join(',');
    });
    return [headers.join(','), ...rows].join('\n');
  }

  buildAllKitLinks() {
    return this.catalog.kits.map((kit) => {
      const products = (kit.productAsins || []).map((asin) => {
        const p = this.catalog.products.find((item) => item.asin === asin);
        if (!p) return null;
        return {
          asin: p.asin,
          name: p.name,
          amazonUrl: buildAmazonProductUrl(p.asin, this.config.amazonAssociateTag, `gr_${kit.slug}`)
        };
      }).filter(Boolean);
      return {
        kitSlug: kit.slug,
        title: kit.title,
        redirectUrl: buildBuyerLandingUrl(this.config.siteBaseUrl, kit.slug, { source: 'gumroad' }),
        products
      };
    });
  }
}
