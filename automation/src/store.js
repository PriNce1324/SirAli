import fs from 'node:fs';
import path from 'node:path';

const DEFAULT_STATE = {
  sales: [],
  buyers: {},
  queue: [],
  clicks: [],
  kitViews: 0,
  events: []
};

export class JsonStore {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.stateFile = path.join(dataDir, 'store.json');
    this.outboxDir = path.join(dataDir, 'outbox');
    fs.mkdirSync(this.dataDir, { recursive: true });
    fs.mkdirSync(this.outboxDir, { recursive: true });
    this.state = this.load();
  }

  load() {
    if (!fs.existsSync(this.stateFile)) {
      return structuredClone(DEFAULT_STATE);
    }
    try {
      const raw = JSON.parse(fs.readFileSync(this.stateFile, 'utf8'));
      return {
        sales: Array.isArray(raw.sales) ? raw.sales : [],
        buyers: raw.buyers && typeof raw.buyers === 'object' ? raw.buyers : {},
        queue: Array.isArray(raw.queue) ? raw.queue : [],
        clicks: Array.isArray(raw.clicks) ? raw.clicks : [],
        kitViews: Number.isFinite(raw.kitViews) ? raw.kitViews : 0,
        events: Array.isArray(raw.events) ? raw.events : []
      };
    } catch {
      return structuredClone(DEFAULT_STATE);
    }
  }

  save() {
    const tmpFile = `${this.stateFile}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(this.state, null, 2), 'utf8');
    fs.renameSync(tmpFile, this.stateFile);
  }

  logEvent(type, detail) {
    this.state.events.push({
      type,
      detail,
      timestamp: new Date().toISOString()
    });
    if (this.state.events.length > 500) {
      this.state.events = this.state.events.slice(-500);
    }
  }

  recordKitView() {
    this.state.kitViews = (this.state.kitViews || 0) + 1;
  }

  getBuyer(email) {
    const key = String(email || '').trim().toLowerCase();
    return this.state.buyers[key] || null;
  }

  upsertBuyer({ email, fullName, saleId, kitSlug, productName }) {
    const key = String(email || '').trim().toLowerCase();
    const existing = this.state.buyers[key] || {
      email: key,
      fullName: '',
      saleIds: [],
      kitSlug,
      productName,
      unsubscribed: false,
      suppressed: false,
      createdAt: new Date().toISOString()
    };
    if (fullName) existing.fullName = fullName;
    if (saleId && !existing.saleIds.includes(saleId)) {
      existing.saleIds.push(saleId);
    }
    existing.kitSlug = kitSlug || existing.kitSlug;
    existing.productName = productName || existing.productName;
    existing.updatedAt = new Date().toISOString();
    this.state.buyers[key] = existing;
    return existing;
  }

  hasOtherActiveSale(email, excludeSaleId = '') {
    const key = String(email || '').trim().toLowerCase();
    return this.state.sales.some(
      (s) => s.email === key && s.saleId !== excludeSaleId && !s.refunded && !s.disputed
    );
  }

  suppressBuyer(email, reason = 'refund') {
    const key = String(email || '').trim().toLowerCase();
    const buyer = this.state.buyers[key];
    if (!buyer) return;
    buyer.suppressed = true;
    buyer.suppressedReason = reason;
    buyer.updatedAt = new Date().toISOString();
  }

  reactivateBuyerIfEligible(email) {
    const key = String(email || '').trim().toLowerCase();
    const buyer = this.state.buyers[key];
    if (!buyer) return false;
    const hasActive = this.hasOtherActiveSale(key);
    if (hasActive && !buyer.unsubscribed) {
      buyer.suppressed = false;
      delete buyer.suppressedReason;
      buyer.updatedAt = new Date().toISOString();
      return true;
    }
    return false;
  }

  unsubscribeBuyer(email) {
    const key = String(email || '').trim().toLowerCase();
    const buyer = this.state.buyers[key];
    if (!buyer) return false;
    buyer.unsubscribed = true;
    buyer.updatedAt = new Date().toISOString();
    for (const job of this.state.queue) {
      if (job.email === key && job.status === 'pending') {
        job.status = 'cancelled';
        job.cancelReason = 'unsubscribed';
      }
    }
    return true;
  }

  getSaleById(saleId) {
    return this.state.sales.find((s) => s.saleId === saleId) || null;
  }

  getStats() {
    const totalSales = this.state.sales.length;
    const refundedSales = this.state.sales.filter((s) => s.refunded || s.disputed).length;
    const activeBuyers = Object.values(this.state.buyers).filter((b) => !b.unsubscribed && !b.suppressed).length;
    const suppressedBuyers = Object.values(this.state.buyers).filter((b) => b.suppressed || b.unsubscribed).length;
    const emailsPending = this.state.queue.filter((q) => q.status === 'pending').length;
    const emailsSent = this.state.queue.filter((q) => q.status === 'sent').length;
    const emailsCancelled = this.state.queue.filter((q) => q.status === 'cancelled').length;
    const totalAmazonClicks = this.state.clicks.length;
    const kitViews = this.state.kitViews || 0;
    return {
      totalSales,
      refundedSales,
      activeSubscribers: activeBuyers,
      suppressedBuyers,
      emailsPending,
      emailsSent,
      emailsCancelled,
      totalAmazonClicks,
      kitViews
    };
  }
}
