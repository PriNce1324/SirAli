# Google Business Profile + Google Maps Setup Playbook

Step-by-step guide to creating the **Google Business Profile (GBP)** that puts
**ZonCompare** on the map and drives visitors to the site.

> ⚠️ **Important:** a GBP must represent a *real* business at a *real* location
> where you can receive verification. Fake listings, keyword-stuffed names and
> fake reviews get **permanently suspended** by Google. Follow this exactly.

---

## Step 0 — Before you start

- [ ] A Google account (ideally a dedicated business one, e.g. `zoncompare.lahore@gmail.com`)
- [ ] The website **live** — currently `https://zoncompare.siraliraza008.workers.dev/`
- [ ] A real address in Lahore where you can receive a postcard **or** a plan to
      register as a *service-area business* (home office, address hidden)
- [ ] The exact business name you'll use everywhere: **ZonCompare**
      (must match the website header, schema and footer — consistency = trust)

## Step 1 — Create the profile

1. Go to <https://www.google.com/business/> → **Manage now**
2. Sign in with the business Google account
3. **Business name:** `ZonCompare`
   - ✅ Exact trading name — no keywords stuffed in ("ZonCompare Amazon Product Reviews Lahore" = suspension risk)
   - Google may ask for proof the name matches your site; `ZonCompare` appears
     in the site title, header and footer, so it will match
4. **Business category (primary):** pick the one that honestly describes the business, e.g.:
   - `Marketing agency` / `Advertising agency`
   - `Media consultant`
   - `Website designer` (if web services are part of the offer)
   - Add secondary categories later (e.g. `Blogging service`, `Internet marketing service`)
5. **Location:** choose how customers reach you
   - **Have an office/shop →** add the real address (you'll verify it)
   - **Work from home →** answer *"Yes"* to "Is this your permanent location?",
     then in the next step you can **hide the address** and instead list
     **service areas** (Lahore, Lahore District, Punjab…)

## Step 2 — Verification

Google will offer one of: **postcard by mail**, **phone call/SMS**, **video
verification**, or **email**. Video/postcard is most common for new listings.

- Postcard arrives in ~3–14 days to the address you gave
- Enter the code at <https://www.google.com/business/> → **Verify**
- ❌ Do not use a virtual office / P.O. box you don't control — Google checks

## Step 3 — Complete the profile (100% completion)

| Field | What to enter |
|---|---|
| Address / service area | Your real Lahore address, or Lahore + nearby districts |
| Hours | Mon–Sat 10:00–19:00 PKT (must match website) |
| Phone | One real number — **add the same number to `contact.html` and the schema** |
| Website | `https://zoncompare.siraliraza008.workers.dev/` |
| Description | 200–750 chars based on the site's own copy: "The Everyday Edit — considered finds for home, work and everyday life. Independent buying guides and a curated collection of Amazon finds…" No keyword stuffing, no URLs in the description |
| Services | Product curation, Buying guides, Affiliate publishing, Digital media |
| Photos | 5+ images: the site hero, guide screenshots, team/office, logo (1200×1200) |

## Step 4 — Connect the website ↔ the profile

The site is already prepared for this:

1. **LocalBusiness JSON-LD** — already on `index.html` and `contact.html`,
   with `"name": "ZonCompare"` and the workers.dev URL. After the profile
   exists, add the GBP URL to `"sameAs"` in the schema:
   ```json
   "sameAs": ["https://maps.app.goo.gl/XXXX"]
   ```
2. **Same NAP everywhere** — Name, Address, Phone must be identical on:
   GBP ↔ `contact.html` ↔ `about.html` ↔ schema markup
3. **Map embed** — already on the homepage (`#visit`) and contact page
4. **`about.html`** — already states the location; add the GBP link:
   ```html
   <a href="YOUR_GBP_URL" rel="noopener" target="_blank">See our Google listing</a>
   ```

## Step 5 — Get reviews (the local ranking engine)

Google's local pack ranking leans heavily on **review count, velocity and responses**.

- Share your short review link: GBP → **Ask for reviews** → copy the `g.page/...` URL
- Send it to real clients/people you've actually worked with (never pay, never
  incentivize, never fake — violates Google policy **and** Amazon Associates policy)
- **Reply to every review** within 48 hours, including negative ones
- Never gate reviews (only asking happy customers) — Google detects patterns

## Step 6 — Weekly GBP Posts (free traffic loop)

Publish a **"What's new"** post every week linking to a fresh article:

> **Title:** Headphones comparison: choosing the right type
> **Body:** Over-ear, on-ear, earbuds or speaker — what each does best and what to check before ordering.
> **Link:** the guide URL on the site
> **Button:** "Learn more"

Flow: **Google Search/Maps → your post/listing → buying guide → catalog/Amazon (tag `topreview0a3e-20`)**.

Also add current shelf finds as GBP products/posts, with the link going to the
site's own product page (never link GBP directly to Amazon).

## Step 7 — Measure

- **GBP Insights** → views, searches (discover vs. direct), direction requests, website clicks
- **Google Search Console** → queries bringing organic traffic, indexing status
- **Amazon Associates dashboard** → clicks, conversions, earnings (tag `topreview0a3e-20`)

## 🚫 Suspension checklist (avoid these)

- ❌ Keyword-stuffed business name
- ❌ Fake address, mailbox service, or multiple listings for one business
- ❌ Buying/fake/incentivized reviews
- ❌ Listing a category that doesn't describe the business
- ❌ Removing the website link or pointing the profile at a pure affiliate redirect
- ✅ One profile, accurate data, real reviews, consistent NAP — that's it

---

### Timeline expectation

| Week | Milestone |
|---|---|
| 1 | Profile created + verification submitted |
| 2–3 | Verified, 100% complete, first 3–5 real reviews |
| 4–8 | Weekly posts live; first local-pack impressions in Search Console |
| 3–6 months | Local pack + buying guides compounding → catalog & Amazon clicks |
