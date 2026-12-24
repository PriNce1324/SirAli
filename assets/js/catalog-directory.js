// ZonCompare — All Products & Gumroad Shop Directory
// Displays all 20 verified Amazon affiliate products (tag: topreview0a3e-20) paired with
// Gumroad digital guides (siraliraza.gumroad.com) in full compliance with Amazon Associates rules.
(function () {
  'use strict';

  var AFFILIATE_TAG = 'topreview0a3e-20';

  // 2 additional verified products featured in guides/*.html alongside the 18 in catalog.json
  var EXTRA_GUIDE_PRODUCTS = [
    {
      asin: 'B0CBJ46QZX',
      slug: 'lenovo-14-chromebook-touchscreen',
      name: 'Lenovo 14-inch Touchscreen Chromebook',
      category: 'Work & tech',
      categorySlug: 'work-tech',
      imageUrl: 'https://m.media-amazon.com/images/I/71pLH5eO6jL._AC_UL300_SR300,200_.jpg',
      catalogUrl: 'https://zoncompare.siraliraza008.workers.dev/products/b0cbj46qzx',
      amazonUrl: 'https://www.amazon.com/dp/B0CBJ46QZX?tag=topreview0a3e-20',
      buyingNote: 'Confirm RAM, storage, touchscreen specs, and included charger before ordering.',
      whyPair: 'Featured in our Laptop Comparison guide for browser-based workflows and everyday portability.',
      guidePath: 'guides/laptop-comparison.html',
      guideTitle: 'Laptop comparison'
    },
    {
      asin: 'B0CTMKNWF7',
      slug: 'nicepeople-adjustable-weight-bench',
      name: 'NICEPEOPLE Adjustable Weight Bench',
      category: 'Fitness & wellness',
      categorySlug: 'fitness-wellness',
      imageUrl: 'https://m.media-amazon.com/images/I/719zG2ZrQzL._AC_UL300_SR300,200_.jpg',
      catalogUrl: 'https://zoncompare.siraliraza008.workers.dev/products/b0ctmknwf7',
      amazonUrl: 'https://www.amazon.com/dp/B0CTMKNWF7?tag=topreview0a3e-20',
      buyingNote: 'Verify weight capacity, folded dimensions, and assembly hardware on the Amazon listing.',
      whyPair: 'Featured in our Home Fitness Gear guide for structured home strength routines.',
      guidePath: 'guides/fitness-equipment-comparison.html',
      guideTitle: 'Home fitness gear guide'
    }
  ];

  var GUMROAD_PRODUCTS = [
    {
      id: 'mapleadspro',
      productId: 'ahrcxf',
      title: 'MapLeads Pro — Google Maps Lead Extractor',
      priceLabel: '$2',
      url: 'https://siraliraza.gumroad.com/l/mapleadspro',
      category: 'B2B Sales & Prospecting Tool',
      description: 'Extract local business leads from Google Maps in Chrome/Edge/Brave and export CSVs to Excel, Google Sheets, Airtable, or HubSpot.',
      kitPath: '../kits/mapleads-pro-desk.html',
      kitTitle: 'MapLeads Pro Prospecting & Desk Kit'
    },
    {
      id: '100-kids-worksheets',
      productId: 'xwkdsr',
      title: 'Kids Worksheets Pack (100 Printable Pages)',
      priceLabel: '$1+',
      url: 'https://siraliraza.gumroad.com/l/100-kids-worksheets',
      category: 'Parents, PreK & Homeschool',
      description: '100 printable English, Maths, Drawing & Scissor Skills pages for ages 3–6, formatted for easy home or classroom printing.',
      kitPath: '../kits/kids-learning-family.html',
      kitTitle: 'Kids Learning & Family Essentials Kit'
    },
    {
      id: 'youtube-automation',
      productId: 'lcnbda',
      title: 'Faceless YouTube AI Cashflow Playbook (2026)',
      priceLabel: '$5',
      url: 'https://siraliraza.gumroad.com/l/youtube-automation',
      category: 'Creator & Video Automation',
      description: 'Step-by-step workflow for scripting, producing, and publishing faceless YouTube channels with AI tools.',
      kitPath: '../kits/faceless-youtube-creator.html',
      kitTitle: 'Faceless YouTube Creator Gear Kit'
    },
    {
      id: 'earnwithai',
      productId: 'fxkjdu',
      title: 'How to Earn Money with AI — Sell on 20 Websites',
      priceLabel: '$6',
      url: 'https://siraliraza.gumroad.com/l/earnwithai',
      category: 'Digital Products & AI Business',
      description: 'Complete 2026 playbook covering 20 digital product marketplaces, AI production prompts, and a sales finance tracker.',
      kitPath: '../kits/ai-workflow-setup.html',
      kitTitle: 'AI & Remote Workflow Desk Kit'
    }
  ];

  function esc(s) {
    return String(s || '').replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function getCatalogUrl() {
    var scripts = document.querySelectorAll('script[src*="catalog-directory.js"]');
    var lastScript = scripts.length ? scripts[scripts.length - 1] : document.currentScript;
    if (lastScript && lastScript.src) {
      var resolved = lastScript.src.replace(/\/js\/catalog-directory\.js(?:[?#].*)?$/i, '/data/catalog.json');
      if (resolved !== lastScript.src) return resolved;
    }
    return /\/(products|kits|guides)\//i.test(window.location.pathname || '')
      ? '../assets/data/catalog.json'
      : 'assets/data/catalog.json';
  }

  function trackClick(payload) {
    var record = {
      type: 'amazon_click',
      asin: payload.asin,
      productName: payload.productName,
      kitSlug: payload.kitSlug || 'catalog-directory',
      gumroadProduct: payload.gumroadProduct || 'gumroad-shop',
      source: 'products-directory',
      tag: AFFILIATE_TAG,
      timestamp: new Date().toISOString()
    };
    try {
      var list = JSON.parse(localStorage.getItem('zoncompare_gumroad_clicks_v1') || '[]');
      if (!Array.isArray(list)) list = [];
      list.push(record);
      if (list.length > 200) list = list.slice(-200);
      localStorage.setItem('zoncompare_gumroad_clicks_v1', JSON.stringify(list));
    } catch (e) {}
    if (navigator.sendBeacon) {
      try {
        navigator.sendBeacon('/api/events/click', new Blob([JSON.stringify(record)], { type: 'application/json' }));
      } catch (e) {}
    }
  }

  function renderGumroadProducts() {
    var grid = document.getElementById('gumroad-products-grid');
    if (!grid) return;
    grid.innerHTML = '';
    GUMROAD_PRODUCTS.forEach(function (gp) {
      var card = document.createElement('article');
      card.className = 'card';
      card.innerHTML =
        '<div class="card-body">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">' +
            '<p class="eyebrow" style="margin:0;">' + esc(gp.category) + '</p>' +
            '<span class="pill pill-amber">' + esc(gp.priceLabel) + ' on Gumroad</span>' +
          '</div>' +
          '<h3><a href="' + esc(gp.url) + '" target="_blank" rel="noopener">' + esc(gp.title) + '</a></h3>' +
          '<p>' + esc(gp.description) + '</p>' +
          '<div class="card-meta" style="flex-direction:column;align-items:stretch;gap:8px;">' +
            '<div style="display:flex;gap:10px;flex-wrap:wrap;">' +
              '<a class="btn btn-small" href="' + esc(gp.url) + '" target="_blank" rel="noopener" data-gumroad-overlay-checkout="true">Buy here or on Gumroad (' + esc(gp.priceLabel) + ') ↗</a>' +
              '<a class="btn btn-small btn-outline" href="' + esc(gp.kitPath) + '">' + esc(gp.kitTitle) + ' →</a>' +
            '</div>' +
          '</div>' +
        '</div>';
      grid.appendChild(card);
    });
  }

  function initDirectory() {
    var grid = document.getElementById('all-products-grid');
    var filterWrap = document.getElementById('category-filters');
    var searchInput = document.getElementById('product-search-input');
    var countEl = document.getElementById('product-count-label');
    if (!grid) return;

    renderGumroadProducts();

    fetch(getCatalogUrl(), { cache: 'no-cache' })
      .then(function (res) { return res.ok ? res.json() : null; })
      .catch(function () { return null; })
      .then(function (catalog) {
        var baseProducts = (catalog && Array.isArray(catalog.products)) ? catalog.products.slice() : [];
        var kits = (catalog && Array.isArray(catalog.kits)) ? catalog.kits : [];
        var knownAsins = new Set(baseProducts.map(function (p) { return p.asin.toUpperCase(); }));
        EXTRA_GUIDE_PRODUCTS.forEach(function (ep) {
          if (!knownAsins.has(ep.asin.toUpperCase())) baseProducts.push(ep);
        });

        // Map each ASIN -> matched Gumroad kit / product
        var asinToKit = {};
        kits.forEach(function (k) {
          (k.productAsins || []).forEach(function (asin) {
            var key = asin.toUpperCase();
            if (!asinToKit[key]) {
              asinToKit[key] = {
                kitSlug: k.slug,
                kitTitle: k.title,
                kitPath: '../' + k.pagePath,
                gumroadUrl: k.gumroadUrl || '',
                gumroadPermalink: k.gumroadPermalink || ''
              };
            }
          });
        });

        var activeCategory = 'all';
        var query = '';
        var livePrices = {}; // Populated ONLY if real Amazon PA-API 5.0 returns verified live prices

        function renderProducts() {
          var q = query.trim().toLowerCase();
          var filtered = baseProducts.filter(function (p) {
            var catOk = activeCategory === 'all' || p.categorySlug === activeCategory;
            var qOk = !q || (p.name + ' ' + p.asin + ' ' + p.category + ' ' + (p.whyPair || '')).toLowerCase().indexOf(q) !== -1;
            return catOk && qOk;
          });

          if (countEl) {
            countEl.textContent = 'Showing ' + filtered.length + ' of ' + baseProducts.length + ' ready Amazon affiliate products (tag: ' + AFFILIATE_TAG + ')';
          }

          grid.innerHTML = '';
          if (!filtered.length) {
            grid.innerHTML = '<p class="muted">No products match your filter. Try clearing the search box.</p>';
            return;
          }

          filtered.forEach(function (p) {
            var matched = asinToKit[p.asin.toUpperCase()];
            var livePrice = livePrices[p.asin.toUpperCase()] || null;

            var article = document.createElement('article');
            article.className = 'card';
            article.id = p.asin.toUpperCase();
            article.setAttribute('data-asin', p.asin.toUpperCase());

            var priceHtml = livePrice
              ? '<span class="pill pill-green">Live Amazon price: ' + esc(livePrice) + '</span>'
              : '<span class="pill">Exact live price: check on Amazon ↗</span>';

            var gumroadHtml = matched && matched.gumroadUrl
              ? '<div class="mini-note" style="margin:0;"><strong>Gumroad guide pair:</strong> <a href="' + esc(matched.gumroadUrl) + '" target="_blank" rel="noopener">View on Gumroad ↗</a> · <a href="' + esc(matched.kitPath) + '">' + esc(matched.kitTitle) + '</a></div>'
              : (p.guidePath
                ? '<div class="mini-note" style="margin:0;"><strong>Buying guide:</strong> <a href="../' + esc(p.guidePath) + '">' + esc(p.guideTitle) + ' →</a></div>'
                : '<div class="mini-note" style="margin:0;"><strong>Gumroad guide pair:</strong> <a href="https://siraliraza.gumroad.com/" target="_blank" rel="noopener">Browse Gumroad shop ↗</a></div>');

            article.innerHTML =
              '<img class="card-img" src="' + esc(p.imageUrl) + '" alt="' + esc(p.name) + '" width="560" height="350" loading="lazy" />' +
              '<div class="card-body">' +
                '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">' +
                  '<p class="eyebrow" style="margin:0;">' + esc(p.category) + '</p>' +
                  '<span class="mini-note" style="margin:0;font-family:monospace;">ASIN: ' + esc(p.asin) + '</span>' +
                '</div>' +
                '<h3>' + esc(p.name) + '</h3>' +
                '<p>' + esc(p.whyPair) + ' ' + esc(p.buyingNote) + '</p>' +
                '<div>' + priceHtml + '</div>' +
                gumroadHtml +
                '<div class="card-meta">' +
                  '<a href="' + esc(p.catalogUrl) + '" target="_blank" rel="noopener" style="font-weight:700;">ZonCompare details ↗</a>' +
                  '<a class="dir-amz-link" href="' + esc(p.amazonUrl) + '" rel="sponsored nofollow noopener" target="_blank" style="font-weight:700;">Check exact price on Amazon ↗</a>' +
                '</div>' +
              '</div>';

            var amzBtn = article.querySelector('.dir-amz-link');
            if (amzBtn) {
              amzBtn.addEventListener('click', function () {
                trackClick({
                  asin: p.asin,
                  productName: p.name,
                  kitSlug: matched ? matched.kitSlug : 'catalog-directory',
                  gumroadProduct: matched ? matched.gumroadPermalink : ''
                });
              });
            }
            grid.appendChild(article);
          });

          // Highlight targeted #ASIN if arriving from a Gumroad digital catalog
          if (window.location.hash) {
            var targetId = window.location.hash.slice(1).toUpperCase();
            var targetEl = document.getElementById(targetId);
            if (targetEl) {
              targetEl.style.outline = '3px solid #f5a623';
              targetEl.style.boxShadow = '0 0 0 6px rgba(245, 166, 35, 0.22)';
              setTimeout(function () {
                targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
              }, 120);
            }
          }
        }

        // Build category filter pills
        if (filterWrap) {
          var cats = [{ slug: 'all', label: 'All (' + baseProducts.length + ')' }];
          var seen = {};
          baseProducts.forEach(function (p) {
            if (!seen[p.categorySlug]) {
              seen[p.categorySlug] = true;
              cats.push({ slug: p.categorySlug, label: p.category });
            }
          });
          filterWrap.innerHTML = '';
          cats.forEach(function (c) {
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'kit-tab' + (c.slug === 'all' ? ' active' : '');
            btn.textContent = c.label;
            btn.addEventListener('click', function () {
              activeCategory = c.slug;
              filterWrap.querySelectorAll('.kit-tab').forEach(function (b) { b.classList.remove('active'); });
              btn.classList.add('active');
              renderProducts();
            });
            filterWrap.appendChild(btn);
          });
        }

        if (searchInput) {
          searchInput.addEventListener('input', function () {
            query = searchInput.value || '';
            renderProducts();
          });
        }

        // Optional PA-API 5.0 live price check (only renders prices returned from real Amazon PA-API)
        if (window.fetch) {
          var asinList = baseProducts.map(function (p) { return p.asin; }).join(',');
          fetch('/api/amazon/live-prices?asins=' + encodeURIComponent(asinList), { cache: 'no-store' })
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (data) {
              if (data && data.ok && data.configured && data.prices) {
                livePrices = data.prices;
                renderProducts();
              }
            })
            .catch(function () {});
        }

        renderProducts();
      });
  }

  document.addEventListener('DOMContentLoaded', initDirectory);
})();
