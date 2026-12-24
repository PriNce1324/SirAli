import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const REPO_ROOT = path.resolve(__dirname, '..', '..');
export const AUTOMATION_ROOT = path.resolve(__dirname, '..');

export function loadDotEnv(envPath = path.join(AUTOMATION_ROOT, '.env')) {
  if (!fs.existsSync(envPath)) return {};
  const out = {};
  const raw = fs.readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    out[key] = val;
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
  return out;
}

export function loadConfig(overrides = {}) {
  loadDotEnv();
  const configPath = overrides.configPath || path.join(AUTOMATION_ROOT, 'config', 'products.json');
  const base = JSON.parse(fs.readFileSync(configPath, 'utf8'));

  const env = { ...process.env, ...(overrides.env || {}) };

  const cfg = {
    ...base,
    amazonAssociateTag: (env.AMAZON_AFFILIATE_TAG || base.amazonAssociateTag || 'topreview0a3e-20').trim(),
    siteBaseUrl: (env.SITE_BASE_URL || env.PUBLIC_BASE_URL || base.siteBaseUrl || 'https://zoncompare.siraliraza008.workers.dev').replace(/\/+$/, ''),
    publicBaseUrl: (env.PUBLIC_BASE_URL || `http://localhost:${env.PORT || 8787}`).replace(/\/+$/, ''),
    host: env.HOST || '0.0.0.0',
    port: Number(env.PORT || 8787),
    dataDir: overrides.dataDir || path.join(AUTOMATION_ROOT, 'data'),
    siteRoot: overrides.siteRoot || REPO_ROOT,
    gumroad: {
      ...base.gumroad,
      accessToken: env.GUMROAD_ACCESS_TOKEN || '',
      webhookSecret: env.GUMROAD_WEBHOOK_SECRET || '',
      pingPathSecret: env.GUMROAD_PING_PATH_SECRET || '',
      expectedSellerId: env.GUMROAD_SELLER_ID || base.gumroad.expectedSellerId || '',
      verifyWithApi: String(env.GUMROAD_VERIFY_API || base.gumroad.verifyWithApi).toLowerCase() === 'true'
    },
    amazonPaaPi: {
      accessKey: env.AMAZON_PAAPI_ACCESS_KEY || '',
      secretKey: env.AMAZON_PAAPI_SECRET_KEY || '',
      partnerTag: env.AMAZON_AFFILIATE_TAG || base.amazonAssociateTag || 'topreview0a3e-20',
      marketplace: env.AMAZON_MARKETPLACE || 'www.amazon.com'
    },
    mail: {
      provider: (env.MAIL_PROVIDER || 'outbox').toLowerCase(),
      fromEmail: env.FROM_EMAIL || 'ZonCompare <noreply@zoncompare.siraliraza008.workers.dev>',
      replyTo: env.REPLY_TO_EMAIL || '',
      resendApiKey: env.RESEND_API_KEY || '',
      brevoApiKey: env.BREVO_API_KEY || '',
      smtpHost: env.SMTP_HOST || '',
      smtpPort: Number(env.SMTP_PORT || 587),
      smtpUser: env.SMTP_USER || '',
      smtpPass: env.SMTP_PASS || ''
    },
    sheetsWebhookUrl: env.GOOGLE_SHEET_WEBHOOK_URL || '',
    adminApiKey: env.ADMIN_API_KEY || ''
  };

  // Enforce Amazon Associates policy invariant in config
  if (base.compliance && base.compliance.allowDirectAmazonLinksInEmail) {
    throw new Error('Policy violation: allowDirectAmazonLinksInEmail must be false under Amazon Associates rules.');
  }

  return cfg;
}

export function getSafePublicConfig(cfg) {
  return {
    brand: cfg.brand,
    amazonAssociateTag: cfg.amazonAssociateTag,
    siteBaseUrl: cfg.siteBaseUrl,
    publicBaseUrl: cfg.publicBaseUrl,
    defaultKitSlug: cfg.defaultKitSlug,
    gumroad: {
      sellerUsername: cfg.gumroad.sellerUsername || '',
      webhookPath: cfg.gumroad.webhookPath,
      hasAccessToken: Boolean(cfg.gumroad.accessToken),
      hasWebhookSecret: Boolean(cfg.gumroad.webhookSecret),
      hasPingPathSecret: Boolean(cfg.gumroad.pingPathSecret),
      hasExpectedSellerId: Boolean(cfg.gumroad.expectedSellerId),
      verifyWithApi: Boolean(cfg.gumroad.verifyWithApi),
      autoSuppressOnRefundOrDispute: Boolean(cfg.gumroad.autoSuppressOnRefundOrDispute)
    },
    mail: {
      provider: cfg.mail.provider,
      fromEmail: cfg.mail.fromEmail,
      configured: cfg.mail.provider === 'outbox' || Boolean(cfg.mail.resendApiKey || cfg.mail.brevoApiKey || cfg.mail.smtpHost)
    },
    hasGoogleSheetWebhook: Boolean(cfg.sheetsWebhookUrl),
    amazonPaaPiConfigured: Boolean(cfg.amazonPaaPi && cfg.amazonPaaPi.accessKey && cfg.amazonPaaPi.secretKey),
    compliance: cfg.compliance,
    productRules: cfg.productRules,
    emailSequence: cfg.emailSequence
  };
}
