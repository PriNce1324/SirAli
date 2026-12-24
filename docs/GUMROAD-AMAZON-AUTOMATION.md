# Gumroad → ZonCompare Amazon Affiliate Automation Guide

**Amazon Associates Tracking ID:** `topreview0a3e-20`  
**Brand / Companion Site:** ZonCompare — *The Everyday Edit* (`https://zoncompare.siraliraza008.workers.dev/`)  
**Gumroad Shop Wired In:** `https://siraliraza.gumroad.com/` (Seller: `siraliraza` / Ali Raza — all 4 live products mapped, led by `MapLeads Pro` / `mapleadspro`)

This repository now includes a complete, policy-compliant automation pipeline that turns **Gumroad digital product buyers** into **ZonCompare visitors and Amazon Associates clicks (`topreview0a3e-20`)** without risking your Amazon Associates or Gumroad accounts.

---

## Architecture Overview

```
Gumroad Buyer Purchase
   │
   ├── 1. Instant Post-Purchase Redirect (Gumroad → ZonCompare)
   │      └── /kits/thank-you.html?kit=<matched-kit>&product=<slug>&src=gumroad
   │
   ├── 2. Custom Receipt Message (Gumroad Receipt Tab / API v2)
   │      └── Friendly link to the matched ZonCompare Gear Kit + disclosure
   │
   ├── 3. Automated Webhook Receiver (POST /webhooks/gumroad)
   │      ├── Verifies X-Gumroad-Signature (HMAC-SHA256, 5-min window) or path secret
   │      ├── Deduplicates by sale_id (safe across Gumroad retries)
   │      ├── Cancels pending emails automatically on refund / dispute / unsubscribe
   │      └── Matches Gumroad product → ZonCompare Companion Gear Kit
   │
   └── 4. Policy-Compliant 3-Email Onboarding Drip (D0 / D2 / D6)
          ├── Links ONLY to your ZonCompare pages (NEVER raw Amazon affiliate links in email!)
          ├── Routes buyer to /kits/thank-you.html & relevant buying guide
          └── Buyer clicks compliant rel="sponsored nofollow noopener" links → amazon.com (tag=topreview0a3e-20)
```

---

## ⚠️ Built-In Compliance Guardrails (Do Not Remove)

1. **No Amazon affiliate links inside emails:** Amazon Associates Operating Agreement prohibits embedding Special Links (`amazon.com/...?tag=...`) directly in emails. Our `automation/src/affiliate.js` enforces `assertNoDirectAmazonAffiliateLinks()` on every generated email — buyers always click from your own compliant ZonCompare page first.
2. **Conspicuous disclosure everywhere:** Every gear kit page and email carries *"As an Amazon Associate we earn from qualifying purchases. You pay no extra fee."*
3. **Honest editorial policy:** No stale prices, no invented ratings, no fake hands-on test claims — consistent with the existing ZonCompare site.
4. **Clean link attributes:** Every Amazon link carries `rel="sponsored nofollow noopener"` and `tag=topreview0a3e-20`.
5. **Automatic refund & unsubscribe protection:** Gumroad `refund` / `dispute` pings cancel queued follow-up emails immediately.

---

## Companion Gear Kits & Live `siraliraza.gumroad.com` Product Mapping

| Live Gumroad Product | Gumroad URL & Product ID | Matched ZonCompare Gear Kit | Static Gear Page |
|---|---|---|---|
| **MapLeads Pro — Google Maps Lead Extractor** (`$2`) | `https://siraliraza.gumroad.com/l/mapleadspro` · ID `ahrcxf` | **MapLeads Pro — Prospecting & Desk Kit** | `kits/mapleads-pro-desk.html` |
| **Kids Worksheets Pack — 100 Printable Pages** (`$1+`) | `https://siraliraza.gumroad.com/l/100-kids-worksheets` · ID `xwkdsr` | **Kids Learning & Family Essentials Kit** | `kits/kids-learning-family.html` |
| **Faceless YouTube AI Cashflow Playbook** (`$5`) | `https://siraliraza.gumroad.com/l/youtube-automation` · ID `lcnbda` | **Faceless YouTube Creator Gear Kit** | `kits/faceless-youtube-creator.html` |
| **How to Earn Money with AI — 20 Websites Playbook** (`$6`) | `https://siraliraza.gumroad.com/l/earnwithai` · ID `fxkjdu` | **AI & Remote Workflow Desk Kit** | `kits/ai-workflow-setup.html` |
| **Any future / general Gumroad product** | Default fallback | **Home & Everyday Essentials Kit** | `kits/home-everyday-starter.html` |
| **Fitness / Workout / Wellness guides** | Keyword-matched | **Home Fitness & Wellness Kit** | `kits/thank-you.html?kit=home-fitness-routine` |

All product recommendations are stored in **`assets/data/catalog.json`** using verified ASINs already in ZonCompare's shelf and Amazon Associates tag `topreview0a3e-20`.

---

## Quick Start (Run Locally in 10 Seconds)

No external npm packages are required — everything runs on Node.js 22 built-ins!

```bash
cd automation
npm start
```

Then open in your browser:
- **Live Automation Control Panel:** `http://localhost:8787/dashboard`
- **Gear Kits Hub & Link Builder:** `http://localhost:8787/kits/index.html`
- **Buyer Welcome Preview:** `http://localhost:8787/kits/thank-you.html?kit=faceless-youtube-creator&product=faceless-youtube-ai-cashflow&name=Alex&src=gumroad`

### Useful CLI Commands

```bash
cd automation

# 1. Print every kit's compliant Amazon affiliate links + Gumroad redirect URLs
node src/cli.js build-links

# 2. Simulate a Gumroad sale end-to-end (creates buyer, matches kit, writes D0 email to data/outbox/)
node src/cli.js simulate-sale --product "Faceless YouTube AI Cashflow Guide" --permalink faceless-youtube-ai-cashflow --email buyer@example.com --name "Alex Khan"

# 3. Fast-forward 7 days and deliver scheduled D2 & D6 follow-up emails
node src/cli.js run-queue --advance-minutes 10080

# 4. Export sales & Amazon click attribution to CSV
node src/cli.js export-csv

# 5. Run full automated test suite (unit + integration + static compliance audit)
npm test
```

---

## Step-by-Step Gumroad Account Setup

### Step 1 — Instant Setup (Works Today on Static Hosting)

You don't even need a server running to start sending Gumroad buyers to Amazon finds!

1. Deploy this repository to GitHub Pages (or copy the new `kits/` folder and `assets/data/catalog.json` + `assets/js/gumroad-bridge.js` to your live `zoncompare.siraliraza008.workers.dev` project).
2. Open **Gumroad → Products → Edit your product → Settings → Receipt / Redirect** for each of your 4 live products (`https://siraliraza.gumroad.com/`):

   - **MapLeads Pro — Google Maps Lead Extractor** (`https://siraliraza.gumroad.com/l/mapleadspro` · ID `ahrcxf`):
     - **Redirect URL:**
       ```
       https://zoncompare.siraliraza008.workers.dev/kits/thank-you.html?kit=mapleads-prospecting-desk&product=mapleadspro&src=gumroad
       ```
     - **Custom Receipt Text:**
       ```
       Thanks for downloading MapLeads Pro! See our optional Prospecting & Desk Gear Kit on ZonCompare: https://zoncompare.siraliraza008.workers.dev/kits/thank-you.html?kit=mapleads-prospecting-desk&product=mapleadspro&src=gumroad (As an Amazon Associate we earn from qualifying purchases.)
       ```

   - **Kids Worksheets Pack — 100 Printable Pages** (`https://siraliraza.gumroad.com/l/100-kids-worksheets` · ID `xwkdsr`):
     - **Redirect URL:**
       ```
       https://zoncompare.siraliraza008.workers.dev/kits/thank-you.html?kit=kids-learning-family&product=100-kids-worksheets&src=gumroad
       ```
     - **Custom Receipt Text:**
       ```
       Thanks for downloading our 100 Printable Kids Worksheets! See our optional Kids Learning & Family Gear Kit on ZonCompare: https://zoncompare.siraliraza008.workers.dev/kits/thank-you.html?kit=kids-learning-family&product=100-kids-worksheets&src=gumroad (As an Amazon Associate we earn from qualifying purchases.)
       ```

   - **Faceless YouTube AI Cashflow Playbook** (`https://siraliraza.gumroad.com/l/youtube-automation` · ID `lcnbda`):
     - **Redirect URL:**
       ```
       https://zoncompare.siraliraza008.workers.dev/kits/thank-you.html?kit=faceless-youtube-creator&product=youtube-automation&src=gumroad
       ```
     - **Custom Receipt Text:**
       ```
       Thanks for your Faceless YouTube Playbook order! Pair it with our free Creator Gear Checklist on ZonCompare: https://zoncompare.siraliraza008.workers.dev/kits/thank-you.html?kit=faceless-youtube-creator&product=youtube-automation&src=gumroad (As an Amazon Associate we earn from qualifying purchases.)
       ```

   - **How to Earn Money with AI — 20 Websites Playbook** (`https://siraliraza.gumroad.com/l/earnwithai` · ID `fxkjdu`):
     - **Redirect URL:**
       ```
       https://zoncompare.siraliraza008.workers.dev/kits/thank-you.html?kit=ai-workflow-setup&product=earnwithai&src=gumroad
       ```
     - **Custom Receipt Text:**
       ```
       Thanks for your AI Playbook order! See our AI & Remote Workflow Desk Kit on ZonCompare: https://zoncompare.siraliraza008.workers.dev/kits/thank-you.html?kit=ai-workflow-setup&product=earnwithai&src=gumroad (As an Amazon Associate we earn from qualifying purchases.)
       ```

   - **Any future / general Gumroad product** → set Post-Purchase Redirect URL to:
     ```
     https://zoncompare.siraliraza008.workers.dev/kits/thank-you.html?kit=home-everyday-starter&src=gumroad
     ```
3. You can also run `cd automation && npm run gumroad-links` anytime to print all 4 exact redirect URLs and receipt messages in your terminal.

### Step 2 — Live Webhook + Automated 3-Email Sequence

1. Deploy the Node server (`cd automation && npm start`) to Render, Railway, Fly.io, or a VPS (binds to `0.0.0.0:$PORT`).
2. Copy `automation/.env.example` to `automation/.env` and fill in:
   - `PUBLIC_BASE_URL` and `SITE_BASE_URL`
   - `GUMROAD_WEBHOOK_SECRET` (enable **Ping Signing** in Gumroad → Settings → Advanced → Ping Signing)
   - `MAIL_PROVIDER=resend` (plus `RESEND_API_KEY`) or `MAIL_PROVIDER=brevo` (plus `BREVO_API_KEY`) and `FROM_EMAIL`
   - Optional: `GOOGLE_SHEET_WEBHOOK_URL` if you want every Gumroad sale mirrored automatically to your Google Sheet
3. In Gumroad:
   - Go to **Settings → Advanced → Ping** and set your Ping URL to `https://YOUR-SERVER/webhooks/gumroad`.
   - Optionally create an Access Token in **Settings → Advanced → Applications** (`edit_products` + `account` scopes) and run:
     ```bash
     node src/cli.js gumroad-sync                  # Inspect all your Gumroad products & auto-matched kits
     node src/cli.js gumroad-update-receipts       # Dry-run receipt updates via Gumroad API v2
     node src/cli.js gumroad-update-receipts --apply  # Save receipt updates automatically
     node src/cli.js gumroad-register-ping --url https://YOUR-SERVER/webhooks/gumroad
     ```

### Step 3 — Customize Product-to-Kit Mapping

Edit `automation/config/products.json` whenever you add a new Gumroad product:
- Add its `productIds` (from Gumroad) or `permalinks` or `keywords`
- Choose which `kitSlug` to route buyers to (`faceless-youtube-creator`, `ai-workflow-setup`, `home-everyday-starter`, `home-fitness-routine`)
- Add any new verified Amazon ASINs to `assets/data/catalog.json` (keep `tag=topreview0a3e-20` and honest buying notes!)
