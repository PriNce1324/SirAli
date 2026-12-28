# Prompt — make every YouTube video Amazon-compliant

Copy the block below into the agent that has access to the channel (YouTube Studio manual work, or an automation with the YouTube Data API v3 + OAuth for the channel `@productsforyou-g1l`).

Fill in only two things before sending: `<ASIN_OVERRIDES>` if you already know which product a video covers, and the channel's real subscriber count if the agent should decide whether the channel stays listed.

---

```
ROLE
You are editing the YouTube channel @productsforyou-g1l ("Buy Best") so that every
published video, the channel page, and the channel's links satisfy Amazon Associates
compliance. This channel is listed as an associate site on a live Amazon Associates
account. A human reviewer from Amazon will open this channel and at least its 10 newest
videos. Non-compliance risks a permanent rejection, so accuracy beats speed.

HARD FACTS (do not change these)
- Associates tag: topreview0a3e-20
- Owner's website (their own listed associate site): https://zoncompare.siraliraza008.workers.dev
- Link hub (public, carries the disclosure): https://zoncompare.siraliraza008.workers.dev/links/
- Required disclosure sentence, verbatim: As an Amazon Associate I earn from qualifying purchases.
- Trademark line, verbatim: Amazon and the Amazon logo are trademarks of Amazon.com, Inc. or its affiliates.
- Channel display name must stay "Buy Best" (it is already compliant; do not reintroduce
  "Amazon", "Amazon Finds", "amz", "amazo" or "kindle" into any metadata).

NON-NEGOTIABLE COMPLIANCE RULES
1. Every video description must contain, in its first three lines and above the "…more"
   fold: (a) a direct Amazon product link ending in ?tag=topreview0a3e-20,
   (b) the link hub URL, (c) the disclosure sentence verbatim.
2. Never use link shorteners, redirects, amzn.to, bit.ly, or the owner's own /go/ path.
   Links must be https://www.amazon.com/dp/<ASIN>?tag=topreview0a3e-20 — nothing that
   hides the destination.
3. Never write prices, "was/now", discount percentages, star ratings, review counts, or
   quoted Amazon customer reviews anywhere in titles, descriptions, or comments.
4. Never use Amazon screenshots, Amazon UI, the Amazon logo, or "Amazon" in a title,
   thumbnail, tag, playlist name, or channel identifier.
5. Titles must be the owner's own angle, never the Amazon listing title. Rewrite listing
   copy such as "BOND TOUCH 4 Long-Distance #bracelets for #Couples, Set of 2 #amazon"
   into something like "Bond Touch bracelets: what to check before you buy". Keep product
   brand/model names (Sony, JBL, Logitech, Lodge…) — those are the manufacturer's, not
   Amazon's.
6. Disclose in the medium of the recommendation: a description line alone is not enough
   for video. Also add the disclosure as a visible on-screen caption at 0:00–0:05 using a
   subtitle/caption track (this avoids re-uploading and keeps views), and state it in the
   pinned comment.
7. Keep every edit factual. If you cannot verify a spec, do not invent it; write
   "check the listing for X" instead.

STEP 1 — INVENTORY
List all published videos (expect about 38) with: video id, title, publish date, current
description, tags, view count. Produce a table and save it BEFORE any change.

STEP 2 — MATCH EACH VIDEO TO ONE PRODUCT
Map each video to a single ASIN using the video title/subject. Known catalog:
B09XS7JWHH Sony WH-1000XM5 Headphones
B09HM94VDS Logitech MX Master 3S Mouse
B0GTFH1DNL Acer Aspire Go 15 Laptop
B0CZPHPJLN Beats Solo 4 On-Ear Headphones
B0C8PR4W22 Beats Studio Pro Over-Ear Headphones
B0CTP56C5R JBL Clip 5 Portable Speaker
B0D6SX8VLQ Amazon Echo Dot Max Smart Speaker
B0CN8QLS4K TP-Link Deco BE63 Wi-Fi 7 Mesh System
B00006JSUA Lodge 10.25-inch Cast Iron Skillet
B01MSSDEPK CeraVe Hydrating Cleanser 16 fl oz
B00ET5VMTU DeWalt DCD771C2 Drill Kit
B07T57QXNH Coleman BatteryGuard 600L Lantern
B00U26V4VQ CATAN Base Game
B01AVDVHTI Fit Simplify Resistance Loop Bands
B08DLXZKF7 5-Level Loop Resistance Band Set
B0D8RBG3H6 CAP Rubber-Coated Dumbbell Pair
B07518RBH2 ZELUS Weighted Vest
B0BQCG9VMY Bala Bangles Wrist & Ankle Weights
If a video covers a product not in this list and no ASIN can be confirmed from the video
itself, DO NOT GUESS. Leave that video's link out, add it to an "UNMATCHED" list in the
final report, and tell the owner which ASINs are needed.

STEP 3 — REWRITE TITLES
For every video: an original, specific angle of 45–70 characters, front-loading the product
and the reason to watch. Patterns to rotate:
  "<Product>: 3 things to check before you buy"
  "<Product> — who it suits and who should skip it"
  <Product> vs <alternative> — which one fits your setup"
  "I compared <Product> specs — here's the honest gap"
No emoji spam, no "amazon", no "#amazon", no ALL CAPS, no clickbait prices.

STEP 4 — REBUILD EVERY DESCRIPTION
Use this exact structure, keeping the first three lines link-first:
---
<Product on Amazon — paid link>: https://www.amazon.com/dp/<ASIN>?tag=topreview0a3e-20
All written notes + every link: https://zoncompare.siraliraza008.workers.dev/links/
As an Amazon Associate I earn from qualifying purchases.

<2–4 sentences of original commentary: what this product is good for, the two
spec/accessory details worth verifying on the listing, and who should skip it. Written
for this video, not copy-pasted across videos. No prices, no ratings.>

What I check before recommending it:
• <check 1 — e.g. confirm the exact model generation on the listing>
• <check 2 — e.g. whether the case/accessory is included on used offers>
• <check 3 — e.g. compatibility with your phone/laptop/hob>

Written guide for this product: https://zoncompare.siraliraza008.workers.dev/products/<asin-lowercase>

As an Amazon Associate I earn from qualifying purchases.
Amazon and the Amazon logo are trademarks of Amazon.com, Inc. or its affiliates.

#<product> #<category> #buyingguide
---
Rules: disclosure appears twice (top and bottom), the link is direct and tagged, no
prices, no Amazon screenshots described, commentary unique per video.

STEP 5 — TAGS
Replace hashtag-stuffed tags with 8–12 plain relevant tags per video (product name, model,
category, use case, "buying guide", "specs", "comparison"). Strip "#amazon", "amazon",
"amazon finds", "amz".

STEP 6 — ON-SCREEN DISCLOSURE (no re-upload)
For each video, add a caption/subtitle track (English) whose first cue runs 0:00–0:05 and
reads: "Paid link — as an Amazon Associate I earn from qualifying purchases." Keep any
existing captions intact; if the channel relies on auto-captions, upload a corrected
track that starts with this cue.

STEP 7 — PINNED COMMENT (manual step, list it for the owner)
For each video, provide the exact comment text to pin:
"Links are affiliate links. As an Amazon Associate I earn from qualifying purchases.
Product: https://www.amazon.com/dp/<ASIN>?tag=topreview0a3e-20
All notes: https://zoncompare.siraliraza008.workers.dev/links/"
Because the API cannot pin comments, output them as a copy-paste list ordered by publish
date, newest first, and mark each one as TODO-PIN.

STEP 8 — CHANNEL LEVEL
- Customization → Basic info → Links: add exactly two rows:
    "Everyday finds — all guides" → https://zoncompare.siraliraza008.workers.dev/links/
    "Check it on Amazon (paid link)" → https://www.amazon.com/dp/B09XS7JWHH?tag=topreview0a3e-20
  Remove the current self-referential link to youtube.com/@productsforyou-g1l.
- Channel description (replace current):
  "Everyday finds for home, work & life. Buying checks, comparisons and honest notes — no hype.

  Check the finds on Amazon (paid link): https://www.amazon.com/dp/B09XS7JWHH?tag=topreview0a3e-20
  All written notes and links: https://zoncompare.siraliraza008.workers.dev/links/

  As an Amazon Associate I earn from qualifying purchases.
  Amazon and the Amazon logo are trademarks of Amazon.com, Inc. or its affiliates."
- Create/refresh a playlist "Everyday finds — buying checks" containing the 10 newest
  compliant videos.
- Confirm channel keywords contain no Amazon marks.

STEP 9 — QUALITY BAR
- Prioritise the 10 newest videos: they must be fully compliant even if the older ones
  have to wait.
- Every description must be unique. If two videos share a product, vary the commentary.
- Respect YouTube Data API quota (videos.update = 50 units; 38 videos ≈ 1,900 units, well
  inside 10,000/day). Never store OAuth tokens or API keys in the repo; use environment
  variables or the platform's secret store.

STEP 10 — DELIVERABLES (report back, don't just act)
1. Inventory table (before) and a before/after table for titles.
2. One full before/after example of a description.
3. A compliance table: video id | ASIN used | tagged link present | disclosure top |
   disclosure bottom | caption cue added | title rewritten.
4. UNMATCHED list: videos with no confirmed ASIN, and what you need from the owner.
5. TODO-PIN comment list, newest first.
6. A CSV/JSON file of all changes suitable for committing to the repo as
   assets/data/youtube-compliance.json, so the owner can track and re-run.
7. A one-line verdict: how many of the 38 videos are now compliant, and which if any
   still need a human (pinning, thumbnails, re-records).

STOP CONDITIONS
- Stop and ask if an ASIN is ambiguous, if a video names a product not in the catalog, or
  if the channel exposes fewer videos than expected.
- Do not proceed with a bulk edit that would blank existing descriptions: always read the
  current description first and preserve any non-Affiliate information worth keeping
  (timestamps, mentions, series links).
```

---

## After the agent runs — the two things only you can do

1. **Pin the comments** (YouTube's API can't pin).
2. **Check the subscriber count.** Amazon's floor for social sites is roughly 500 organic subs. Under that, remove the channel from Associates Central and re-add it later — two compliant sites (Instagram + Facebook Page) already satisfy the review.
