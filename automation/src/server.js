import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

import { buildAmazonProductUrl, normalizeAsin } from './affiliate.js';
import { getSafePublicConfig } from './config.js';
import { GumroadClient } from './gumroad.js';
import { getDailyStatus, runDailyPublish } from './daily-publisher.js';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.pdf': 'application/pdf',
  '.zip': 'application/zip',
  '.woff2': 'font/woff2'
};

const MAX_BODY_BYTES = 512 * 1024; // 512 KB

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function sendJson(res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
    ...extraHeaders
  });
  res.end(body);
}

function sendHtml(res, status, html) {
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store'
  });
  res.end(html);
}

function getClientProto(req) {
  const raw = String(req.headers['x-forwarded-proto'] || 'http');
  return raw.split(',')[0].trim() || 'http';
}

export function createAutomationServer(engine) {
  const config = engine.config;

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const pathname = decodeURIComponent(url.pathname);
      const method = (req.method || 'GET').toUpperCase();
      const isClickBeacon = pathname === '/api/events/click';

      // CORS preflight for click tracking beacons from static ZonCompare hosts
      if (method === 'OPTIONS' && isClickBeacon) {
        res.writeHead(204, {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
          'Access-Control-Max-Age': '86400'
        });
        res.end();
        return;
      }

      // ---- 1. Health & Public Config ----
      if (method === 'GET' && pathname === '/api/health') {
        return sendJson(res, 200, {
          ok: true,
          service: 'zoncompare-gumroad-amazon-automation',
          amazonAssociateTag: config.amazonAssociateTag,
          timestamp: new Date().toISOString()
        });
      }

      if (method === 'GET' && pathname === '/api/config') {
        return sendJson(res, 200, { ok: true, config: getSafePublicConfig(config) });
      }

      // ---- 2. Gumroad Webhook Endpoint ----
      const webhookBase = config.gumroad.webhookPath.replace(/\/+$/, '');
      if (method === 'POST' && (pathname === webhookBase || pathname.startsWith(`${webhookBase}/`))) {
        const pathSecret = pathname.startsWith(`${webhookBase}/`)
          ? pathname.slice(webhookBase.length + 1)
          : '';
        const rawBody = await readRawBody(req);
        const result = await engine.handleGumroadWebhook({
          rawBody,
          headers: req.headers,
          pathSecret
        });
        return sendJson(res, result.status, result.body);
      }

      // ---- 3. Tracked Amazon Click Redirect (/go/<ASIN>) ----
      if (method === 'GET' && pathname.startsWith('/go/')) {
        const asin = normalizeAsin(pathname.slice(4));
        if (!asin) {
          return sendJson(res, 400, { ok: false, error: 'Invalid Amazon ASIN in /go/:asin' });
        }
        const kitSlug = url.searchParams.get('kit') || '';
        const gumroadProduct = url.searchParams.get('product') || '';
        const saleId = url.searchParams.get('sale') || '';
        engine.recordAmazonClick({
          asin,
          productName: url.searchParams.get('name') || '',
          kitSlug,
          gumroadProduct,
          saleId,
          source: url.searchParams.get('src') || 'go_redirect'
        });
        const amazonUrl = buildAmazonProductUrl(asin, config.amazonAssociateTag, kitSlug ? `gr_${kitSlug}` : 'gr_direct');
        res.writeHead(302, {
          Location: amazonUrl,
          'Cache-Control': 'no-store'
        });
        res.end();
        return;
      }

      // ---- 4. Click Beacon from ZonCompare Static Pages ----
      if (method === 'POST' && isClickBeacon) {
        const rawBody = await readRawBody(req);
        const corsHeaders = { 'Access-Control-Allow-Origin': '*' };
        try {
          const data = JSON.parse(rawBody || '{}');
          if (data.asin) {
            engine.recordAmazonClick({
              asin: data.asin,
              productName: data.productName,
              kitSlug: data.kitSlug,
              gumroadProduct: data.gumroadProduct,
              saleId: data.saleId,
              source: data.source || 'site_beacon'
            });
          }
        } catch {
          // Ignore malformed analytics beacons gracefully
        }
        return sendJson(res, 200, { ok: true }, corsHeaders);
      }

      // ---- 5. One-Click Unsubscribe ----
      if (method === 'GET' && pathname === '/unsubscribe') {
        const email = (url.searchParams.get('email') || '').trim().toLowerCase();
        const token = url.searchParams.get('token') || '';
        if (!email || !engine.verifyUnsubscribeToken(email, token)) {
          return sendHtml(res, 400, renderSimplePage('Invalid unsubscribe link', '<p>This unsubscribe link is invalid or expired.</p>'));
        }
        engine.store.unsubscribeBuyer(email);
        engine.store.logEvent('buyer_unsubscribed', { email });
        engine.store.save();
        return sendHtml(res, 200, renderSimplePage('Unsubscribed', `<p><strong>${escapeHtml(email)}</strong> has been unsubscribed from ZonCompare gear checklist emails. You will not receive further follow-ups.</p><p><a href="${escapeHtml(config.siteBaseUrl)}/">Return to ZonCompare →</a></p>`));
      }

      // ---- 6. Dashboard Control Panel ----
      if (method === 'GET' && (pathname === '/dashboard' || pathname === '/dashboard.html')) {
        const dashPath = path.join(config.siteRoot, 'automation', 'public', 'dashboard.html');
        const html = fs.readFileSync(dashPath, 'utf8');
        return sendHtml(res, 200, html);
      }

      // ---- 7. Dashboard & Reporting APIs ----
      if (method === 'GET' && pathname === '/api/stats') {
        return sendJson(res, 200, { ok: true, stats: engine.store.getStats() });
      }

      if (method === 'GET' && pathname === '/api/sales') {
        return sendJson(res, 200, { ok: true, sales: engine.store.state.sales.slice().reverse() });
      }

      if (method === 'GET' && pathname === '/api/queue') {
        return sendJson(res, 200, { ok: true, queue: engine.store.state.queue.slice().reverse() });
      }

      if (method === 'GET' && pathname === '/api/clicks') {
        return sendJson(res, 200, { ok: true, clicks: engine.store.state.clicks.slice().reverse().slice(0, 100) });
      }

      if (method === 'GET' && pathname === '/api/links') {
        return sendJson(res, 200, { ok: true, kits: engine.buildAllKitLinks() });
      }

      if (method === 'GET' && pathname === '/api/templates/preview') {
        const step = url.searchParams.get('step') || 'welcome';
        const productId = url.searchParams.get('productId') || 'ahrcxf';
        const productPermalink = url.searchParams.get('productPermalink') || 'mapleadspro';
        const productName = url.searchParams.get('productName') || 'MapLeads Pro — Google Maps Lead Extractor';
        const fullName = url.searchParams.get('fullName') || 'Alex Khan';
        const email = url.searchParams.get('email') || 'alex@example.com';
        const preview = engine.previewEmailTemplate({ step, productId, productPermalink, productName, fullName, email });
        return sendJson(res, 200, { ok: true, preview });
      }

      if (method === 'GET' && pathname === '/api/gumroad/upload-plan') {
        return sendJson(res, 200, { ok: true, plan: engine.buildGumroadUploadPlan() });
      }

      if (method === 'GET' && pathname === '/api/gumroad/live-check') {
        const live = await engine.verifyLiveGumroadProducts();
        return sendJson(res, 200, live);
      }

      if (method === 'GET' && pathname === '/api/catalog/all') {
        const catalogPath = path.join(config.siteRoot, 'assets', 'data', 'catalog.json');
        const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
        return sendJson(res, 200, {
          ok: true,
          amazonAssociateTag: config.amazonAssociateTag,
          productCount: (catalog.products || []).length,
          products: catalog.products || [],
          kits: catalog.kits || [],
          gumroadShopUrl: config.gumroad.shopUrl || 'https://siraliraza.gumroad.com/'
        });
      }

      if (method === 'GET' && pathname === '/api/amazon/live-prices') {
        const paapiReady = Boolean(config.amazonPaaPi && config.amazonPaaPi.accessKey && config.amazonPaaPi.secretKey);
        // Returns configured:false until Amazon PA-API 5.0 credentials are supplied;
        // never fabricates or hardcodes static Amazon prices (Amazon Associates policy).
        return sendJson(res, 200, {
          ok: true,
          configured: paapiReady,
          policyNote: paapiReady
            ? 'Amazon PA-API 5.0 credentials detected.'
            : 'Compliant mode active: click "Check exact price on Amazon" (or add AMAZON_PAAPI_ACCESS_KEY & AMAZON_PAAPI_SECRET_KEY in automation/.env once approved for PA-API 5.0).',
          prices: {}
        });
      }

      if (method === 'GET' && pathname === '/api/daily/status') {
        return sendJson(res, 200, getDailyStatus({ config, catalog: engine.catalog }));
      }

      if (method === 'POST' && pathname === '/api/daily/run') {
        if (!checkAdminAuth(req, config)) {
          return sendJson(res, 401, { ok: false, error: 'Invalid or missing admin API key.' });
        }
        const rawBody = await readRawBody(req);
        const body = rawBody ? JSON.parse(rawBody) : {};
        const report = await runDailyPublish({
          config,
          catalog: engine.catalog,
          date: body.date || undefined,
          limit: Number(body.limit || 30),
          mode: body.mode === 'individual' ? 'individual' : 'batch',
          apply: body.apply === true,
          dryRun: body.apply !== true,
          includeRemote: body.includeRemote !== false,
          paapiKeywords: Array.isArray(body.paapiKeywords) ? body.paapiKeywords : []
        });
        return sendJson(res, 200, report);
      }

      if (method === 'POST' && pathname === '/api/gumroad/sync') {
        if (!checkAdminAuth(req, config)) {
          return sendJson(res, 401, { ok: false, error: 'Invalid or missing admin API key.' });
        }
        const rawBody = await readRawBody(req);
        const body = rawBody ? JSON.parse(rawBody) : {};
        const client = new GumroadClient(config.gumroad.accessToken);
        const plan = engine.buildGumroadUploadPlan();
        const existing = await client.listProducts();
        const byId = new Map((existing.products || []).map((p) => [p.id, p]));
        const byPermalink = new Map((existing.products || []).map((p) => [p.custom_permalink || p.permalink, p]));
        const results = [];
        for (const item of plan) {
          const target = byId.get(item.productId) || byPermalink.get(item.permalink);
          if (!target) {
            results.push({ permalink: item.permalink, skipped: true, reason: 'Product not found in Gumroad account' });
            continue;
          }
          if (body.apply !== false) {
            await client.updateProduct(target.id, {
              customReceiptText: item.custom_receipt_text,
              buttonText: item.custom_view_content_button_text,
              customSummary: item.custom_summary
            });
          }
          results.push({ permalink: item.permalink, productId: target.id, updated: body.apply !== false, receiptText: item.custom_receipt_text });
        }
        return sendJson(res, 200, { ok: true, results });
      }

      if (method === 'POST' && pathname === '/api/simulate/sale') {
        const rawBody = await readRawBody(req);
        const body = rawBody ? JSON.parse(rawBody) : {};
        const rawPing = engine.simulateGumroadPingPayload({
          productName: body.productName || 'MapLeads Pro — Google Maps Lead Extractor',
          productPermalink: body.productPermalink || 'mapleadspro',
          productId: body.productId || '',
          email: body.email || 'alex.buyer@example.com',
          fullName: body.fullName || 'Alex Khan',
          priceCents: body.priceCents ?? 200,
          isTest: true
        });
        const result = await engine.handleGumroadWebhook({
          rawBody: rawPing,
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          pathSecret: config.gumroad.pingPathSecret || ''
        });
        return sendJson(res, result.status, result.body);
      }

      if (method === 'POST' && pathname === '/api/simulate/refund') {
        const rawBody = await readRawBody(req);
        const body = rawBody ? JSON.parse(rawBody) : {};
        const resource = body.reason === 'dispute' ? 'dispute' : (body.reason === 'dispute_won' ? 'dispute_won' : 'refund');
        const rawPing = new URLSearchParams({
          resource_name: resource,
          sale_id: body.saleId || '',
          email: body.email || ''
        }).toString();
        const result = await engine.handleGumroadWebhook({
          rawBody: rawPing,
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          pathSecret: config.gumroad.pingPathSecret || ''
        });
        return sendJson(res, result.status, result.body);
      }

      if (method === 'POST' && pathname === '/api/queue/run') {
        const rawBody = await readRawBody(req);
        const body = rawBody ? JSON.parse(rawBody) : {};
        const advanceMinutes = Number(body.advanceMinutes || 0);
        const nowMs = Date.now() + advanceMinutes * 60_000;
        if (advanceMinutes > 0) {
          const cutoff = new Date(nowMs).toISOString();
          for (const job of engine.store.state.queue) {
            if (job.status === 'pending' && job.dueAt <= cutoff) {
              job.dueAt = new Date().toISOString();
            }
          }
          engine.store.save();
        }
        const result = await engine.runDueEmailQueue();
        return sendJson(res, 200, { ok: true, ...result });
      }

      if (method === 'GET' && pathname === '/api/export/sales.csv') {
        res.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="gumroad-sales.csv"',
          'X-Content-Type-Options': 'nosniff'
        });
        res.end(engine.exportSalesCsv());
        return;
      }

      if (method === 'GET' && pathname === '/api/export/clicks.csv') {
        res.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="amazon-clicks.csv"',
          'X-Content-Type-Options': 'nosniff'
        });
        res.end(engine.exportClicksCsv());
        return;
      }

      // ---- 8. Serve Static ZonCompare Site Files Safely (with strict path-traversal guard) ----
      if (method === 'GET' || method === 'HEAD') {
        let rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
        if (rel.endsWith('/')) rel += 'index.html';

        // Never serve sensitive automation internals or dotfiles
        if (rel.startsWith('.') || rel.startsWith('automation/data') || rel.startsWith('automation/.env')) {
          return sendJson(res, 403, { ok: false, error: 'Forbidden' });
        }

        const safeRoot = path.resolve(config.siteRoot);
        const fullPath = path.resolve(safeRoot, rel);
        const safePrefix = safeRoot.endsWith(path.sep) ? safeRoot : `${safeRoot}${path.sep}`;
        if (!fullPath.startsWith(safePrefix) && fullPath !== safeRoot) {
          return sendJson(res, 403, { ok: false, error: 'Forbidden path' });
        }

        if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
          if (rel === 'kits/thank-you.html') {
            engine.store.recordKitView();
            engine.store.save();
          }
          const ext = path.extname(fullPath).toLowerCase();
          const contentType = MIME_TYPES[ext] || 'application/octet-stream';
          const content = fs.readFileSync(fullPath);
          res.writeHead(200, {
            'Content-Type': contentType,
            'Content-Length': content.length,
            'X-Content-Type-Options': 'nosniff',
            'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300'
          });
          if (method === 'HEAD') res.end();
          else res.end(content);
          return;
        }

        const notFoundPath = path.join(config.siteRoot, '404.html');
        if (fs.existsSync(notFoundPath)) {
          return sendHtml(res, 404, fs.readFileSync(notFoundPath, 'utf8'));
        }
      }

      return sendJson(res, 404, { ok: false, error: 'Not found' });
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: err.message || 'Internal server error' });
    }
  });
}

function checkAdminAuth(req, config) {
  const expected = config.adminApiKey;
  if (!expected) return true;
  const provided = req.headers['x-admin-key'] || '';
  return provided === expected;
}

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function renderSimplePage(title, bodyHtml) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)} | ZonCompare</title>
  <link rel="stylesheet" href="/assets/css/style.css" />
</head>
<body>
  <main class="section">
    <div class="container">
      <div class="article">
        <h1>${escapeHtml(title)}</h1>
        ${bodyHtml}
      </div>
    </div>
  </main>
</body>
</html>`;
}
