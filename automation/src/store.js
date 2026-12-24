import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const DEFAULT_STATE = {
  version: 1,
  sales: [],
  buyers: {},
  queue: [],
  outbox: [],
  clicks: [],
  events: []
};

export class AutomationStore {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.storePath = path.join(dataDir, 'store.json');
    this.ensureLoaded();
  }

  ensureLoaded() {
    fs.mkdirSync(this.dataDir, { recursive: true });
    if (!fs.existsSync(this.storePath)) {
      this.state = structuredClone(DEFAULT_STATE);
      this.save();
      return;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(this.storePath, 'utf8'));
      this.state = {
        ...structuredClone(DEFAULT_STATE),
        ...parsed,
        sales: Array.isArray(parsed.sales) ? parsed.sales : [],
        buyers: parsed.buyers && typeof parsed.buyers === 'object' ? parsed.buyers : {},
        queue: Array.isArray(parsed.queue) ? parsed.queue : [],
        outbox: Array.isArray(parsed.outbox) ? parsed.outbox : [],
        clicks: Array.isArray(parsed.clicks) ? parsed.clicks : [],
        events: Array.isArray(parsed.events) ? parsed.events : []
      };
    } catch {
      this.state = structuredClone(DEFAULT_STATE);
    }
  }

  save() {
    fs.mkdirSync(this.dataDir, { recursive: true });
    const tmpPath = `${this.storePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.state, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.storePath);
  }

  logEvent(type, detail) {
    this.state.events.unshift({
      id: crypto.randomUUID(),
      type,
      detail,
      timestamp: new Date().toISOString()
    });
    if (this.state.events.length > 300) {
      this.state.events = this.state.events.slice(0, 300);
    }
  }

  findSaleById(saleId) {
    if (!saleId) return null;
    return this.state.sales.find((s) => s.saleId === saleId) || null;
  }

  getOrCreateBuyer(email, fullName = '') {
    const key = String(email || '').trim().toLowerCase();
    if (!key) return null;
    if (!this.state.buyers[key]) {
      this.state.buyers[key] = {
        email: key,
        fullName: fullName || '',
        unsubscribeToken: crypto.randomBytes(16).toString('hex'),
        unsubscribed: false,
        suppressed: false,
        suppressionReason: '',
        createdAt: new Date().toISOString(),
        salesCount: 0,
        kitViews: 0,
        amazonClicks: 0,
        lastKitSlug: ''
      };
    } else if (fullName && !this.state.buyers[key].fullName) {
      this.state.buyers[key].fullName = fullName;
    }
    return this.state.buyers[key];
  }

  findBuyerByToken(token) {
    if (!token) return null;
    return Object.values(this.state.buyers).find((b) => b.unsubscribeToken === token) || null;
  }

  recordSale(record) {
    const existing = this.findSaleById(record.saleId);
    if (existing) return { created: false, sale: existing };
    this.state.sales.unshift(record);
    const buyer = this.getOrCreateBuyer(record.email, record.fullName);
    if (buyer) {
      buyer.salesCount += 1;
      buyer.lastKitSlug = record.kitSlug;
    }
    return { created: true, sale: record };
  }

  markSaleRefunded(saleId, reason = 'refund') {
    const sale = this.findSaleById(saleId);
    if (sale) {
      sale.refunded = true;
      sale.status = reason;
      sale.refundedAt = new Date().toISOString();
      const buyer = this.state.buyers[sale.email];
      if (buyer && reason !== 'dispute_won') {
        buyer.suppressed = true;
        buyer.suppressionReason = `sale_${reason}`;
      }
    }
    let cancelledCount = 0;
    for (const item of this.state.queue) {
      if (item.saleId === saleId && item.status === 'pending') {
        item.status = 'cancelled';
        item.cancelReason = reason;
        cancelledCount += 1;
      }
    }
    return { sale, cancelledCount };
  }

  suppressBuyerByEmail(email, reason) {
    const key = String(email || '').trim().toLowerCase();
    const buyer = this.state.buyers[key];
    if (buyer) {
      buyer.suppressed = true;
      buyer.suppressionReason = reason;
    }
    let cancelledCount = 0;
    for (const item of this.state.queue) {
      if (item.email === key && item.status === 'pending') {
        item.status = 'cancelled';
        item.cancelReason = reason;
        cancelledCount += 1;
      }
    }
    return { buyer, cancelledCount };
  }

  unsubscribeByToken(token) {
    const buyer = this.findBuyerByToken(token);
    if (!buyer) return { ok: false, cancelledCount: 0 };
    buyer.unsubscribed = true;
    buyer.suppressed = true;
    buyer.suppressionReason = 'unsubscribed';
    let cancelledCount = 0;
    for (const item of this.state.queue) {
      if (item.email === buyer.email && item.status === 'pending') {
        item.status = 'cancelled';
        item.cancelReason = 'unsubscribed';
        cancelledCount += 1;
      }
    }
    this.logEvent('buyer_unsubscribed', { email: buyer.email, cancelledCount });
    return { ok: true, buyer, cancelledCount };
  }

  enqueueEmailJob(job) {
    const existing = this.state.queue.find((q) => q.saleId === job.saleId && q.step === job.step);
    if (existing) return existing;
    this.state.queue.push(job);
    return job;
  }

  getDueEmailJobs(nowIso = new Date().toISOString()) {
    return this.state.queue.filter((q) => q.status === 'pending' && q.dueAt <= nowIso);
  }

  recordSentEmail(queueItem, deliveryResult, rendered) {
    queueItem.status = 'sent';
    queueItem.sentAt = new Date().toISOString();
    queueItem.deliveryId = deliveryResult.id || '';
    queueItem.provider = deliveryResult.provider || 'outbox';

    this.state.outbox.unshift({
      id: deliveryResult.id || crypto.randomUUID(),
      saleId: queueItem.saleId,
      email: queueItem.email,
      fullName: queueItem.fullName,
      step: queueItem.step,
      subject: rendered.subject,
      kitSlug: queueItem.kitSlug,
      provider: queueItem.provider,
      sentAt: queueItem.sentAt,
      html: rendered.html,
      text: rendered.text,
      meta: rendered.meta
    });
    if (this.state.outbox.length > 200) {
      this.state.outbox = this.state.outbox.slice(0, 200);
    }
  }

  recordClick(click) {
    const entry = {
      id: crypto.randomUUID(),
      timestamp: click.timestamp || new Date().toISOString(),
      asin: click.asin || '',
      productName: click.productName || '',
      kitSlug: click.kitSlug || '',
      gumroadProduct: click.gumroadProduct || '',
      saleId: click.saleId || '',
      source: click.source || 'web',
      tag: click.tag || 'topreview0a3e-20'
    };
    this.state.clicks.unshift(entry);
    if (this.state.clicks.length > 2000) {
      this.state.clicks = this.state.clicks.slice(0, 2000);
    }
    if (entry.saleId) {
      const sale = this.findSaleById(entry.saleId);
      if (sale) {
        sale.amazonClicks = (sale.amazonClicks || 0) + 1;
        const buyer = this.state.buyers[sale.email];
        if (buyer) buyer.amazonClicks += 1;
      }
    }
    this.logEvent('amazon_click', {
      asin: entry.asin,
      kitSlug: entry.kitSlug,
      source: entry.source,
      gumroadProduct: entry.gumroadProduct
    });
    return entry;
  }

  getStats() {
    const sales = this.state.sales;
    const buyers = Object.values(this.state.buyers);
    const queue = this.state.queue;
    const clicks = this.state.clicks;

    const clicksByAsin = {};
    const clicksByKit = {};
    for (const c of clicks) {
      const ak = c.asin || 'unknown';
      clicksByAsin[ak] = (clicksByAsin[ak] || 0) + 1;
      const kk = c.kitSlug || 'unknown';
      clicksByKit[kk] = (clicksByKit[kk] || 0) + 1;
    }

    return {
      totalSales: sales.length,
      refundedSales: sales.filter((s) => s.refunded).length,
      totalBuyers: buyers.length,
      activeSubscribers: buyers.filter((b) => !b.suppressed && !b.unsubscribed).length,
      suppressedBuyers: buyers.filter((b) => b.suppressed || b.unsubscribed).length,
      emailsSent: queue.filter((q) => q.status === 'sent').length,
      emailsPending: queue.filter((q) => q.status === 'pending').length,
      emailsCancelled: queue.filter((q) => q.status === 'cancelled').length,
      totalAmazonClicks: clicks.length,
      clicksByAsin,
      clicksByKit
    };
  }
}
