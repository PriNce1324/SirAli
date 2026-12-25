# ZonCompare — The Everyday Edit (Buying Guides, Gear Kits & Gumroad → Amazon Affiliate Automation)

A fast, SEO-ready static site and zero-dependency **Gumroad → ZonCompare Amazon Affiliate** automation engine (Amazon Associates tag: **`topreview0a3e-20`**) connected to the live ZonCompare catalog (`https://zoncompare.siraliraza008.workers.dev/`) and live Gumroad shop (`https://siraliraza.gumroad.com/`).

```
Gumroad Buyer (siraliraza.gumroad.com)
        │  (webhook ping + post-purchase redirect + 3-email drip)
        ▼
┌──────────────────────────────────────┐
│  ZonCompare — Buyer Gear Kits &      │  ← this repo (static site + Node automation)
│  Independent Buying Guides           │
└──────────────────┬───────────────────┘
                   ▼
   ┌───────────────┴────────────────┐
   ▼                                ▼
Catalog (workers.dev)     Amazon (tag: topreview0a3e-20)
408 finds · 8 categories  (rel="sponsored nofollow noopener")
                                   ▼
                          Qualifying purchases
```

## Pages & Key Directories

| Path | Purpose |
|---|---|
| `index.html` | Home: hero, spotlight find, 8 real categories, featured guides, Gumroad shop links, business overview |
| `products/index.html` | **All 20 Amazon Finds (with `tag=topreview0a3e-20`) + Live Gumroad Shop directory & inline overlay checkout** |
| `products/daily.html` | **Daily 30 — every automated daily batch of up to 30 new finds (rendered from `assets/data/daily/*.json`)** |
| `guides/index.html` | Buying guides hub — 3 local type-level guides + links to the live buying room |
| `guides/headphones-comparison.html` | Guide: over-ear vs on-ear vs earbuds vs portable/smart speakers |
| `guides/laptop-comparison.html` | Guide: Windows laptop vs Chromebook vs MacBook |
| `guides/fitness-equipment-comparison.html` | Guide: bands vs dumbbells vs benches vs weighted wearables |
| `kits/index.html` | **Buyer Gear Kits hub + interactive Gumroad redirect & receipt builder** |
| `kits/thank-you.html` | **Dynamic post-purchase landing page** for Gumroad buyers |
| `kits/mapleads-pro-desk.html` | Companion gear kit for **MapLeads Pro** (`/l/mapleadspro`) |
| `kits/kids-learning-family.html` | Companion gear kit for **Kids Worksheets Pack** (`/l/100-kids-worksheets`) |
| `kits/faceless-youtube-creator.html` | Companion gear kit for **Faceless YouTube AI Cashflow Playbook** (`/l/youtube-automation`) |
| `kits/ai-workflow-setup.html` | Companion gear kit for **How to Earn Money with AI** (`/l/earnwithai`) |
| `kits/home-everyday-starter.html` | Default companion gear kit for general Gumroad buyers |
| `kits/home-fitness-routine.html` | Companion gear kit for workout plans, habit journals, and wellness guides |
| `assets/data/catalog.json` | Verified ASIN catalog (18 real products) & Gumroad → gear kit mappings (`tag=topreview0a3e-20`) |
| `assets/js/gumroad-bridge.js` | Dynamic buyer hub loader (works at any path depth) & tracked Amazon click beacons |
| `assets/js/daily.js` | Renders daily batches; appends `tag=topreview0a3e-20` + `rel="sponsored nofollow noopener"` to every Amazon link |
| `assets/data/daily/` + `daily-index.json` | Dated daily batch shards + batch ledger (written by the daily publisher) |
| `automation/queue/inbox/` | **Drop `*.csv` / `*.json` product lists here — the daily publisher consumes and archives them** |
| `gumroad-products/` | **Ready-to-upload companion digital checklist ZIPs** + copy-paste receipts for `siraliraza.gumroad.com` |
| `automation/` | **Zero-dependency Node.js Gumroad webhook, API v2 uploader, 3-email drip & `/dashboard`** |
| `wrangler.jsonc` + `worker.js` | **1-command Cloudflare Workers static deploy** for `zoncompare.siraliraza008.workers.dev` |
| `.github/workflows/deploy-pages.yml` | **Automatic GitHub Pages deploy** on push to `main` |
| `404.html`, `sitemap.xml`, `robots.txt` | SEO & clean static error handling |
| `about.html`, `contact.html`, `disclosure.html` | Editorial standards, working GitHub-issue contact form, affiliate disclosure |
| `docs/GUMROAD-AMAZON-AUTOMATION.md` | Step-by-step Gumroad → Amazon affiliate automation playbook |
| `docs/LINK-GUMROAD-TO-WEBSITE.md` | Step-by-step guide to linking Gumroad ↔ Website ↔ Amazon & live price rules |
| `docs/DAILY-30-PRODUCT-AUTOMATION.md` | **Daily 30 pipeline: connect Gumroad, publish 30 products/day to ZonCompare + Gumroad, sources & compliance** |
| `.github/workflows/daily-30-publish.yml` | **Daily 06:17 UTC cron that publishes the batch and commits it back to the repo** |
| `docs/GOOGLE-BUSINESS-PROFILE.md` | Step-by-step Google Business Profile & Maps setup |

## Run Locally & Test Automation

```bash
# 1. Start the full site + Gumroad webhook + live automation dashboard (/dashboard)
npm --prefix automation start

# 2. Run the automated test suite
npm --prefix automation test

# 3. Verify live Gumroad products (siraliraza.gumroad.com) with zero API key required
npm --prefix automation run gumroad-verify-live

# 4. Daily 30 pipeline — status, dry run, then a real Gumroad upload
npm --prefix automation run daily-status
npm --prefix automation run daily-publish          # builds ZonCompare data + Gumroad ZIP only
npm --prefix automation run daily-publish-apply    # also creates/uploads the Gumroad product
```

## Daily 30 products/day → ZonCompare + Gumroad

`.github/workflows/daily-30-publish.yml` runs every day at **06:17 UTC** and:

1. selects up to **30 new products** (never repeats an ASIN) from real sources — inbox CSV/JSON,
   the verified catalog, Amazon **PA-API 5.0** when keys exist, or the live catalog API;
2. writes `assets/data/daily/<date>.json` + `assets/data/daily-index.json`, rendered at
   **`/products/daily.html`** with direct `tag=topreview0a3e-20` links (no cached prices);
3. builds `gumroad-products/daily/daily-30-<date>.zip` (HTML + Markdown + CSV) and uploads it as a
   **$1+ Gumroad digital product** via Gumroad API v2, with a receipt that links buyers back to
   `/products/daily.html#daily-30-<date>`;
4. commits the batch back to the repo so the Pages deploy ships it automatically.

Add the repo secret `GUMROAD_ACCESS_TOKEN` (Gumroad → Settings → Advanced → Applications):

```bash
gh secret set GUMROAD_ACCESS_TOKEN --repo PriNce1324/SirAli
```

Optional: `AMAZON_PAAPI_ACCESS_KEY` + `AMAZON_PAAPI_SECRET_KEY` (real automatic 30/day once Amazon
approves PA-API) and `DAILY_PAAPI_KEYWORDS`. Full guide: **`docs/DAILY-30-PRODUCT-AUTOMATION.md`**.

## Deploy This Repo Live

### Option A: Cloudflare Workers (restores `/kits/*` on `zoncompare.siraliraza008.workers.dev`)
Connect `PriNce1324/SirAli` in Cloudflare Workers Builds (deploy command: `npx wrangler deploy`) or run locally with Wrangler authenticated:

```bash
npx wrangler deploy
```

### Option B: GitHub Pages (free, automatic)
Merge the PR to `main`, then in GitHub open **Settings → Pages → Source: GitHub Actions**. The included `.github/workflows/deploy-pages.yml` deploys the static site automatically.

## Upload & Sync on Gumroad (`siraliraza.gumroad.com`)

Ready-to-upload bonus checklist ZIPs for all 4 live products are already built in `gumroad-products/`. To update custom receipt texts, summaries, and upload the companion ZIPs automatically via Gumroad API v2:

1. Create an access token in Gumroad → **Settings → Advanced → Applications**.
2. Copy `automation/.env.example` to `automation/.env` and set `GUMROAD_ACCESS_TOKEN=...` locally (never share tokens in chat and never commit `automation/.env`).
3. Run:

```bash
# Preview changes (dry-run)
npm --prefix automation run gumroad-publish

# Apply receipt & summary updates + upload companion ZIPs via Gumroad API v2
npm --prefix automation run gumroad-publish -- --apply --upload-files
```

See `gumroad-products/README-GUMROAD-UPLOAD.md` for copy-paste descriptions, receipt texts, and manual upload instructions.

## Compliance (Built In — Do Not Remove)

- ✅ Disclosure page mirroring the live site's exact wording (`disclosure.html`)
- ✅ `rel="sponsored nofollow noopener"` and `tag=topreview0a3e-20` on all Amazon links
- ✅ Hard runtime guard (`assertNoDirectAmazonAffiliateLinks`) preventing raw Amazon affiliate URLs in emails or Gumroad receipts
- ✅ Amazon Associates notice in every footer
- ✅ Honest editorial framing — "not a hands-on review", no invented live prices, ratings, or AggregateRating schema
- ✅ Product-photo disclaimer: confirm exact model, color, and accessories on Amazon; purchases and returns handled by Amazon or the seller
