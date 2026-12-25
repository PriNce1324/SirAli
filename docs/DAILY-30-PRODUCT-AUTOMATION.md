# Daily 30 — Automatic Gumroad + ZonCompare product publishing

This repo now ships a **daily publishing pipeline** that pushes up to **30 new products per day**
to two places at once:

| Destination | What lands there | Where it lives |
|---|---|---|
| **ZonCompare** (your site) | A dated batch of product cards with direct Amazon affiliate links (`tag=topreview0a3e-20`) | `assets/data/daily/<YYYY-MM-DD>.json` + `assets/data/daily-index.json` → rendered at **`/products/daily.html`** |
| **Gumroad** | One digital product per day containing the same batch as an HTML + Markdown + CSV checklist, uploaded through the official **Gumroad API v2** | `gumroad-products/daily/daily-30-<date>.zip` → `https://siraliraza.gumroad.com/l/daily-30-<date>` |

It runs on a schedule in GitHub Actions (`.github/workflows/daily-30-publish.yml`, daily at **06:17 UTC**),
commits the new batch back to the repo, and the Pages deploy workflow publishes it automatically.

---

## 1. Connect Gumroad to this repo (one-time setup, 3 minutes)

1. **Create a Gumroad access token**
   Gumroad → **Settings → Advanced → Applications → Create application / New token**
   (scopes: `view_products`, `edit_products`, `view_sales`, `create_products`).
2. **Add it to GitHub as a secret** (never paste it in chat or commit it):

   ```bash
   gh secret set GUMROAD_ACCESS_TOKEN --repo PriNce1324/SirAli
   # paste the token when prompted
   ```

   Optional secrets:

   | Secret | Why |
   |---|---|
   | `SITE_BASE_URL` | Canonical site URL used in Gumroad receipts (defaults to `https://zoncompare.siraliraza008.workers.dev`) |
   | `AMAZON_PAAPI_ACCESS_KEY` / `AMAZON_PAAPI_SECRET_KEY` | Lets the pipeline pull **real** Amazon products (ASINs, titles, images, live prices) automatically |
   | `DAILY_PAAPI_KEYWORDS` | Comma-separated search terms for PA-API, e.g. `kitchen gadgets,home office,travel essentials` |
   | `ADMIN_API_KEY` | Protects the `POST /api/daily/run` endpoint |
3. **Test the workflow manually**
   GitHub → **Actions → “Daily 30 — Publish to ZonCompare + Gumroad” → Run workflow**.
   Leave `limit=30`, `mode=batch`, `apply=true`.

That's it — every day at 06:17 UTC a new batch appears on `/products/daily.html` and a new
digital product is created on Gumroad with a receipt linking buyers back to the site.

### Run it locally instead

```bash
cd automation
cp .env.example .env          # then set GUMROAD_ACCESS_TOKEN=... (never share it)

npm run daily-status          # what's published, what's queued, is PA-API configured?
npm run daily-publish         # dry run: builds ZonCompare data + Gumroad ZIP, no upload
npm run daily-publish-apply   # real run: also creates/uploads the Gumroad product
```

Useful flags:

```bash
node src/cli.js daily-publish --limit 30 --apply --archive-inbox
node src/cli.js daily-publish --mode individual --limit 5   # one Gumroad product per item
node src/cli.js daily-publish --date 2026-12-26             # backfill a specific date
node src/cli.js daily-publish --no-remote                   # skip the live-catalog source
node src/cli.js daily-status
node src/cli.js daily-reset --yes                           # clear the ledger and start over
```

---

## 2. Where do 30 products/day come from?

The pipeline **never invents products**. It reads from real sources, in this priority order,
de-duplicating by ASIN and skipping anything already published:

| # | Source | Status | Notes |
|---|---|---|---|
| 1 | **Inbox** — `automation/queue/inbox/*.csv` / `*.json` | always available | Drop exports here; the run archives them to `automation/queue/processed/` |
| 2 | **Verified catalog** — `assets/data/catalog.json` (+ `extraProducts`) | 20 products | Real ASINs, images, buying notes |
| 3 | **Amazon PA-API 5.0** — `SearchItems` | needs keys | The fully automatic way to reach 30/day: real ASINs, titles, images, live prices |
| 4 | **Live ZonCompare catalog** — `GET /api/products` or `/assets/data/catalog.json` | best effort | Gracefully skipped if unreachable |

**Inbox row format** (`automation/queue/templates/products-template.csv`):

```csv
asin,name,category,imageUrl,buyingNote,whyPair
B0XXXXXXXX,Product name,Home & kitchen,https://m.media-amazon.com/images/I/x.jpg,Check the model number.,Why it belongs in the edit.
```

Only `asin` + `name` are required. Invalid ASINs are skipped, never fabricated.

**PA-API 5.0** is unlocked by Amazon after **3 qualifying sales in 180 days**. Once approved,
add the two keys + keywords and the pipeline pulls real products on its own — no inbox needed.

> ⚠️ Your verified pool is 20 products, and the seeded batch dated `2026-12-25` already published
> all of them. To keep 30/day flowing, add PA-API keys **or** drop rows into
> `automation/queue/inbox/`. The CLI prints a warning whenever a run can't fill the limit.

---

## 3. Compliance rules the pipeline enforces (Amazon Associates)

- **No hardcoded Amazon prices.** ZonCompare cards say “Check exact price on Amazon ↗”; live
  prices are only shown when PA-API returns a real snapshot, and are labelled as a snapshot.
- **No raw Amazon affiliate URLs inside Gumroad.** The daily ZIP, Gumroad description and
  receipt text only contain ZonCompare deep links (`/products/daily.html#<ASIN>` /
  `/products/daily.html#daily-30-<date>`). A guard throws if an `amazon.com/…?tag=` URL ever
  reaches a Gumroad receipt or description.
- **Disclosure everywhere.** Every generated page/checklist carries “As an Amazon Associate we
  earn from qualifying purchases.”
- **No invented ratings, reviews, or availability.** Buying notes stay editorial.

---

## 4. API endpoints (for the dashboard / other automations)

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/daily/status` | public | Ledger, last batch, inbox queue, PA-API readiness |
| `POST` | `/api/daily/run` | `X-Admin-Key` when `ADMIN_API_KEY` is set | Trigger a run: `{ "limit": 30, "mode": "batch", "apply": false }` |

```bash
curl -s http://localhost:8787/api/daily/status | jq '.lastBatch, .inbox, .amazonPaapiConfigured'

curl -s -X POST http://localhost:8787/api/daily/run \
  -H 'Content-Type: application/json' -H "X-Admin-Key: $ADMIN_API_KEY" \
  -d '{"limit":30,"mode":"batch","apply":false}' | jq '.published, .warnings'
```

`apply` is only honoured when `GUMROAD_ACCESS_TOKEN` exists — otherwise the run publishes the
ZonCompare batch and reports why Gumroad was skipped.

---

## 5. What each run produces

```
assets/data/daily/2026-12-25.json      # dated batch shard (products + affiliate deep links)
assets/data/daily-index.json           # ledger of every batch, newest first
gumroad-products/daily/daily-30-2026-12-25.zip   # index.html + catalog.md + products.csv
gumroad-products/daily/source/<batch>/           # unzipped source files
automation/state/daily-publish.json              # which ASINs are already published
```

The Gumroad product is created with:

- `custom_permalink`: `daily-30-<date>`
- price `$1+` (pay what you want, suggested `$2`)
- description: batch title + product list + disclosure
- uploaded ZIP via the 4-step `/v2/files/presign → PUT parts → /v2/files/complete` flow
- `custom_receipt_text`: thanks message + link to `/products/daily.html#daily-30-<date>` (≤ 500 chars)
- button text: “Open your Daily 30 list”

With `--mode individual`, the run instead creates **one Gumroad product per Amazon find**
(`zoncompare-pick-<asin>-<slug>`), 30 per day. Use this only if you want a large Gumroad
catalogue; it is slower and rate-limited more aggressively.

---

## 6. Troubleshooting

| Symptom | Fix |
|---|---|
| `Only N/30 unpublished products were available` | Add PA-API keys or inbox rows — the pool is exhausted |
| `Missing GUMROAD_ACCESS_TOKEN — Gumroad upload skipped` | Add the repo secret / set it in `automation/.env` |
| `PA-API 5.0 not configured` | Expected until Amazon approves PA-API (needs 3 qualifying sales in 180 days) |
| `source remote → fetch failed` | The live catalog endpoint is unreachable; harmless, other sources still run |
| Nothing committed by the Action | `git diff` was empty — today's batch was already published |
| Want to republish everything | `node src/cli.js daily-reset --yes` then re-run |
