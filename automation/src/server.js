import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getSafePublicConfig } from './config.js';
import { constantTimeEquals } from './gumroad.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DASHBOARD_HTML_PATH = path.resolve(__dirname, '..', 'public', 'dashboard.html');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8'
};

function readRawBody(req, maxBytes = 1_000_000) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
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

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function sendHtml(res, status, html) {
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(html);
}

export function createAutomationServer(engine) {
  const { config, catalog, store } = engine;

  function checkAdminAuth(req) {
    if (!config.adminApiKey) return true;
    const auth = req.headers.authorization || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : (req.headers['x-admin-key'] || '');
    return constantTimeEquals(token, config.adminApiKey);
  }

  const server = http.createServer(async (req, res) => {
    try {
      const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const pathname = decodeURIComponent(urlObj.pathname);

      // 1. Live Gumroad Ping / Resource Subscription Webhook
      if (req.method === 'POST' && (pathname === '/webhooks/gumroad' || pathname.startsWith('/webhooks/gumroad/'))) {
        const pathSecret = pathname.startsWith('/webhooks/gumroad/')
          ? pathname.slice('/webhooks/gumroad/'.length)
          : '';
        const rawBody = await readRawBody(req);
        const result = await engine.handleGumroadWebhook({
          rawBody,
          headers: req.headers,
          pathSecret
        });
        return sendJson(res, result.status, result.body);
      }

      // 2. Tracked compliant Amazon Associates redirect (/go/:asin)
      if (req.method === 'GET' && pathname.startsWith('/go/')) {
        const asin = pathname.slice('/go/'.length).replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
        if (!/^[A-Z0-9]{10}$/.test(asin)) {
          return sendJson(res, 400, { ok: false, error: 'Invalid ASIN' });
        }
        const kitSlug = urlObj.searchParams.get('kit') || '';
        const gumroadProduct = urlObj.searchParams.get('product') || '';
        const saleId = urlObj.searchParams.get('sale') || '';
        const source = urlObj.searchParams.get('src') || 'gumroad';

        const product = catalog.products.find((p) => p.asin === asin);
        engine.recordAmazonClick({
          asin,
          productName: product ? product.name : asin,
          kitSlug,
          gumroadProduct,
          saleId,
          source
        });

        const targetUrl = engine.buildAmazonRedirectUrl(asin, { kit: kitSlug, product: gumroadProduct });
        res.writeHead(302, {
          Location: targetUrl,
          'Cache-Control': 'no-store',
          'X-ZonCompare-Affiliate-Tag': config.amazonAssociateTag
        });
        return res.end();
      }

      // 3. Tracked Gumroad buyer redirect (/r/:kitSlug)
      if (req.method === 'GET' && pathname.startsWith('/r/')) {
        const kitSlug = pathname.slice('/r/'.length).replace(/[^a-zA-Z0-9_-]/g, '');
        const product = urlObj.searchParams.get('product') || '';
        const name = urlObj.searchParams.get('name') || '';
        const sale = urlObj.searchParams.get('sale') || '';
        const target = new URL('/kits/thank-you.html', `http://${req.headers.host || 'localhost'}`);
        if (kitSlug) target.searchParams.set('kit', kitSlug);
        if (product) target.searchParams.set('product', product);
        if (name) target.searchParams.set('name', name);
        if (sale) target.searchParams.set('sale', sale);
        target.searchParams.set('src', 'gumroad');
        res.writeHead(302, { Location: target.pathname + target.search, 'Cache-Control': 'no-store' });
        return res.end();
      }

      // 4. One-click email unsubscribe endpoint
      if (req.method === 'GET' && pathname === '/unsubscribe') {
        const token = urlObj.searchParams.get('token') || '';
        const result = engine.handleUnsubscribeToken(token);
        const title = result.ok ? 'Unsubscribed successfully | ZonCompare' : 'Unsubscribe link not found | ZonCompare';
        const message = result.ok
          ? `<p><strong>${result.buyer.email}</strong> has been unsubscribed from ZonCompare gear checklist emails. ${result.cancelledCount} pending follow-up email(s) were cancelled.</p>`
          : '<p>This unsubscribe link is invalid or has already expired.</p>';
        return sendHtml(
          res,
          result.ok ? 200 : 404,
          `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><link rel="stylesheet" href="/assets/css/style.css"></head><body><section class="section"><div class="container" style="max-width:600px;"><div class="article" style="margin:0 auto;"><h1>${result.ok ? 'You are unsubscribed' : 'Link not found'}</h1>${message}<p>You will still receive essential Gumroad purchase receipts directly from Gumroad. You are always welcome to browse <a href="/guides/index.html">ZonCompare's buying guides</a> anytime.</p><div class="btn-row"><a class="btn btn-small" href="/">Back to ZonCompare</a></div></div></div></section></body></html>`
        );
      }

      // 5. Client-side click beacon from static ZonCompare pages
      if (req.method === 'POST' && pathname === '/api/events/click') {
        const raw = await readRawBody(req);
        let payload = {};
        try { payload = JSON.parse(raw || '{}'); } catch {}
        const entry = engine.recordAmazonClick(payload);
        return sendJson(res, 200, { ok: true, id: entry.id });
      }

      // 6. Public dashboard & automation API endpoints
      if (req.method === 'GET' && pathname === '/api/health') {
        return sendJson(res, 200, {
          ok: true,
          brand: config.brand,
          amazonAssociateTag: config.amazonAssociateTag,
          mailProvider: config.mail.provider,
          uptimeSeconds: Math.floor(process.uptime())
        });
      }

      if (req.method === 'GET' && (pathname === '/dashboard' || pathname === '/dashboard/')) {
        if (fs.existsSync(DASHBOARD_HTML_PATH)) {
          return sendHtml(res, 200, fs.readFileSync(DASHBOARD_HTML_PATH, 'utf8'));
        }
        return sendJson(res, 404, { ok: false, error: 'Dashboard UI not found' });
      }

      if (pathname.startsWith('/api/')) {
        if (!checkAdminAuth(req)) {
          return sendJson(res, 401, { ok: false, error: 'Unauthorized admin request.' });
        }

        if (req.method === 'GET' && pathname === '/api/config') {
          return sendJson(res, 200, { ok: true, config: getSafePublicConfig(config) });
        }
        if (req.method === 'GET' && pathname === '/api/kits') {
          return sendJson(res, 200, { ok: true, kits: catalog.kits, products: catalog.products, links: engine.buildAllKitLinks() });
        }
        if (req.method === 'GET' && pathname === '/api/stats') {
          return sendJson(res, 200, {
            ok: true,
            stats: store.getStats(),
            recentEvents: store.state.events.slice(0, 20),
            amazonAssociateTag: config.amazonAssociateTag
          });
        }
        if (req.method === 'GET' && pathname === '/api/sales') {
          return sendJson(res, 200, { ok: true, sales: store.state.sales });
        }
        if (req.method === 'GET' && pathname === '/api/queue') {
          return sendJson(res, 200, { ok: true, queue: store.state.queue });
        }
        if (req.method === 'GET' && pathname === '/api/outbox') {
          const limit = Math.min(Number(urlObj.searchParams.get('limit') || 20), 100);
          return sendJson(res, 200, { ok: true, outbox: store.state.outbox.slice(0, limit) });
        }
        if (req.method === 'GET' && pathname === '/api/clicks') {
          return sendJson(res, 200, { ok: true, clicks: store.state.clicks.slice(0, 200) });
        }
        if (req.method === 'GET' && pathname === '/api/templates/preview') {
          const proto = req.headers['x-forwarded-proto'] || 'https';
          const host = req.headers.host;
          const prevPublicBase = config.publicBaseUrl;
          if (host && !process.env.PUBLIC_BASE_URL) {
            config.publicBaseUrl = `${proto}://${host}`;
          }
          try {
            const preview = engine.previewEmailTemplate({
              productName: urlObj.searchParams.get('productName') || 'Faceless YouTube AI Cashflow Guide',
              productPermalink: urlObj.searchParams.get('productPermalink') || 'faceless-youtube-ai-cashflow',
              fullName: urlObj.searchParams.get('fullName') || 'Alex Khan',
              email: urlObj.searchParams.get('email') || 'alex@example.com',
              step: urlObj.searchParams.get('step') || 'welcome'
            });
            return sendJson(res, 200, { ok: true, preview });
          } finally {
            config.publicBaseUrl = prevPublicBase;
          }
        }
        if (req.method === 'POST' && pathname === '/api/simulate/sale') {
          const raw = await readRawBody(req);
          const body = raw ? JSON.parse(raw) : {};
          const rawPing = engine.simulateGumroadPingPayload(body);
          const result = await engine.handleGumroadWebhook({
            rawBody: rawPing,
            headers: { 'content-type': 'application/x-www-form-urlencoded' },
            pathSecret: config.gumroad.pingPathSecret || ''
          });
          return sendJson(res, result.status, result.body);
        }
        if (req.method === 'POST' && pathname === '/api/simulate/refund') {
          const raw = await readRawBody(req);
          const body = raw ? JSON.parse(raw) : {};
          if (!body.saleId) return sendJson(res, 400, { ok: false, error: 'saleId is required' });
          const rawPing = new URLSearchParams({
            resource_name: body.reason || 'refund',
            sale_id: body.saleId,
            email: body.email || ''
          }).toString();
          const result = await engine.handleGumroadWebhook({
            rawBody: rawPing,
            headers: { 'content-type': 'application/x-www-form-urlencoded' },
            pathSecret: config.gumroad.pingPathSecret || ''
          });
          return sendJson(res, result.status, result.body);
        }
        if (req.method === 'POST' && pathname === '/api/queue/run') {
          const raw = await readRawBody(req);
          const body = raw ? JSON.parse(raw) : {};
          const advanceMinutes = Number(body.advanceMinutes || 0);
          const nowMs = Date.now() + advanceMinutes * 60_000;
          if (advanceMinutes > 0) {
            const cutoff = new Date(nowMs).toISOString();
            for (const job of store.state.queue) {
              if (job.status === 'pending' && job.dueAt <= cutoff) {
                job.dueAt = new Date().toISOString();
              }
            }
            store.save();
          }
          const result = await engine.runDueEmailQueue();
          return sendJson(res, 200, { ok: true, ...result });
        }
        if (req.method === 'GET' && pathname === '/api/export/sales.csv') {
          res.writeHead(200, {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="gumroad-sales.csv"'
          });
          return res.end(engine.exportSalesCsv());
        }
        if (req.method === 'GET' && pathname === '/api/export/clicks.csv') {
          res.writeHead(200, {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="amazon-clicks.csv"'
          });
          return res.end(engine.exportClicksCsv());
        }

        return sendJson(res, 404, { ok: false, error: 'API endpoint not found' });
      }

      // 7. Static ZonCompare site files (serves /, /kits/*, /guides/*, /assets/*, etc.)
      let relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      if (relPath.endsWith('/')) relPath += 'index.html';
      const fullPath = path.resolve(config.siteRoot, relPath);
      const safeRoot = path.resolve(config.siteRoot);
      if (!fullPath.startsWith(safeRoot) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
        return sendHtml(res, 404, '<h1>404 — Page not found</h1><p><a href="/">Return to ZonCompare</a></p>');
      }

      const ext = path.extname(fullPath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300'
      });
      return res.end(fs.readFileSync(fullPath));
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: err.message || 'Internal server error' });
    }
  });

  return server;
}
