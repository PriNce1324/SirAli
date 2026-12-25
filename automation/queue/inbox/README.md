# Daily 30 inbox — drop product lists here

The daily publisher (`npm --prefix automation run daily-publish`) picks up every
`*.json` or `*.csv` file in this folder, de-duplicates by ASIN, and publishes up to
30 new products per day to ZonCompare + Gumroad.

## Accepted CSV columns

```
asin,name,category,imageUrl,buyingNote,whyPair
```

Only `asin` and `name` are required. `category` values map onto our 8 site categories
(Audio & electronics, Work & tech, Home & kitchen, Beauty & personal care, Tools & DIY,
Outdoor & living, Games & play, Fitness & wellness). See
`../templates/products-template.csv`.

## Accepted JSON shapes

```json
[
  { "asin": "B0XXXXXXXX", "name": "Product name", "category": "Home & kitchen" }
]
```

…or `{ "products": [ ... ] }` / `{ "items": [ ... ] }`.

## Rules

- ASINs must be 10 characters (`^[A-Z0-9]{10}$`); invalid rows are skipped, never invented.
- Prices are **not** stored: every product links to Amazon so buyers see the live price.
- After a successful run, files containing products are moved to `../processed/` when
  `--archive-inbox` is passed (the GitHub Action does this automatically).

## Where to get rows

- Amazon Associates → **Product Advertising API 5.0** results (`SearchItems`) — set
  `AMAZON_PAAPI_ACCESS_KEY` / `AMAZON_PAAPI_SECRET_KEY` and the pipeline pulls them itself.
- Amazon Associates dashboard → download a link/report export, or your own spreadsheet
  export pasted into the template.
