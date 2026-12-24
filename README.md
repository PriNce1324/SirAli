# ZonCompare — The Everyday Edit (Google → Amazon affiliate site)

A fast, SEO-ready companion site for **[ZonCompare](https://zoncompare.siraliraza008.workers.dev/)**
that turns **Google Search + Google Maps traffic** into **catalog visits and
Amazon Associates** clicks (tag: `topreview0a3e-20`).

```
Google Search / Maps (GBP)
        │
        ▼
┌─────────────────────────────────┐
│  ZonCompare — The Everyday Edit │  ← this repo (buying guides, schema, map)
│  buying guides + LocalBusiness  │
└──────────────┬──────────────────┘
               ▼
   ┌───────────┴────────────┐
   ▼                        ▼
Catalog (workers.dev)   Amazon (tag: topreview0a3e-20)
408 finds · 8 categories        ▼
                          Commission on sale
```

## Pages

| File | Purpose |
|---|---|
| `index.html` | Home: hero, spotlight find, 8 real categories, featured guides, **map + business card** |
| `guides/index.html` | Buying guides hub — 3 local guides + links to the 2 guides on the main site |
| `guides/headphones-comparison.html` | Guide: over-ear vs on-ear vs earbuds vs speakers |
| `guides/laptop-comparison.html` | Guide: Windows vs Chromebook vs MacBook |
| `guides/fitness-equipment-comparison.html` | Guide: bands vs dumbbells vs kettlebells vs wearables |
| `kits/index.html` | **Buyer Gear Kits hub + interactive Gumroad redirect & receipt builder** |
| `kits/thank-you.html` | **Dynamic post-purchase landing page** for Gumroad buyers |
| `kits/faceless-youtube-creator.html` | Companion gear kit for Faceless YouTube & creator guides |
| `kits/ai-workflow-setup.html` | Companion gear kit for AI & remote workflow guides |
| `kits/home-everyday-starter.html` | Default companion gear kit for general buyers |
| `assets/data/catalog.json` | Verified ASIN catalog & Gumroad → gear kit mappings (`tag=topreview0a3e-20`) |
| `automation/` | **Zero-dependency Node.js Gumroad webhook, API v2 client, 3-email drip & live dashboard (`/dashboard`)** |
| `docs/GUMROAD-AMAZON-AUTOMATION.md` | **Step-by-step Gumroad → Amazon affiliate automation playbook** |
| `about.html` | Who we are, how we work, editorial standards |
| `contact.html` | **Contact + embedded Google Map** (NAP consistency) |
| `disclosure.html` | Affiliate disclosure — mirrors the live site's wording |
| `sitemap.xml`, `robots.txt` | SEO plumbing |
| `docs/GOOGLE-BUSINESS-PROFILE.md` | **Step-by-step GBP + Maps setup** |

All content follows the main site's voice: *independent buying guides, not
hands-on reviews; no live prices/ratings; confirm the exact listing on Amazon.*

## Run locally

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

## ⚡ Pre-launch checklist

1. **Base URL** — canonical/OG/schema/sitemap currently point at the live
   address `https://zoncompare.siraliraza008.workers.dev/`. If this site is
   deployed under its **own domain**, swap the base everywhere:
   ```bash
   grep -rl 'https://zoncompare.siraliraza008.workers.dev' . --include='*.html' --include='*.xml' --include='*.txt' \
     | xargs sed -i 's|https://zoncompare.siraliraza008.workers.dev|https://YOUR-DOMAIN.com|g'
   ```
   (Cross-links to `/products/`, `/posts/` and `/guides` should **stay** on the
   workers.dev address — that's where the catalog and buying room live.)
2. **Address / phone** — currently `Gulberg III, Lahore`. Put the real street
   address in `index.html` + `contact.html` (schema + visible card) — keep all
   copies identical, then add a phone to the schema.
3. **Contact email** — the main site notes *"a public email address has not
   been configured yet"*. Add one to `contact.html` (and to `site.config.js` on
   the main project).
4. **Contact form** — the demo form doesn't send; wire it to Formspree or
   Netlify Forms (`action="https://formspree.io/f/xxxx"`).
5. **GBP link** — after creating the Google Business Profile (see
   `docs/GOOGLE-BUSINESS-PROFILE.md`), add it as `"sameAs"` in the schema and
   link it from `about.html`.

## Adding a new guide

1. Copy an existing guide: `cp guides/headphones-comparison.html guides/NEW.html`
2. Update: title, meta description, canonical, JSON-LD
   (`BreadcrumbList`, `Article`, `FAQPage`), content, images
3. Add it to `guides/index.html`, `index.html` (featured), footer links, and
   `sitemap.xml` (with today's date)
4. Use **real products** from the catalog — link
   `https://zoncompare.siraliraza008.workers.dev/products/<ASIN>` for details and
   `https://www.amazon.com/dp/<ASIN>?tag=topreview0a3e-20` for the paid link
5. Keep the disclosure note and `rel="sponsored nofollow noopener` on every
   Amazon link; keep the "not a hands-on review" framing honest

## Deploy (GitHub Pages, free)

```bash
git add . && git commit -m "zoncompare site" && git push origin arena/06d81f91-sirali
```

Then: repo **Settings → Pages → Source: `arena/06d81f91-sirali` branch / root**.

## Compliance (already built in — don't remove)

- ✅ Disclosure page mirroring the live site's exact wording
- ✅ `rel="sponsored nofollow"` on all Amazon links (all carry `topreview0a3e-20`)
- ✅ Amazon Associates notice in every footer
- ✅ Honest editorial framing — "not a hands-on review", no invented test results
- ✅ No displayed prices/ratings/availability (matches main-site policy)
- ✅ "Check on Amazon" buttons instead of stale price claims
- ✅ Product-photo disclaimer: confirm model, color, accessories on Amazon;
  purchases and returns handled by Amazon or the seller
- ✅ Article + FAQ + LocalBusiness + Breadcrumb schema (no fake AggregateRating)
- ✅ No fake GBP address, no keyword stuffing — see `docs/GOOGLE-BUSINESS-PROFILE.md`

## Google Business Profile

The GBP **must be created manually in your Google account** (verification
requires you): follow **`docs/GOOGLE-BUSINESS-PROFILE.md`** step by step.
Business name: **ZonCompare** (must match the site brand).

## Related repos

- Main catalog/buying room: `github.com/siraliraza008-cmyk/zoncompare`
  (deploys to `zoncompare.siraliraza008.workers.dev`)
