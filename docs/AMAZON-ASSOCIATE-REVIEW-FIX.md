# Amazon Associates review — fix plan for your 6 listed sites

**Notice received:** *"We're reviewing your account soon. In order for us to approve your application, your associate sites must be publicly available and must contain an affiliate link."*

**Date of this audit:** 2026-12-28 · **Associates tag on file:** `topreview0a3e-20`

---

## 1. Verdict in one paragraph

The notice is not really about one broken link. Amazon is telling you that the properties listed in Associates Central do not, as a set, meet the review bar. Your six listed properties are **all social profiles and none of them is a website**, and on the evidence available **at least four of them break Amazon's trademark rule because the word "Amazon" (or a variant: *amazo*, *amz*) is inside the handle or page name** — that is an automatic "unsuitable site" fail under the Associates Program Participation Requirements §1(g). On top of that, a social profile only counts if it (a) is 100% public, (b) has the tagged Amazon link visible in the bio/description/link section, (c) shows the disclosure, (d) has ~10+ recent posts and roughly 500+ organic followers. Pinterest is not even an accepted network. Meanwhile your strongest asset — **the ZonCompare website** — is not in the site list at all. Fix the handle problem and the missing links first, and add the website.

> Amazon states it **cannot reassess an application after a rejection** for a non-suitability reason, so everything below must be fixed *before* the human review lands, not after.

---

## 2. What I checked

| Check | Result |
|---|---|
| Live site `https://zoncompare.siraliraza008.workers.dev/` | ✅ Loads publicly, no login wall, 408 finds, product pages, disclosure page, footer disclosure + trademark statement |
| Affiliate tag present on site pages | ✅ `topreview0a3e-20` in nav/footer Amazon links + `rel="sponsored nofollow noopener"` |
| Exact required disclosure sentence on site | ✅ "As an Amazon Associate I earn from qualifying purchases" on every page (was missing on 404 — fixed) |
| YouTube `@productsforyou-g1l` | ⚠️ Reachable, channel name is **"Amazon Finds"**, only ~2 visible uploads, titles are raw Amazon product names |
| Instagram / TikTok / Facebook / Pinterest | ⚠️ Blocked to automated checks (normal for these platforms), so they must be verified by you manually against the checklist in §4 |
| Website listed in Associates Central | ❌ Not in the list you pasted — only 6 social URLs |
| `/links/` link-in-bio hub | ✅ **Live as of 2026-12-28** — served by the owner's own build (not this repo's copy). Shows the exact disclosure, 8 considered picks, no prices/ratings. Two gaps: no direct tagged Amazon link on the hub itself, and no trademark line |

---

## 3. Platform-by-platform risk table

| # | Site | Blocking problems | Risk |
|---|---|---|---|
| 1 | `instagram.com/amazo_nfinds9` | Handle contains **"amazo"** = explicit misspelling/variant of an Amazon mark (Trademark Guidelines 7(b) bans it in *any* username). Also needs: public account, tagged link in bio, disclosure in bio/posts, ~10 posts, ~500 followers. | 🔴 Critical |
| 2 | `tiktok.com/@amzfinds9` | **"amz"** is treated as an Amazon variant → same rule. Plus TikTok only shows a clickable bio link at 1,000+ followers; below that there is **no way to have the affiliate link on the profile**, so the site can never satisfy the notice. | 🔴 Critical |
| 3 | `facebook.com/amz.product08` | **"amz"** variant in the page name. Also confirm it is a **Page / open group**, not a personal profile (personal profiles are rejected outright). Needs the tagged link in the Page's Website/About field + disclosure. | 🔴 Critical |
| 4 | `pinterest.com/topreviews0759` | Handle is clean, but Pinterest is **not in the six-network list Amazon uses in application review** (Facebook, Instagram, Twitter/X, YouTube, TikTok, Twitch — see Associates Central help node G8TW5AE9XL2VX9VM). The binding Program Policies contain no network list, so this is a review-practice gap rather than a published ban — but it still earns you nothing. Remove it from the list and keep tagged Amazon links off pins. | 🟠 Remove |
| 5 | `facebook.com/joymomokapro` | Name is clean, but if the page content is parenting/home content with **no Amazon links and no product commentary**, it fails "must contain an affiliate link" and "robust original content". Either convert it into a proper finds page or remove it. | 🟠 Weak |
| 6 | `youtube.com/@productsforyou-g1l` | Channel **display name is literally "Amazon Finds"** — a direct trademark use in a channel name, prohibited. Only ~2 videos (Amazon asks ~10+), titles copy Amazon listing titles, and descriptions need the tagged link + disclosure (plus spoken disclosure in the video). | 🔴 Critical |
| 7 | `zoncompare.siraliraza008.workers.dev` | **Not listed.** This is your only property with no follower threshold. Must be added — it is what will actually get you approved. | 🟢 Add now |

**Summary:** 4 of 6 listed sites carry a trademark violation, 1 is on a non-accepted network, and the one asset that would pass review is missing from the list. That combination is what triggers a review-and-reject cycle.

### Also found in this repo (not on your list, but it can sink the review)

The PAID Gumroad deliverables in `gumroad-products/` contain live Amazon affiliate links — e.g.
`gumroad-products/source/ai-workflow-setup-checklist/checklist.html` →
`https://www.amazon.com/dp/B09HM94VDS?tag=topreview0a3e-20&ascsubtag=gr_ai-workflow-setup`.

Amazon's Promotional Limitations forbid Special Links "in any printed material, ebook, mailing, or attachment to email" — a downloaded HTML/PDF checklist sold on Gumroad is exactly that. Fix: inside the Gumroad files, replace every `amazon.com/dp/<ASIN>?tag=…` link with the matching ZonCompare product page (e.g. `…/products/b09hm94vds`), where the affiliate link legally lives. That keeps the buyer journey intact and removes the violation.

---

## 4. The fix, in priority order

### Step 1 — Rename every handle/page that contains "amazon", "amazo", "amz" (do this first)

Amazon's Trademark Guidelines: *"You may not use any trademark of Amazon… or a variant or misspelling… in any username, group name, or other identifier on any social networking site."* Their own examples include `@BuyKindlesFromMe` and `Amazon Japan` — your `amazo_nfinds9`, `amzfinds9`, `amz.product08` and the "Amazon Finds" channel name sit in exactly that category.

Pick names that describe the *content*, never the retailer:

| Old | Rename to (examples) | New URL pattern |
|---|---|---|
| `amazo_nfinds9` | `everydayedit.finds` / `the.everyday.edit` | `instagram.com/everydayedit.finds` |
| `amzfinds9` | `everydayeditfinds` | `tiktok.com/@everydayeditfinds` |
| `amz.product08` | `Everyday Edit Finds` (Page name) | `facebook.com/everydayeditfinds` |
| `joymomokapro` | keep, but rename display to `Joy Momo — Home & Family Finds` | unchanged |
| YouTube "Amazon Finds" | `Everyday Edit Finds` | `youtube.com/@everydayeditfinds` |
| `topreviews0759` | — | (removing from Associates regardless) |

After renaming: **update the exact URLs in Associates Central the same day** (Associates Central → Account Settings → Manage Your Sites). Old URLs will 404 and an unresolvable URL is itself a rejection reason.

> Alternative if a rename is impossible (e.g. TikTok below 1,000 followers): **delete that site from your Associates site list** for this review cycle. Fewer, stronger sites beats six broken ones.

### Step 2 — Put the tagged affiliate link + disclosure on every site that stays listed

The link must be **on the property itself**, tagged with `topreview0a3e-20`, and labelled as a paid link. Copy-paste kit:

**Bio text (Instagram, TikTok, Facebook Page, YouTube About):**
```
Everyday finds for home, work & life → full notes on the site below.
As an Amazon Associate I earn from qualifying purchases. (paid links)
```
**Link field / bio link — use your own domain, not a Linktree:**
```
https://zoncompare.siraliraza008.workers.dev/
```
Why not a Linktree/Bitly page: it is an unlisted property, and shorteners that hide the Amazon destination are a separate violation. Use either a direct tagged product link (Instagram/TikTok, one slot) or your own site root (Facebook Page / YouTube Links row), where the tagged links already live under the disclosure.

**YouTube — for every video description (top, before "…more"):**
```
FULL WRITTEN NOTES + all links: https://zoncompare.siraliraza008.workers.dev/
Product on Amazon (paid link): https://www.amazon.com/dp/ASIN?tag=topreview0a3e-20
As an Amazon Associate I earn from qualifying purchases.

What I checked before picking this: ...
Who it suits / who should skip it: ...
```
Also say the disclosure **in the video audio** in the first 30 seconds (Amazon and the FTC both require it in the medium of the recommendation) and pin a comment with the same two lines.

**Facebook Page:** Settings → Page setup → Website → `https://zoncompare.siraliraza008.workers.dev/` + the disclosure sentence as the first line of the Page's "Our Story"/About, and above the link in every post.

**Instagram:** bio link → a direct tagged product link (`https://www.amazon.com/dp/<ASIN>?tag=topreview0a3e-20`); first line of every caption that references a product: `#paidlink — As an Amazon Associate I earn from qualifying purchases.`

**Pinterest:** remove from Associates Central. Re-point any pin that currently goes straight to `amazon.com/...?tag=` to the matching ZonCompare product page instead.

### Step 3 — Add the website to Associates Central

**Do this with the root URL only** — `/links/` is not deployed, so do not list it:

```
https://zoncompare.siraliraza008.workers.dev/
```

A website has **no follower requirement** — it is judged on being public, recent (content within ~60 days) and original. Yours is public, is refreshed daily by the Daily 30 workflow, and each product page has rewritten commentary.

### Step 4 — Meet the social-media thresholds (or drop the site)

For each social you keep: ≥ ~10 posts, ~500+ organic followers, posts **and** follower count visible to non-followers, activity within the last 60 days. If a profile cannot meet this by the review date, hide/remove it from the site list rather than risk a blanket rejection.

### Step 5 — Bump content quality while the review is open

- Each featured product page: keep the rewritten summary but add 2–3 sentences of **your own opinion** ("who it suits, who should skip it, what surprised me"). Pure listing rewrites are judged as thin/unoriginal under the April 2026 wording (*"commentary, analysis or transformation"*).
- Trim the 100-character Amazon titles used as headings — copy-pasted listing titles read as scraped content.
- Amazon product **images**: keep using SiteStripe/PA-API-generated image URLs (they point at `m.media-amazon.com` and are licensed). Do not save images to the repo, and do not screenshot Amazon pages in posts or videos.
- Never type a price on the site or in a post. Prices and availability may only be shown when Amazon serves them (SiteStripe) or via the API, with a "subject to change" note.

---

## 5. Suggested 10-day sequence

| Day | Action |
|---|---|
| 1 | Do **not** run `npx wrangler deploy` from this repo — the live build is newer (it has `/posts/` and `/products/<asin>`), so deploying this copy would overwrite it. Instead set each bio/website field to the live root URL and a tagged product link. |
| 1 | Rename IG, TikTok, FB, YouTube handles/names as in Step 1. Update bios with the tagged link + disclosure. |
| 2 | Add the site root `/` to Associates Central → Manage Your Sites. Keep Pinterest off the list. |
| 2–3 | YouTube: add tagged link + disclosure + commentary to **every** existing video description; pin comments; record the spoken disclosure. |
| 3–5 | Publish to 10+ posts per kept profile, each with the disclosure line and a link to a ZonCompare page (not a raw Amazon link in the caption body where the platform hides links). |
| 5 | Add 2–3 sentences of original opinion to each of the 20 flagship product pages (not the auto-generated 408). |
| 6 | Re-verify with a logged-out browser / incognito on a phone: every listed site opens with no login, follower count visible, link visible, disclosure visible. |
| 7 | Only after all of the above, reply to Amazon (template below). |

**Reply template (Associates Central → Contact Us, or reply to the notice):**
```
Hello,

Thank you for the notice. I have reviewed every site listed on my account and
corrected them before your review:

1. Renamed the social profiles so that no Amazon mark or variant appears in any
   username, page name or channel name. Updated the exact URLs in Manage Your Sites.
2. Removed the Pinterest profile, which is not an accepted network.
3. Every remaining site is public, viewable without login, and shows my tagged
   Amazon link (tag: topreview0a3e-20) plus the statement "As an Amazon Associate
   I earn from qualifying purchases" next to the link.
4. Added my website, https://zoncompare.siraliraza008.workers.dev/, and its link
   hub https://zoncompare.siraliraza008.workers.dev/ as associate sites.
   Both are public, updated within the last week, and contain original buying
   commentary alongside the affiliate links.

Could you confirm which specific site in my list still does not meet the
requirement, so I can correct it directly?

Thank you,
<name> — Associates ID <your ID>
```

---

## 6. Hard "do not" list during the review window

- ❌ Don't set `<meta name="robots" content="noindex">` on the site, put it behind Cloudflare Access, or enable "under attack" challenge pages — the reviewer must get a plain 200.
- ❌ No link shorteners or redirects that hide `amazon.com` (including your own `/go/` redirects).
- ❌ No buying through your own links, no friends/family purchases, no "buy through my link and I'll…" incentives.
- ❌ No boosted/paid ads pointing straight at Amazon links (those sales don't qualify).
- ❌ Don't add new sites to the list now unless they are fully built; the review covers **everything** listed.
- ❌ Don't publish prices or star ratings on the site.

---

## 7. Post-review: fixing the site itself (not required for approval, but it lowers future risk)

1. **Deployment drift:** the live site serves per-product pages (`/products/<asin>`) that are **not in this repository** — the repo only has `products/index.html` and `products/daily.html`. Whatever you deploy from your machine is ahead of `main`. Commit that generator so the reviewed pages and the repo stay in sync, otherwise a fix made here may never reach the URL the reviewer opens.
2. **Custom domain:** `*.workers.dev` is a shared platform subdomain. Buy a neutral domain (e.g. `everydayeditfinds.com` — no "amazon"/"amz" in it), serve the site there, and list the custom domain in Associates Central. It removes any "do you own this website" doubt.
3. **Trim thin pages:** 408 auto-generated pages with listing-derived text is the main originality risk. Keep the ~40 with real commentary indexed; add `noindex` to the rest (or expand them).
4. **Images:** switch to SiteStripe/PA-API image URLs only, and store nothing on your server.
5. **Keep content fresh:** the Daily 30 workflow already satisfies "content within 60 days" — keep it green.
6. **Disclosure wording:** site pages say "As an Amazon Associate **we** earn…". Amazon's Operating Agreement §5 asks for the statement "As an Amazon Associate **I** earn from qualifying purchases." The new `/links/` page uses the exact singular wording (the page reviewers are most likely to open from a social bio). Switching the rest of the footers to "I" is a one-line change per page and removes any argument.

---

## 8. What was changed in this repository

| File | Change |
|---|---|
| `links/index.html` | **Optional, NOT deployed and no longer referenced.** A link-in-bio hub was built here (disclosure on top, tagged finds, "(paid link)" labels), but the live build is not produced from this repo, so `/links/` 404s. Sitemap entry and all footer links to it have been removed so nothing ships a dead link. If you ever deploy this repo, either deploy the page or leave it unreferenced. |
| `sitemap.xml` | `/links/` entry added, then **reverted** (page is not deployed — advertising a 404 in the sitemap is worse than nothing) |
| `404.html` | Was the only page with **no** disclosure and **no** trademark statement — both added, plus a tagged Amazon link |
| 18 site pages | Footer link to `/links/` added, then **reverted** so a future deploy cannot ship a dead link |
| 58 files (108 spots) | **Fix 1:** every disclosure now reads exactly "As an Amazon Associate **I** earn from qualifying purchases." — site pages, JS renderers, e-mail templates and Gumroad deliverables |
| 16 Gumroad deliverables (96 links) | **Fix 2:** all `amazon.com/dp/…?tag=` Special Links removed from the downloadable checklists; buyers now reach the ZonCompare product page, where the affiliate link legally lives |
| `automation/src/build-gumroad-kits.js` + `automation/test/automation.test.js` | **Fix 2:** generator no longer writes affiliate links into deliverables and now hard-fails via `assertNoDirectAmazonAffiliateLinks`; new regression test scans `gumroad-products/` **and the built .zip bundles** and fails the build if one ever comes back (`17/17` tests pass) |
| 5 Gumroad `.zip` bundles | **Fix 2:** rebuilt from the cleaned sources — the files buyers actually download no longer contain any `tag=` link |

**Deployment check 2026-12-28 (later):** `/links/` now returns 200 — deployed from the owner's own build, which still differs from this repo (live 404s `/products/index.html` and serves `/posts/*`, neither of which matches this repo). Do not deploy this repo over the live site.

Deploy with `npx wrangler deploy` (or push to `main` for the Pages workflow), then open
`https://zoncompare.siraliraza008.workers.dev/` while logged out and confirm it renders and the Amazon buttons carry `?tag=topreview0a3e-20`.

