# How to Link Gumroad ↔ ZonCompare Website ↔ Amazon Affiliate Products

This guide explains the exact setup built into `PriNce1324/SirAli` to link **Gumroad (`https://siraliraza.gumroad.com/`)**, your **ZonCompare website**, and your **Amazon Associates affiliate links (`topreview0a3e-20`)** — safely and compliantly.

---

## 1. How the 3-Way Link Works

```
┌─────────────────────────────────┐
│  1. ZonCompare Website          │  products/index.html (all 20 Amazon finds + Gumroad guides)
│     index.html + kits/*.html    │  "Buy on Gumroad ($2 / $1+ / $5 / $6)" + Overlay Checkout
└──────────────┬──────────────────┘
               ▼
┌─────────────────────────────────┐
│  2. Gumroad Shop                │  https://siraliraza.gumroad.com/
│     Digital Guides & Catalogs   │  Post-purchase redirect + Custom Receipt + Webhook Ping
└──────────────┬──────────────────┘
               ▼
┌─────────────────────────────────┐
│  3. ZonCompare Product Pages    │  /kits/thank-you.html + /products/index.html#<ASIN>
│     & Gear Checklists           │  "Check exact price on Amazon ↗" (tag=topreview0a3e-20)
└─────────────────────────────────┘
```

---

## 2. Linking Website → Gumroad (2 Ways Built In)

Every Gumroad digital product on your website (`index.html` and `products/index.html`) links out to Gumroad in two ways:

1. **Direct Gumroad Store Links (with exact Gumroad prices):**
   - `https://siraliraza.gumroad.com/l/mapleadspro` — **MapLeads Pro ($2)**
   - `https://siraliraza.gumroad.com/l/100-kids-worksheets` — **Kids Worksheets Pack ($1+)**
   - `https://siraliraza.gumroad.com/l/youtube-automation` — **Faceless YouTube AI Cashflow Playbook ($5)**
   - `https://siraliraza.gumroad.com/l/earnwithai` — **How to Earn Money with AI ($6)**

2. **Inline Gumroad Overlay Checkout (buy right on your website without leaving):**
   In `products/index.html`, Gumroad's official overlay script is loaded:
   ```html
   <script src="https://gumroad.com/js/gumroad.js" defer></script>
   ```
   Any link with `data-gumroad-overlay-checkout="true"` opens Gumroad's secure checkout modal directly on your ZonCompare page!

---

## 3. Linking Gumroad → Website (3 Touchpoints)

1. **Post-Purchase Redirect URL (Settings → Product → Receipt / Redirect):**
   - MapLeads Pro: `https://zoncompare.siraliraza008.workers.dev/kits/thank-you.html?kit=mapleads-prospecting-desk&product=mapleadspro&src=gumroad`
   - Kids Worksheets: `https://zoncompare.siraliraza008.workers.dev/kits/thank-you.html?kit=kids-learning-family&product=100-kids-worksheets&src=gumroad`
   - Faceless YouTube: `https://zoncompare.siraliraza008.workers.dev/kits/thank-you.html?kit=faceless-youtube-creator&product=youtube-automation&src=gumroad`
   - Earn With AI: `https://zoncompare.siraliraza008.workers.dev/kits/thank-you.html?kit=ai-workflow-setup&product=earnwithai&src=gumroad`
   - All-20-Products Catalogs: `https://zoncompare.siraliraza008.workers.dev/products/index.html`
2. **Custom Receipt Text (≤500 chars):** Ready-to-paste copy for all 4 live products in `gumroad-products/README-GUMROAD-UPLOAD.md`, or apply automatically via Gumroad API v2 (`npm --prefix automation run gumroad-publish -- --apply`).
3. **Webhook Ping (`Settings → Advanced → Ping`):** Point Gumroad Ping to `https://<your-automation-host>/webhooks/gumroad` to trigger the automated 3-email buyer drip (D0 / D2 / D6) that routes buyers to ZonCompare gear pages.

---

## 4. Important Amazon Associates Rules (Protect Your `topreview0a3e-20` Account)

### A. Can I put exact live Amazon prices on my website or in Gumroad guides?
- **Why static typed Amazon prices are prohibited:** Under the Amazon Associates Operating Agreement, you **cannot** manually type or hardcode static Amazon prices (e.g. `"$279.99"`) on your website or in Gumroad products unless the price is fetched in real time through Amazon's official **Product Advertising API (PA-API 5.0)**. Hardcoding prices violates Amazon's terms and can lead to account closure.
- **What works right now (100% compliant):**
  - Your website shows **"Exact live price: check on Amazon ↗"** with a direct link to `https://www.amazon.com/dp/<ASIN>?tag=topreview0a3e-20`, so the buyer sees Amazon's exact real-time price immediately on Amazon's page.
- **How to enable automatic live Amazon prices later (Amazon PA-API 5.0):**
  - Amazon grants PA-API 5.0 access once your Associates account records 3 qualifying sales in 180 days.
  - Once approved, add your PA-API keys to `automation/.env`:
    ```env
    AMAZON_PAAPI_ACCESS_KEY=your_access_key
    AMAZON_PAAPI_SECRET_KEY=your_secret_key
    AMAZON_MARKETPLACE=www.amazon.com
    ```
  - `products/index.html` and `/api/amazon/live-prices` are already wired to display verified live prices automatically once configured.

### B. Can I put raw Amazon affiliate links directly inside Gumroad product pages or PDFs?
- **No — keep Amazon affiliate links on your ZonCompare website!** Amazon Associates prohibits Special Links in offline/PDF/email formats and restricts affiliate link placement. Placing direct `amazon.com/dp/...?tag=topreview0a3e-20` links inside Gumroad listings or Gumroad receipt text risks Amazon Associates compliance strikes.
- **The compliant solution already built into this repo:**
  - **Every single one of your 20 Amazon products** is listed with its direct affiliate link (`tag=topreview0a3e-20`) on your website at **`products/index.html#<ASIN>`**.
  - **Every single one of your 20 Amazon products** is ALSO packaged into Gumroad-ready digital catalogs in `gumroad-products/catalogs/*.zip` (Master 20-Product Directory + 3 Niche Category Directories).
  - Inside those Gumroad digital catalogs, every product has a direct 1-click link (`https://zoncompare.siraliraza008.workers.dev/products/index.html#<ASIN>`) that jumps straight to that exact product card on ZonCompare and highlights its **"Check exact price on Amazon ↗"** button!

---

## 5. Publishing Every-Product Catalogs to Gumroad (1 Command)

1. Create an access token in Gumroad → **Settings → Advanced → Applications**.
2. Copy `automation/.env.example` to `automation/.env` and set `GUMROAD_ACCESS_TOKEN=...` locally (never share tokens in chat and never commit `automation/.env`).
3. Run:

```bash
# Update existing 4 Gumroad products + attach their companion checklists
npm --prefix automation run gumroad-publish -- --apply --upload-files

# Create & upload the 4 every-product digital catalogs (covering all 20 Amazon products) on Gumroad
npm --prefix automation run gumroad-create-catalogs -- --apply
```

You can also upload the 4 ZIPs in `gumroad-products/catalogs/` manually inside Gumroad → **Products → New digital product**.
