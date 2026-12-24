import { assertNoDirectAmazonAffiliateLinks, sanitizePlainText } from './affiliate.js';

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function firstName(fullName) {
  const clean = sanitizePlainText(fullName, 60);
  if (!clean) return 'there';
  return clean.split(/\s+/)[0];
}

function subjectFill(template, vars) {
  return String(template || '').replace(/\{\{(\w+)\}\}/g, (_, key) => vars[key] || '');
}

/**
 * Renders a policy-compliant follow-up email (HTML + plain text) for a Gumroad buyer.
 *
 * IMPORTANT (Amazon Associates Operating Agreement):
 * - NEVER puts direct Amazon affiliate links (amazon.com/dp/...?tag=...) inside an email.
 * - Routes the buyer to our own ZonCompare companion gear kit & independent buying guide pages first.
 * - Includes clear FTC/Amazon Associate disclosure and one-click unsubscribe link.
 */
export function renderBuyerEmail({
  step,
  buyer,
  sale,
  resolved,
  sequenceConfig,
  config,
  unsubscribeUrl
}) {
  const name = firstName(buyer.fullName);
  const productName = sanitizePlainText(sale.productName || 'your Gumroad guide', 100);
  const kit = resolved.kit;
  const products = resolved.products || [];
  const disclosureUrl = `${config.siteBaseUrl}/disclosure.html`;
  const siteHomeUrl = `${config.siteBaseUrl}/`;

  const subject = subjectFill(sequenceConfig.subject, { productName, name, kitTitle: kit.title });

  let headline = '';
  let introParagraphs = [];
  let ctaLabel = '';
  let ctaUrl = resolved.redirectUrl;
  let secondaryLabel = '';
  let secondaryUrl = resolved.guideUrl;
  let includeHighlights = false;

  if (step === 'welcome') {
    headline = `Thanks for your purchase — here is your companion gear checklist`;
    introParagraphs = [
      `Hi ${name}, thanks for picking up <strong>${escapeHtml(productName)}</strong> on Gumroad!`,
      escapeHtml(resolved.welcomeTip),
      `To make setup easier, we curated an optional companion checklist — <strong>${escapeHtml(kit.title)}</strong> — on ZonCompare. It's completely optional and free to browse.`
    ];
    ctaLabel = `Open your ${kit.title} →`;
    ctaUrl = resolved.redirectUrl;
    secondaryLabel = `Read related buying guide: ${resolved.guideTitle} →`;
    secondaryUrl = resolved.guideUrl;
    includeHighlights = true;
  } else if (step === 'setup-tip') {
    headline = `Quick tip while you work through ${escapeHtml(productName)}`;
    introParagraphs = [
      `Hi ${name}, hope you're getting value out of <strong>${escapeHtml(productName)}</strong>!`,
      `One common mistake people make when setting up new workflows is buying the wrong <em>type</em> of gear before checking what actually fits their daily routine.`,
      `That's why we keep independent buying guides on ZonCompare — explaining what to verify (dimensions, compatibility, included accessories) before you order anywhere.`
    ];
    ctaLabel = `Read the guide: ${resolved.guideTitle} →`;
    ctaUrl = resolved.guideUrl;
    secondaryLabel = `View your ${kit.title} checklist →`;
    secondaryUrl = resolved.redirectUrl;
    includeHighlights = false;
  } else {
    headline = `Setting up your workspace? Compare types first`;
    introParagraphs = [
      `Hi ${name}, just a quick follow-up in case you're still putting together the tools around <strong>${escapeHtml(productName)}</strong>.`,
      `If you already have what you need, you're all set! If you're considering an upgrade, our independent <strong>${escapeHtml(kit.title)}</strong> checklist and buying guides help you verify the exact listing details before deciding.`
    ];
    ctaLabel = `Browse your ${kit.title} →`;
    ctaUrl = resolved.staticPageUrl;
    secondaryLabel = `Explore all ZonCompare buying guides →`;
    secondaryUrl = `${config.siteBaseUrl}/guides/index.html`;
    includeHighlights = true;
  }

  const highlightProducts = products.slice(0, 3);
  const highlightHtml = includeHighlights && highlightProducts.length
    ? `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0;border-collapse:collapse;">
        ${highlightProducts
          .map(
            (p) => `
          <tr>
            <td style="padding:12px 0;border-bottom:1px solid #e5e7eb;">
              <strong style="color:#22303f;font-size:15px;">${escapeHtml(p.name)}</strong>
              <div style="color:#6b7280;font-size:13px;margin-top:4px;">${escapeHtml(p.whyPair)} <em>Check on the listing: ${escapeHtml(p.buyingNote)}</em></div>
            </td>
          </tr>`
          )
          .join('')}
      </table>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" /><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:#f6f7f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#2b2f36;line-height:1.6;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f7f9;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border:1px solid #e5e7eb;border-radius:14px;overflow:hidden;">
          <tr>
            <td style="background:#22303f;padding:20px 28px;color:#ffffff;font-size:20px;font-weight:800;">
              Zon<span style="color:#f5a623;">Compare</span>
              <span style="float:right;font-size:12px;color:#c3ccd6;font-weight:600;line-height:26px;">The Everyday Edit</span>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              <h1 style="margin:0 0 14px;font-size:22px;color:#22303f;line-height:1.3;">${headline}</h1>
              ${introParagraphs.map((p) => `<p style="margin:0 0 14px;font-size:15px;">${p}</p>`).join('')}
              ${highlightHtml}
              <div style="margin:24px 0 14px;">
                <a href="${escapeHtml(ctaUrl)}" style="display:inline-block;background:#f5a623;color:#16202b;font-weight:800;text-decoration:none;padding:13px 22px;border-radius:10px;font-size:15px;">${escapeHtml(ctaLabel)}</a>
              </div>
              <p style="margin:10px 0 18px;font-size:14px;">
                <a href="${escapeHtml(secondaryUrl)}" style="color:#22303f;font-weight:700;">${escapeHtml(secondaryLabel)}</a>
              </p>
              <div style="background:#fff8e8;border:1px solid #f3ddb0;border-left:4px solid #f5a623;border-radius:8px;padding:12px 14px;font-size:12.5px;color:#6b5416;">
                <strong>Transparent disclosure:</strong> As an Amazon Associate we earn from qualifying purchases. You pay no extra fee, purchases and returns are handled by Amazon or the seller, and we never display stale live prices. <a href="${escapeHtml(disclosureUrl)}" style="color:#6b5416;">Affiliate disclosure</a>.
              </div>
            </td>
          </tr>
          <tr>
            <td style="background:#f9fafb;border-top:1px solid #e5e7eb;padding:16px 28px;font-size:12px;color:#6b7280;">
              <p style="margin:0 0 6px;">You received this helpful companion email because you purchased <strong>${escapeHtml(productName)}</strong> on Gumroad.</p>
              <p style="margin:0;">
                <a href="${escapeHtml(siteHomeUrl)}" style="color:#6b7280;">ZonCompare</a> ·
                <a href="${escapeHtml(disclosureUrl)}" style="color:#6b7280;">Disclosure</a> ·
                <a href="${escapeHtml(unsubscribeUrl)}" style="color:#6b7280;">Unsubscribe from gear checklist emails</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const plainHighlights = includeHighlights && highlightProducts.length
    ? '\nHighlights from the checklist:\n' +
      highlightProducts.map((p) => `- ${p.name}: ${p.whyPair} (${p.buyingNote})`).join('\n') +
      '\n'
    : '';

  const unescapeHtml = (s) =>
    String(s || '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'");

  const text = [
    `Hi ${name},`,
    '',
    `${productName} — companion note from ZonCompare (${kit.title})`,
    '',
    ...introParagraphs.map((p) => unescapeHtml(p.replace(/<[^>]+>/g, ''))),
    plainHighlights,
    `${ctaLabel}: ${ctaUrl}`,
    `${secondaryLabel}: ${secondaryUrl}`,
    '',
    `Disclosure: As an Amazon Associate we earn from qualifying purchases. You pay no extra fee; purchases and returns are handled by Amazon or the seller.`,
    `Affiliate disclosure: ${disclosureUrl}`,
    '',
    `You received this because you purchased ${productName} on Gumroad.`,
    `Unsubscribe: ${unsubscribeUrl}`
  ]
    .filter((line) => line !== undefined)
    .join('\n');

  // Hard policy guard: never allow direct Amazon Associates links in email!
  assertNoDirectAmazonAffiliateLinks(html, `${step} HTML email`);
  assertNoDirectAmazonAffiliateLinks(text, `${step} plain-text email`);

  return {
    step,
    to: buyer.email,
    subject,
    html,
    text,
    meta: {
      kitSlug: kit.slug,
      productName,
      amazonAssociateTag: config.amazonAssociateTag,
      complianceChecked: true
    }
  };
}
