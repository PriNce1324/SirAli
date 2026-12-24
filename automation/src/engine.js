import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import {
  assertNoDirectAmazonAffiliateLinks,
  buildAmazonProductUrl,
  buildBuyerLandingUrl,
  normalizeAsin
} from './affiliate.js';
import { renderBuyerEmail } from './email-templates.js';
import {
  getPublicGumroadProductJson,
  GumroadClient,
  parseGumroadPing,
  verifyGumroadWebhookRequest
} from './gumroad.js';
import { resolveKitForGumroadSale } from './kits.js';
import { Mailer } from './mailer.js';
import { JsonStore } from './store.js';

export class GumroadAmazonAutomation {
  constructor(config, options = {}) {
    this.config = config;
    this.catalog = options.catalog;
    this.store = new JsonStore(config.dataDir);
    this.mailer = new Mailer(config, this.store.outboxDir);
    this.now = options.now || (() => Date.now());
    this.enableBackgroundTimer = options.enableBackgroundTimer !== false;
    this._timer = null;
  }

  startScheduler(intervalMs = 60_000) {
    if (this._timer || !this.enableBackgroundTimer) return;
    this._timer = setInterval(() => {
      this.runDueEmailQueue().catch((err) => {
        this.store.logEvent('scheduler_error', { message: err.message });
        this.store.save();
      });
    }, intervalMs);
    if (this._timer.unref) this._timer.unref();
  }

  stopScheduler() {
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
  }

  buildUnsubscribeToken(email) {
    const secret = this.config.gumroad.webhookSecret || this.config.gumroad.pingPathSecret || 'zoncompare-local-unsub';
    return crypto.createHmac('sha256', secret).update(String(email || '').toLowerCase(), 'utf8').digest('hex').slice(0, 24);
  }

  verifyUnsubscribeToken(email, token) {
    const expected = this.buildUnsubscribeToken(email);
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(String(token || ''), 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  buildUnsubscribeUrl(email) {
    const token = this.buildUnsubscribeToken(email);
    return `${this.config.publicBaseUrl}/unsubscribe?email=${encodeURIComponent(email)}&token=${encodeURIComponent(token)}`;
  }

  buildAllKitLinks() {
    const productsByAsin = new Map((this.catalog?.products || []).map((p) => [p.asin, p]));
    return (this.catalog?.kits || []).map((kit) => ({
      kitSlug: kit.slug,
      title: kit.title,
      pagePath: kit.pagePath,
      staticPageUrl: `${this.config.siteBaseUrl}/${kit.pagePath}`,
      redirectUrl: buildBuyerLandingUrl(this.config.siteBaseUrl, kit.slug, { src: 'gumroad' }),
      products: (kit.productAsins || [])
        .map((asin) => productsByAsin.get(asin))
        .filter(Boolean)
        .map((p) => ({
          asin: p.asin,
          name: p.name,
          catalogUrl: p.catalogUrl,
          amazonUrl: buildAmazonProductUrl(p.asin, this.config.amazonAssociateTag, `gr_${kit.slug}`)
        }))
    }));
  }

  buildGumroadUploadPlan() {
    const productsByAsin = new Map((this.catalog?.products || []).map((p) => [p.asin, p]));
    const gumroadKitsDir = path.join(this.config.siteRoot, 'gumroad-products');
    const filesByPrefix = fs.existsSync(gumroadKitsDir) ? fs.readdirSync(gumroadKitsDir) : [];

    return (this.config.productRules || [])
      .filter((rule) => rule.gumroadUrl)
      .map((rule) => {
        const permalink = (rule.match?.permalinks && rule.match.permalinks[0]) || rule.id;
        const productId = (rule.match?.productIds && rule.match.productIds[0]) || '';
        const cleanTitle = rule.label.replace(/\s*\([^)]*\)\s*$/, '');
        const resolved = resolveKitForGumroadSale(
          { productId, productPermalink: permalink, productName: cleanTitle },
          this.config,
          this.catalog
        );
        const firstAsin = resolved.kit?.productAsins?.[0] || 'B09HM94VDS';
        const companionZip = filesByPrefix.find((f) => f.endsWith('.zip') && f.includes(resolved.kit.slug)) || '';
        const summary = `Includes optional companion gear checklist from ZonCompare (tag: ${this.config.amazonAssociateTag}).`.slice(0, 128);
        const descriptionCallout = `<p><strong>Companion Gear Checklist:</strong> Pair your download with our independent <a href="${resolved.staticPageUrl}">${resolved.kit.title}</a> on ZonCompare. <em>As an Amazon Associate we earn from qualifying purchases — you pay no extra fee.</em></p>`;

        return {
          ruleId: rule.id,
          label: rule.label,
          title: cleanTitle,
          gumroadUrl: rule.gumroadUrl,
          productId,
          permalink,
          priceUsd: rule.priceUsd ?? 2,
          kitSlug: resolved.kit.slug,
          kitTitle: resolved.kit.title,
          firstProductAsin: firstAsin,
          firstProductName: productsByAsin.get(firstAsin)?.name || firstAsin,
          redirectUrl: resolved.redirectUrl,
          staticPageUrl: resolved.staticPageUrl,
          custom_receipt_text: resolved.receiptText.slice(0, 500),
          custom_view_content_button_text: 'Open Guide',
          custom_summary: summary,
          descriptionCallout,
          companionZip: companionZip ? path.join(gumroadKitsDir, companionZip) : ''
        };
      });
  }

  async verifyLiveGumroadProducts(fetchImpl = globalThis.fetch) {
    const shopUrl = this.config.gumroad.shopUrl || 'https://siraliraza.gumroad.com/';
    const plan = this.buildGumroadUploadPlan();
    const results = [];

    for (const item of plan) {
      try {
        const live = await getPublicGumroadProductJson(shopUrl, item.permalink, fetchImpl);
        const idMatches = !item.productId || !live.id || live.id === item.productId;
        results.push({
          ok: true,
          permalink: item.permalink,
          url: item.gumroadUrl,
          expectedProductId: item.productId,
          liveProductId: live.id || '',
          idMatches,
          liveName: live.name || '',
          published: live.is_published !== false,
          priceFormatted: live.price_formatted || '',
          isPayWhatYouWant: Boolean(live.is_pay_what_you_want),
          matchedKit: item.kitTitle,
          redirectUrl: item.redirectUrl,
          receiptText: item.custom_receipt_text
        });
      } catch (err) {
        results.push({
          ok: false,
          permalink: item.permalink,
          url: item.gumroadUrl,
          expectedProductId: item.productId,
          matchedKit: item.kitTitle,
          error: err.message
        });
      }
    }
    return {
      ok: true,
      shopUrl,
      checkedAt: new Date().toISOString(),
      products: results
    };
  }

  simulateGumroadPingPayload({
    saleId = `TEST_${Date.now()}`,
    productName = 'MapLeads Pro — Google Maps Lead Extractor',
    productPermalink = 'mapleadspro',
    productId = 'ahrcxf',
    email = 'alex.buyer@example.com',
    fullName = 'Alex Khan',
    priceCents = 200,
    isTest = true
  } = {}) {
    return new URLSearchParams({
      resource_name: 'sale',
      sale_id: saleId,
      sale_timestamp: new Date(this.now()).toISOString(),
      product_id: productId,
      product_permalink: productPermalink,
      product_name: productName,
      email,
      full_name: fullName,
      price: String(priceCents),
      currency: 'usd',
      refunded: 'false',
      test: isTest ? 'true' : 'false'
    }).toString();
  }

  async handleGumroadWebhook({ rawBody, headers = {}, pathSecret = '' }) {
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

    // Optional live Gumroad API sale verification if enabled and token configured
    if (this.config.gumroad.verifyWithApi && this.config.gumroad.accessToken && !ping.isTest && ping.saleId) {
      try {
        const client = new GumroadClient(this.config.gumroad.accessToken);
        const check = await client.verifySaleActive(ping.saleId);
        if (!check.valid) {
          return { status: 403, body: { ok: false, error: 'Sale could not be verified with Gumroad API.' } };
        }
        if (check.refunded || check.chargedBack) {
          ping.refunded = true;
          ping.isRefund = true;
          ping.isSale = false;
        }
      } catch (err) {
        this.store.logEvent('gumroad_api_verify_failed', { saleId: ping.saleId, message: err.message });
      }
    }

    // Handle dispute_won explicitly — NEVER treat as a new sale!
    if (ping.isDisputeWon) {
      const existing = ping.saleId ? this.store.getSaleById(ping.saleId) : null;
      if (existing) {
        existing.disputed = false;
        existing.disputeWonAt = new Date(this.now()).toISOString();
      }
      const reactivated = ping.email ? this.store.reactivateBuyerIfEligible(ping.email) : false;
      this.store.logEvent('gumroad_dispute_won', { saleId: ping.saleId, email: ping.email, reactivated });
      this.store.save();
      return {
        status: 200,
        body: {
          ok: true,
          resource: 'dispute_won',
          saleId: ping.saleId,
          reactivated
        }
      };
    }

    // Handle refund, dispute, or subscription cancellation -> suppress future emails for that sale
    if (ping.isRefund || ping.isDispute || ping.isCancellation) {
      return this.handleRefundOrDispute(ping);
    }

    // Ignore pure subscription update events without a new charge
    if (!ping.isSale) {
      this.store.logEvent('gumroad_event_ignored', { resource: ping.resourceName, saleId: ping.saleId });
      this.store.save();
      return { status: 200, body: { ok: true, ignored: true, resource: ping.resourceName } };
    }

    // Idempotency: skip duplicate sale_id
    if (ping.saleId) {
      const existingSale = this.store.getSaleById(ping.saleId);
      if (existingSale) {
        return {
          status: 200,
          body: {
            ok: true,
            duplicate: true,
            saleId: ping.saleId,
            kitSlug: existingSale.kitSlug,
            redirectUrl: existingSale.redirectUrl
          }
        };
      }
    }

    const resolved = resolveKitForGumroadSale(ping, this.config, this.catalog);
    const landingUrl = buildBuyerLandingUrl(this.config.siteBaseUrl, resolved.kit.slug, {
      product: ping.productPermalink || ping.productId,
      name: ping.fullName,
      saleId: ping.saleId,
      src: 'gumroad'
    });

    const saleRecord = {
      saleId: ping.saleId || `SALE_${crypto.randomBytes(4).toString('hex')}`,
      orderNumber: ping.orderNumber,
      saleTimestamp: ping.saleTimestamp,
      email: ping.email,
      fullName: ping.fullName,
      productId: ping.productId,
      productPermalink: ping.productPermalink,
      productName: ping.productName,
      priceCents: ping.priceCents,
      priceUsd: ping.priceUsd,
      currency: ping.currency,
      isTest: ping.isTest,
      kitSlug: resolved.kit.slug,
      kitTitle: resolved.kit.title,
      ruleId: resolved.rule ? resolved.rule.id : 'default',
      matchReason: resolved.matchReason,
      redirectUrl: landingUrl,
      refunded: false,
      disputed: false,
      createdAt: new Date(this.now()).toISOString()
    };

    this.store.state.sales.push(saleRecord);
    const buyer = this.store.upsertBuyer({
      email: ping.email,
      fullName: ping.fullName,
      saleId: saleRecord.saleId,
      kitSlug: resolved.kit.slug,
      productName: ping.productName
    });

    // Enqueue configured email sequence (D0 immediate, D2, D6)
    const steps = this.config.emailSequence || [];
    const nowMs = this.now();
    let immediateJobs = [];
    for (const seq of steps) {
      const job = {
        id: `job_${saleRecord.saleId}_${seq.step}`,
        saleId: saleRecord.saleId,
        email: ping.email,
        fullName: ping.fullName,
        productName: ping.productName,
        productPermalink: ping.productPermalink,
        kitSlug: resolved.kit.slug,
        ruleId: saleRecord.ruleId,
        landingUrl,
        step: seq.step,
        dayOffset: seq.dayOffset,
        delayMinutes: seq.delayMinutes,
        subjectTemplate: seq.subject,
        dueAt: new Date(nowMs + Number(seq.delayMinutes || 0) * 60_000).toISOString(),
        status: 'pending',
        createdAt: new Date(nowMs).toISOString(),
        sentAt: null,
        providerMessageId: null
      };
      this.store.state.queue.push(job);
      if (Number(seq.delayMinutes || 0) === 0) {
        immediateJobs.push(job);
      }
    }

    this.store.logEvent('gumroad_sale_received', {
      saleId: saleRecord.saleId,
      email: ping.email,
      productName: ping.productName,
      kitSlug: resolved.kit.slug,
      matchReason: resolved.matchReason
    });
    this.store.save();

    // Deliver Day 0 welcome email immediately if buyer is not suppressed/unsubscribed
    const deliveredNow = [];
    if (!buyer.unsubscribed && !buyer.suppressed) {
      for (const job of immediateJobs) {
        const sent = await this.deliverJob(job);
        if (sent) deliveredNow.push(sent);
      }
    }

    return {
      status: 200,
      body: {
        ok: true,
        duplicate: false,
        sale: saleRecord,
        emailsDeliveredNow: deliveredNow
      }
    };
  }

  handleRefundOrDispute(ping) {
    const reason = ping.isRefund ? 'refund' : (ping.isDispute ? 'dispute' : 'cancellation');
    let updatedSale = null;
    if (ping.saleId) {
      updatedSale = this.store.getSaleById(ping.saleId);
      if (updatedSale) {
        if (ping.isRefund) updatedSale.refunded = true;
        if (ping.isDispute) updatedSale.disputed = true;
        updatedSale.suppressedAt = new Date(this.now()).toISOString();
      }
    }

    const email = ping.email || (updatedSale && updatedSale.email) || '';
    let cancelledCount = 0;

    // Cancel pending emails for this specific saleId (or all if cancellation without saleId)
    for (const job of this.store.state.queue) {
      if (job.status !== 'pending') continue;
      const matchesSale = ping.saleId && job.saleId === ping.saleId;
      const matchesEmail = !ping.saleId && email && job.email === email;
      if (matchesSale || matchesEmail) {
        job.status = 'cancelled';
        job.cancelReason = reason;
        cancelledCount++;
      }
    }

    // Only globally suppress buyer if configured AND they have NO other active non-refunded sales!
    let buyerGloballySuppressed = false;
    if (email && this.config.gumroad.autoSuppressOnRefundOrDispute) {
      if (!this.store.hasOtherActiveSale(email, ping.saleId || '')) {
        this.store.suppressBuyer(email, reason);
        buyerGloballySuppressed = true;
      }
    }

    this.store.logEvent(`gumroad_${reason}`, { saleId: ping.saleId, email, cancelledCount, buyerGloballySuppressed });
    this.store.save();

    return {
      status: 200,
      body: {
        ok: true,
        resource: reason,
        saleId: ping.saleId,
        email,
        cancelledPendingEmails: cancelledCount,
        buyerGloballySuppressed
      }
    };
  }

  async deliverJob(job) {
    const buyer = this.store.getBuyer(job.email);
    if (!buyer || buyer.unsubscribed || buyer.suppressed) {
      job.status = 'cancelled';
      job.cancelReason = buyer?.unsubscribed ? 'unsubscribed' : 'suppressed';
      this.store.save();
      return null;
    }

    const resolved = resolveKitForGumroadSale(
      {
        productId: job.productId || '',
        productPermalink: job.productPermalink,
        productName: job.productName,
        fullName: job.fullName,
        saleId: job.saleId
      },
      this.config,
      this.catalog
    );
    if (job.landingUrl) {
      resolved.redirectUrl = job.landingUrl;
    }

    const unsubscribeUrl = this.buildUnsubscribeUrl(job.email);
    const rendered = renderBuyerEmail({
      step: job.step,
      buyer: { email: job.email, fullName: job.fullName },
      sale: { productName: job.productName, productPermalink: job.productPermalink, saleId: job.saleId },
      resolved,
      sequenceConfig: { subject: job.subjectTemplate || 'An update on {{productName}} — companion checklist from ZonCompare' },
      config: this.config,
      unsubscribeUrl
    });

    // Hard compliance guard before sending ANY email
    assertNoDirectAmazonAffiliateLinks(rendered.html, `email:${job.step}`);
    assertNoDirectAmazonAffiliateLinks(rendered.text, `email:${job.step}`);

    const result = await this.mailer.send({
      to: job.email,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      headers: { 'List-Unsubscribe': unsubscribeUrl }
    });

    job.status = 'sent';
    job.sentAt = new Date(this.now()).toISOString();
    job.providerMessageId = result.id || '';
    job.provider = result.provider;
    this.store.logEvent('email_sent', {
      jobId: job.id,
      step: job.step,
      to: job.email,
      provider: result.provider
    });
    this.store.save();

    return {
      jobId: job.id,
      step: job.step,
      to: job.email,
      subject: rendered.subject,
      provider: result.provider,
      sentAt: job.sentAt,
      htmlPath: result.htmlPath || null
    };
  }

  async runDueEmailQueue(nowMs = this.now()) {
    const nowIso = new Date(nowMs).toISOString();
    const dueJobs = this.store.state.queue.filter((q) => q.status === 'pending' && q.dueAt <= nowIso);
    const sent = [];
    const errors = [];

    for (const job of dueJobs) {
      try {
        const res = await this.deliverJob(job);
        if (res) sent.push(res);
      } catch (err) {
        job.lastError = err.message;
        job.attempts = (job.attempts || 0) + 1;
        errors.push({ jobId: job.id, error: err.message });
      }
    }
    this.store.save();
    return { checkedAt: nowIso, dueCount: dueJobs.length, sent, errors };
  }

  recordAmazonClick({ asin, productName, kitSlug, gumroadProduct, saleId, source }) {
    const cleanAsin = asin ? normalizeAsin(asin) : '';
    const record = {
      type: 'amazon_click',
      asin: cleanAsin,
      productName: String(productName || '').slice(0, 120),
      kitSlug: String(kitSlug || '').slice(0, 64),
      gumroadProduct: String(gumroadProduct || '').slice(0, 64),
      saleId: String(saleId || '').slice(0, 64),
      source: String(source || 'web').slice(0, 32),
      tag: this.config.amazonAssociateTag,
      timestamp: new Date(this.now()).toISOString()
    };
    this.store.state.clicks.push(record);
    this.store.logEvent('amazon_click', record);
    this.store.save();
    return record;
  }

  previewEmailTemplate({ step = 'welcome', productId = 'ahrcxf', productPermalink = 'mapleadspro', productName = 'MapLeads Pro — Google Maps Lead Extractor', fullName = 'Alex Khan', email = 'alex@example.com' } = {}) {
    const resolved = resolveKitForGumroadSale(
      { productId, productPermalink, productName, fullName },
      this.config,
      this.catalog
    );
    const seqList = this.config.emailSequence || [];
    const sequenceConfig =
      seqList.find((s) => s.step === step) ||
      { subject: 'Thanks for your {{productName}} order — plus your companion gear checklist' };

    const rendered = renderBuyerEmail({
      step,
      buyer: { email, fullName },
      sale: { productName, productPermalink },
      resolved,
      sequenceConfig,
      config: this.config,
      unsubscribeUrl: this.buildUnsubscribeUrl(email)
    });
    assertNoDirectAmazonAffiliateLinks(rendered.html, `preview:${step}`);
    assertNoDirectAmazonAffiliateLinks(rendered.text, `preview:${step}`);
    return {
      step,
      kitSlug: resolved.kit.slug,
      kitTitle: resolved.kit.title,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text
    };
  }

  exportSalesCsv() {
    const headers = ['sale_id', 'sale_timestamp', 'email', 'full_name', 'product_name', 'product_permalink', 'price_usd', 'kit_slug', 'refunded', 'disputed', 'redirect_url'];
    const escape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = this.store.state.sales.map((s) =>
      [s.saleId, s.saleTimestamp, s.email, s.fullName, s.productName, s.productPermalink, s.priceUsd, s.kitSlug, s.refunded, s.disputed, s.redirectUrl].map(escape).join(',')
    );
    return [headers.join(','), ...rows].join('\n') + '\n';
  }

  exportClicksCsv() {
    const headers = ['timestamp', 'asin', 'product_name', 'kit_slug', 'gumroad_product', 'sale_id', 'source', 'tag'];
    const escape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = this.store.state.clicks.map((c) =>
      [c.timestamp, c.asin, c.productName, c.kitSlug, c.gumroadProduct, c.saleId, c.source, c.tag].map(escape).join(',')
    );
    return [headers.join(','), ...rows].join('\n') + '\n';
  }

  parsePing(rawBody) {
    return parseGumroadPing(rawBody);
  }
}
