# Sir Ali Media Hub — Amazon Affiliate Reviews Site

A fast, SEO-ready static review website that turns **Google Search + Google Maps
traffic** into **Amazon Associates** clicks (tag: `topreview0a3e-20`).

```
Google Search / Maps (GBP)
        │
        ▼
┌──────────────────────────────┐
│  Sir Ali Media Hub website   │  ← this repo (reviews, schema, map)
│  reviews + LocalBusiness     │
└──────────────┬───────────────┘
               ▼
        Amazon (tag: topreview0a3e-20)
               ▼
        Commission on sale
```

## Pages

| File | Purpose |
|---|---|
| `index.html` | Home: featured reviews, process, **map + business card** |
| `reviews/index.html` | Review library |
| `reviews/best-wireless-earbuds.html` | Full buying guide (template to copy) |
| `reviews/best-budget-laptops.html` | Full buying guide |
| `reviews/best-air-fryers.html` | Full buying guide |
| `about.html` | Who we are + editorial policy |
| `contact.html` | **Contact + embedded Google Map** (NAP consistency) |
| `disclosure.html` | Amazon Associates / FTC disclosure |
| `sitemap.xml`, `robots.txt` | SEO plumbing |
| `docs/GOOGLE-BUSINESS-PROFILE.md` | **Step-by-step GBP + Maps setup** |

## Run locally

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

Or just open `index.html` in a browser.

## ⚡ Pre-launch checklist (replace the placeholders)

1. **Domain** — replace every `https://example.com` with your real domain:
   ```bash
   grep -rl 'https://example.com' . --include='*.html' --include='*.xml' --include='*.txt' \
     | xargs sed -i 's|https://example.com|https://YOUR-DOMAIN.com|g'
   ```
2. **Address** — currently `Gulberg III, Lahore`. Put your real street address in:
   `index.html`, `contact.html` (schema + visible card) — keep them identical
3. **Phone / email** — replace `hello@example.com` and add a real phone to the
   `LocalBusiness` schema (`telephone`) in `index.html` + `contact.html`
4. **GBP link** — after creating the Google Business Profile (see
   `docs/GOOGLE-BUSINESS-PROFILE.md`), add it as `"sameAs"` in the schema and
   link it from `about.html`
5. **Contact form** — the demo form doesn't send; wire it to Formspree or
   Netlify Forms (one line: `action="https://formspree.io/f/xxxx"`)
6. **Amazon links** — currently *search* links with your tag:
   `https://www.amazon.com/s?k=PRODUCT&tag=topreview0a3e-20`
   For higher conversion, swap to **deep product links** once you have ASINs:
   `https://www.amazon.com/dp/ASIN?tag=topreview0a3e-20`

## Adding a new review

1. Copy an existing guide: `cp reviews/best-air-fryers.html reviews/best-NEW.html`
2. Update: title, meta description, canonical URL, JSON-LD
   (`BreadcrumbList`, `Review`, `FAQPage`), content, images
3. Add it to `reviews/index.html`, `index.html` (featured), footer links,
   and `sitemap.xml` (with today's date)
4. Keep the disclosure note and `rel="sponsored nofollow noopener"` on every
   Amazon link

## Deploy (GitHub Pages, free)

```bash
git add . && git commit -m "reviews site" && git push origin arena/06d81f91-sirali
```

Then: repo **Settings → Pages → Source: `arena/06d81f91-sirali` branch / root**.
Your site appears at `https://<user>.github.io/<repo>/` — then run the domain
replace above if you connect a custom domain.

## Compliance (already built in — don't remove)

- ✅ Disclosure banner on every review + `disclosure.html`
- ✅ `rel="sponsored nofollow"` on all affiliate links
- ✅ Amazon Associates notice in every footer
- ✅ Ratings are labelled **our editorial score** (never fake user averages)
- ✅ No stated prices (avoids stale-price violations) — "Check today's price" buttons instead
- ✅ LocalBusiness + Review + FAQ schema for Google rich results
- ✅ No fake GBP address, no keyword stuffing — see `docs/GOOGLE-BUSINESS-PROFILE.md`

## Google Business Profile

The GBP **must be created manually in your Google account** (verification
requires you): follow **`docs/GOOGLE-BUSINESS-PROFILE.md`** step by step.
