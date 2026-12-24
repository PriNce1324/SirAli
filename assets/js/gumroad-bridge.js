// ZonCompare — Gumroad -> Amazon Affiliate Buyer Bridge & Seller Toolkit
// Progressive enhancement: works 100% statically on GitHub Pages / Cloudflare Workers,
// and automatically sends click beacons when hosted alongside the automation server.
(function () {
  'use strict';

  var STORAGE_KEY = 'zoncompare_gumroad_clicks_v1';
  var AFFILIATE_TAG = 'topreview0a3e-20';
  var DEFAULT_SITE_BASE = 'https://zoncompare.siraliraza008.workers.dev';

  function sanitizeText(value, maxLen) {
    if (!value || typeof value !== 'string') return '';
    return value.replace(/[<>&"'`]/g, '').trim().slice(0, maxLen || 80);
  }

  function sanitizeSlug(value) {
    if (!value || typeof value !== 'string') return '';
    return value.toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 64);
  }

  function sanitizeAsin(value) {
    if (!value || typeof value !== 'string') return '';
    var clean = value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    return /^[A-Z0-9]{10}$/.test(clean) ? clean : '';
  }

  function buildAmazonUrl(asin, subTag) {
    var cleanAsin = sanitizeAsin(asin);
    if (!cleanAsin) return 'https://www.amazon.com/s?k=deals&tag=' + encodeURIComponent(AFFILIATE_TAG);
    var url = 'https://www.amazon.com/dp/' + cleanAsin + '?tag=' + encodeURIComponent(AFFILIATE_TAG);
    if (subTag) {
      var safeTag = sanitizeSlug(subTag);
      if (safeTag) url += '&ascsubtag=' + encodeURIComponent(safeTag);
    }
    return url;
  }

  function showToast(msg) {
    var toast = document.querySelector('.toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.className = 'toast';
      toast.setAttribute('role', 'status');
      toast.setAttribute('aria-live', 'polite');
      document.body.appendChild(toast);
    }
    toast.textContent = msg;
    toast.classList.add('show');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(function () {
      toast.classList.remove('show');
    }, 2600);
  }

  function copyText(text, btn) {
    function done() {
      var original = btn ? btn.textContent : '';
      if (btn) {
        btn.textContent = 'Copied ✓';
        setTimeout(function () { btn.textContent = original; }, 1800);
      }
      showToast('Copied to clipboard');
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () {
        fallbackCopy(text);
        done();
      });
    } else {
      fallbackCopy(text);
      done();
    }
  }

  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
  }

  function trackAffiliateClick(payload) {
    var record = {
      type: 'amazon_click',
      asin: sanitizeAsin(payload.asin),
      productName: sanitizeText(payload.productName, 120),
      kitSlug: sanitizeSlug(payload.kitSlug),
      gumroadProduct: sanitizeSlug(payload.gumroadProduct),
      saleId: sanitizeText(payload.saleId, 64),
      source: sanitizeSlug(payload.source) || 'web',
      tag: AFFILIATE_TAG,
      timestamp: new Date().toISOString()
    };

    try {
      var list = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      if (!Array.isArray(list)) list = [];
      list.push(record);
      if (list.length > 200) list = list.slice(-200);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    } catch (e) {}

    // Non-blocking beacon to automation server if available
    if (navigator.sendBeacon) {
      try {
        var blob = new Blob([JSON.stringify(record)], { type: 'application/json' });
        navigator.sendBeacon('/api/events/click', blob);
      } catch (e) {}
    } else if (window.fetch) {
      fetch('/api/events/click', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(record),
        keepalive: true
      }).catch(function () {});
    }
  }

  function getCatalogCandidateUrls() {
    var candidates = [];
    // 1. Resolve relative to this script tag (works on /, /kits/, /SirAli/kits/, etc.)
    var scripts = document.querySelectorAll('script[src*="gumroad-bridge.js"]');
    var lastScript = scripts.length ? scripts[scripts.length - 1] : document.currentScript;
    if (lastScript && lastScript.src) {
      var resolved = lastScript.src.replace(/\/js\/gumroad-bridge\.js(?:[?#].*)?$/i, '/data/catalog.json');
      if (resolved !== lastScript.src) {
        candidates.push(resolved);
      }
    }
    // 2. Path-depth fallbacks
    var inSubdir = /\/(kits|guides)\//i.test(window.location.pathname || '');
    if (inSubdir) {
      candidates.push('../assets/data/catalog.json');
      candidates.push('assets/data/catalog.json');
    } else {
      candidates.push('assets/data/catalog.json');
      candidates.push('../assets/data/catalog.json');
    }
    // Deduplicate preserving order
    return candidates.filter(function (item, idx, arr) { return arr.indexOf(item) === idx; });
  }

  function loadCatalog() {
    var urls = getCatalogCandidateUrls();
    function tryNext(idx) {
      if (idx >= urls.length) return Promise.resolve(null);
      return fetch(urls[idx], { cache: 'no-cache' })
        .then(function (res) {
          if (!res.ok) return tryNext(idx + 1);
          return res.json();
        })
        .catch(function () {
          return tryNext(idx + 1);
        });
    }
    return tryNext(0);
  }

  function getLiveSiteBase() {
    var origin = (window.location && window.location.origin) ? window.location.origin.replace(/\/+$/, '') : '';
    var host = (window.location && window.location.hostname) ? window.location.hostname.toLowerCase() : '';
    var isLocal = !host || host === 'localhost' || host === '127.0.0.1' || host.endsWith('.e2b.app');
    if (origin && origin.indexOf('http') === 0 && !isLocal) {
      return origin;
    }
    return DEFAULT_SITE_BASE;
  }

  var KNOWN_PRODUCTS = {
    'mapleadspro': { kit: 'mapleads-prospecting-desk', title: 'MapLeads Pro — Google Maps Lead Extractor' },
    'mapleads-pro': { kit: 'mapleads-prospecting-desk', title: 'MapLeads Pro — Google Maps Lead Extractor' },
    'ahrcxf': { kit: 'mapleads-prospecting-desk', title: 'MapLeads Pro — Google Maps Lead Extractor' },
    '100-kids-worksheets': { kit: 'kids-learning-family', title: 'Kids Worksheets Pack (100 Printable Pages)' },
    'kids-worksheets': { kit: 'kids-learning-family', title: 'Kids Worksheets Pack (100 Printable Pages)' },
    'xwkdsr': { kit: 'kids-learning-family', title: 'Kids Worksheets Pack (100 Printable Pages)' },
    'youtube-automation': { kit: 'faceless-youtube-creator', title: 'Faceless YouTube AI Cashflow Playbook' },
    'lcnbda': { kit: 'faceless-youtube-creator', title: 'Faceless YouTube AI Cashflow Playbook' },
    'faceless-youtube-ai-cashflow': { kit: 'faceless-youtube-creator', title: 'Faceless YouTube AI Cashflow Playbook' },
    'earnwithai': { kit: 'ai-workflow-setup', title: 'How to Earn Money with AI (20 Websites)' },
    'fxkjdu': { kit: 'ai-workflow-setup', title: 'How to Earn Money with AI (20 Websites)' },
    'how-to-earn-money-with-ai': { kit: 'ai-workflow-setup', title: 'How to Earn Money with AI (20 Websites)' },
    'fitness': { kit: 'home-fitness-routine', title: 'Fitness & Wellness Guide' },
    'workout': { kit: 'home-fitness-routine', title: 'Home Workout Plan' }
  };

  function formatProductLabel(rawProduct) {
    if (!rawProduct) return '';
    if (KNOWN_PRODUCTS[rawProduct]) return KNOWN_PRODUCTS[rawProduct].title;
    return rawProduct
      .replace(/[-_]+/g, ' ')
      .replace(/\b\w/g, function (ch) { return ch.toUpperCase(); });
  }

  // ---- 1. Post-Purchase Personalized Page (kits/thank-you.html) ----
  function initThankYouPage(catalog) {
    var root = document.getElementById('gumroad-buyer-hub');
    if (!root || !catalog || !Array.isArray(catalog.kits)) return;

    var params = new URLSearchParams(window.location.search);
    var rawKit = sanitizeSlug(params.get('kit'));
    var rawProduct = sanitizeSlug(params.get('product') || params.get('permalink') || params.get('product_name') || params.get('product_id'));
    var buyerName = sanitizeText(params.get('name') || params.get('full_name'), 50);
    var saleId = sanitizeText(params.get('sale') || params.get('sale_id'), 64);
    var source = sanitizeSlug(params.get('src') || params.get('source')) || 'gumroad';

    var activeKit = null;
    if (rawKit) {
      activeKit = catalog.kits.find(function (k) { return k.slug === rawKit || k.id === rawKit; });
    }
    if (!activeKit && rawProduct) {
      if (KNOWN_PRODUCTS[rawProduct]) {
        var hintedSlug = KNOWN_PRODUCTS[rawProduct].kit;
        activeKit = catalog.kits.find(function (k) { return k.slug === hintedSlug; });
      } else {
        for (var key in KNOWN_PRODUCTS) {
          if (rawProduct.indexOf(key) !== -1) {
            var slugMatch = KNOWN_PRODUCTS[key].kit;
            activeKit = catalog.kits.find(function (k) { return k.slug === slugMatch; });
            if (activeKit) break;
          }
        }
      }
    }
    if (!activeKit) {
      activeKit = catalog.kits.find(function (k) { return k.slug === 'home-everyday-starter'; }) || catalog.kits[0];
    }

    var friendlyProductName = formatProductLabel(rawProduct);

    // Personalize greeting banner
    var greetingEl = document.getElementById('buyer-greeting');
    var subGreetingEl = document.getElementById('buyer-subgreeting');
    var badgeEl = document.getElementById('buyer-context-badge');
    if (greetingEl) {
      greetingEl.textContent = buyerName
        ? 'Thanks for your purchase, ' + buyerName + '!'
        : 'Thanks for your Gumroad purchase!';
    }
    if (subGreetingEl) {
      if (friendlyProductName) {
        subGreetingEl.textContent = 'Pair your "' + friendlyProductName + '" download with the optional gear checklist below — checked against the Amazon listing before you order.';
      } else {
        subGreetingEl.textContent = 'Below is your optional companion gear checklist from ZonCompare. Confirm the exact model, accessories, price, and availability directly on Amazon.';
      }
    }
    if (badgeEl) {
      badgeEl.textContent = source === 'gumroad' ? 'Verified Gumroad Buyer Companion' : 'Buyer Companion Checklist';
    }

    var tabsWrap = document.getElementById('kit-tabs');
    var kitTitleEl = document.getElementById('active-kit-title');
    var kitSummaryEl = document.getElementById('active-kit-summary');
    var kitProductsEl = document.getElementById('active-kit-products');
    var kitGuideLink = document.getElementById('active-kit-guide-link');

    function findProductByAsin(asin) {
      return catalog.products.find(function (p) { return p.asin === asin; });
    }

    function renderKit(kit) {
      if (!kit) return;
      if (kitTitleEl) kitTitleEl.textContent = kit.title;
      if (kitSummaryEl) kitSummaryEl.textContent = kit.summary;
      if (kitGuideLink) {
        kitGuideLink.href = '../' + kit.guidePath;
        kitGuideLink.textContent = 'Read related guide: ' + kit.guideTitle + ' →';
      }

      if (tabsWrap) {
        tabsWrap.innerHTML = '';
        catalog.kits.forEach(function (item) {
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'kit-tab' + (item.slug === kit.slug ? ' active' : '');
          btn.textContent = item.title;
          btn.setAttribute('aria-pressed', item.slug === kit.slug ? 'true' : 'false');
          btn.addEventListener('click', function () {
            renderKit(item);
          });
          tabsWrap.appendChild(btn);
        });
      }

      if (kitProductsEl) {
        kitProductsEl.innerHTML = '';
        kit.productAsins.forEach(function (asin) {
          var p = findProductByAsin(asin);
          if (!p) return;

          var article = document.createElement('article');
          article.className = 'card';
          article.setAttribute('data-asin', p.asin);
          article.setAttribute('data-kit', kit.slug);
          article.setAttribute('data-product-name', p.name);

          var img = document.createElement('img');
          img.className = 'card-img';
          img.src = p.imageUrl;
          img.alt = p.name;
          img.width = 560;
          img.height = 350;
          img.loading = 'lazy';
          article.appendChild(img);

          var body = document.createElement('div');
          body.className = 'card-body';

          var eyebrow = document.createElement('p');
          eyebrow.className = 'eyebrow';
          eyebrow.style.margin = '0';
          eyebrow.textContent = p.category;
          body.appendChild(eyebrow);

          var h3 = document.createElement('h3');
          var titleLink = document.createElement('a');
          titleLink.href = p.catalogUrl;
          titleLink.rel = 'noopener';
          titleLink.textContent = p.name;
          h3.appendChild(titleLink);
          body.appendChild(h3);

          var why = document.createElement('p');
          why.textContent = p.whyPair + ' ' + p.buyingNote;
          body.appendChild(why);

          var meta = document.createElement('div');
          meta.className = 'card-meta';

          var detailsLink = document.createElement('a');
          detailsLink.href = p.catalogUrl;
          detailsLink.rel = 'noopener';
          detailsLink.style.fontWeight = '700';
          detailsLink.textContent = 'Details ↗';
          meta.appendChild(detailsLink);

          var amzLink = document.createElement('a');
          amzLink.href = buildAmazonUrl(p.asin, 'gr_' + kit.slug);
          amzLink.rel = 'sponsored nofollow noopener';
          amzLink.target = '_blank';
          amzLink.style.fontWeight = '700';
          amzLink.textContent = 'Check on Amazon ↗';
          amzLink.addEventListener('click', function () {
            trackAffiliateClick({
              asin: p.asin,
              productName: p.name,
              kitSlug: kit.slug,
              gumroadProduct: rawProduct,
              saleId: saleId,
              source: source
            });
          });
          meta.appendChild(amzLink);

          body.appendChild(meta);
          article.appendChild(body);
          kitProductsEl.appendChild(article);
        });
      }
    }

    renderKit(activeKit);
  }

  // ---- 2. Gumroad Seller Redirect & Receipt Builder (kits/index.html) ----
  function initSellerBuilder(catalog) {
    var form = document.getElementById('gumroad-builder-form');
    if (!form || !catalog || !Array.isArray(catalog.kits)) return;

    var productInput = document.getElementById('builder-product-slug');
    var productNameInput = document.getElementById('builder-product-name');
    var kitSelect = document.getElementById('builder-kit-select');
    var baseUrlInput = document.getElementById('builder-base-url');

    var outRedirect = document.getElementById('out-redirect-url');
    var outReceipt = document.getElementById('out-receipt-text');
    var outCallout = document.getElementById('out-description-callout');
    var outPreview = document.getElementById('out-preview-link');

    // Populate kit select
    if (kitSelect) {
      kitSelect.innerHTML = '';
      catalog.kits.forEach(function (k) {
        var opt = document.createElement('option');
        opt.value = k.slug;
        opt.textContent = k.title;
        kitSelect.appendChild(opt);
      });
    }

    if (baseUrlInput) {
      baseUrlInput.value = getLiveSiteBase();
    }

    function updateOutputs() {
      var base = (baseUrlInput && baseUrlInput.value.trim()) ? baseUrlInput.value.trim().replace(/\/+$/, '') : getLiveSiteBase();
      var slug = sanitizeSlug(productInput ? productInput.value : '') || 'mapleadspro';
      var pName = sanitizeText(productNameInput ? productNameInput.value : '', 80) || formatProductLabel(slug);
      var kitSlug = sanitizeSlug(kitSelect ? kitSelect.value : '') || 'mapleads-prospecting-desk';
      var kit = catalog.kits.find(function (k) { return k.slug === kitSlug; }) || catalog.kits[0];

      var redirectUrl = base + '/kits/thank-you.html?kit=' + encodeURIComponent(kitSlug) + '&product=' + encodeURIComponent(slug) + '&src=gumroad';
      var receiptText = 'Thanks for purchasing ' + pName + '! Pair your download with our optional ' + kit.title + ' on ZonCompare: ' + redirectUrl + ' (As an Amazon Associate we earn from qualifying purchases; you pay no extra fee.)';
      if (receiptText.length > 500) {
        receiptText = receiptText.slice(0, 497) + '...';
      }
      var calloutMd = '### Recommended Companion Gear\nUsing **' + pName + '** and want a practical gear checklist? Browse our independent *' + kit.title + '* at [ZonCompare](' + base + '/' + kit.pagePath + '). *As an Amazon Associate we earn from qualifying purchases — you pay no extra fee.*';

      if (outRedirect) outRedirect.textContent = redirectUrl;
      if (outReceipt) outReceipt.textContent = receiptText;
      if (outCallout) outCallout.textContent = calloutMd;
      if (outPreview) {
        outPreview.href = 'thank-you.html?kit=' + encodeURIComponent(kitSlug) + '&product=' + encodeURIComponent(slug) + '&name=Alex&src=gumroad';
      }
    }

    form.addEventListener('input', updateOutputs);
    form.addEventListener('change', updateOutputs);

    // Quick preset buttons for Sir Ali's live Gumroad products
    document.querySelectorAll('[data-preset-slug]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (productInput) productInput.value = btn.getAttribute('data-preset-slug') || '';
        if (productNameInput) productNameInput.value = btn.getAttribute('data-preset-name') || '';
        if (kitSelect) kitSelect.value = btn.getAttribute('data-preset-kit') || 'mapleads-prospecting-desk';
        updateOutputs();
      });
    });

    // Copy buttons
    document.querySelectorAll('[data-copy-target]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var target = document.getElementById(btn.getAttribute('data-copy-target'));
        if (target) copyText(target.textContent.trim(), btn);
      });
    });

    // Show dashboard button only when running on the Node automation server
    var dashLink = document.getElementById('open-dashboard-link');
    if (dashLink && window.fetch) {
      fetch('/api/health', { cache: 'no-store' })
        .then(function (res) {
          if (!res.ok) {
            dashLink.style.display = 'none';
          } else {
            dashLink.href = '/dashboard';
          }
        })
        .catch(function () {
          dashLink.style.display = 'none';
        });
    }

    updateOutputs();
  }

  // ---- 3. Attach click tracking to all static Amazon links on kits pages ----
  function wireStaticClickTracking() {
    var params = new URLSearchParams(window.location.search);
    var gumroadProduct = sanitizeSlug(params.get('product') || params.get('gr_ref') || '');
    var saleId = sanitizeText(params.get('sale') || params.get('sale_id'), 64);
    var source = sanitizeSlug(params.get('src')) || (gumroadProduct ? 'gumroad' : 'site');

    document.querySelectorAll('a[href*="amazon.com/"]').forEach(function (link) {
      link.addEventListener('click', function () {
        var href = link.getAttribute('href') || '';
        var match = href.match(/\/dp\/([A-Z0-9]{10})/i);
        var card = link.closest('[data-asin], .card');
        var asin = match ? match[1] : (card ? card.getAttribute('data-asin') : '');
        var kitSlug = (card && card.getAttribute('data-kit')) || document.body.getAttribute('data-kit-slug') || 'home-everyday-starter';
        var productName = (card && (card.getAttribute('data-product-name') || (card.querySelector('h3') && card.querySelector('h3').textContent))) || link.textContent || '';

        trackAffiliateClick({
          asin: asin,
          productName: productName,
          kitSlug: kitSlug,
          gumroadProduct: gumroadProduct,
          saleId: saleId,
          source: source
        });
      });
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    wireStaticClickTracking();
    loadCatalog().then(function (catalog) {
      if (!catalog) return;
      initThankYouPage(catalog);
      initSellerBuilder(catalog);
    });
  });
})();
