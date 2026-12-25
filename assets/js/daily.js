// ZonCompare — Daily 30 renderer
// Reads assets/data/daily-index.json (batch ledger) and lazily loads each batch shard.
// All Amazon links are built here with tag=topreview0a3e-20 + rel="sponsored nofollow noopener";
// no price is ever rendered from stored data — buyers always land on Amazon for the live price.
(function () {
  'use strict';

  var AFFILIATE_TAG = 'topreview0a3e-20';
  var BATCHES_TO_RENDER = 6;

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function dataBase() {
    var scripts = document.querySelectorAll('script[src]');
    for (var i = scripts.length - 1; i >= 0; i -= 1) {
      if (/\/js\/daily\.js(?:[?#].*)?$/i.test(scripts[i].src)) {
        return scripts[i].src.replace(/\/js\/daily\.js(?:[?#].*)?$/i, '/data/');
      }
    }
    return /\/products\//.test(window.location.pathname) ? '../assets/data/' : 'assets/data/';
  }

  function amazonUrl(asin) {
    return 'https://www.amazon.com/dp/' + encodeURIComponent(asin) + '?tag=' + AFFILIATE_TAG;
  }

  function productCard(product) {
    var image = product.imageUrl
      ? '<img src="' + esc(product.imageUrl) + '" alt="' + esc(product.name) + '" width="300" height="200" loading="lazy" />'
      : '';
    return (
      '<article class="card" id="' + esc(product.asin) + '" style="scroll-margin-top:96px;">' +
        '<div class="card-body">' +
          image +
          '<p class="eyebrow" style="margin:8px 0 0;">' + esc(product.category || 'Everyday find') + ' · ' + esc(product.asin) + '</p>' +
          '<h3 style="font-size:1rem;">' + esc(product.name) + '</h3>' +
          '<p style="font-size:0.9rem;">' + esc(product.whyPair || '') + '</p>' +
          '<p style="font-size:0.85rem;color:var(--muted);"><strong>Check first:</strong> ' + esc(product.buyingNote || '') + '</p>' +
          '<div class="card-meta" style="flex-direction:column;align-items:stretch;gap:8px;">' +
            '<a class="btn btn-small" href="' + esc(amazonUrl(product.asin)) + '" rel="sponsored nofollow noopener" target="_blank">Check exact price on Amazon ↗</a>' +
            '<a href="' + esc(amazonUrl(product.asin)) + '" rel="sponsored nofollow noopener" target="_blank" style="font-size:0.78rem;color:var(--muted);">LIVE PRICE &amp; AVAILABILITY ON AMAZON · TAG ' + esc(AFFILIATE_TAG) + '</a>' +
          '</div>' +
        '</div>' +
      '</article>'
    );
  }

  function batchSection(batch, products) {
    var gumroad = batch.gumroadUrl
      ? '<a class="btn btn-small btn-outline" href="' + esc(batch.gumroadUrl) + '" target="_blank" rel="noopener">Get this batch on Gumroad ↗</a>'
      : '';
    return (
      '<section class="section" id="' + esc(batch.id) + '" style="padding-top:0;scroll-margin-top:96px;">' +
        '<div class="section-head" style="display:flex;justify-content:space-between;align-items:flex-end;gap:16px;flex-wrap:wrap;">' +
          '<div>' +
            '<p class="eyebrow">' + esc(batch.date) + ' · ' + esc(products.length || batch.count) + ' finds</p>' +
            '<h3 style="margin:4px 0 0;">' + esc(batch.title) + '</h3>' +
          '</div>' +
          '<div class="btn-row" style="margin:0;">' + gumroad + '</div>' +
        '</div>' +
        '<div class="card-grid">' + products.map(productCard).join('') + '</div>' +
      '</section>'
    );
  }

  function renderMessage(container, html) {
    container.innerHTML = html;
  }

  function highlightHash() {
    var id = (window.location.hash || '').replace('#', '');
    if (!id) return;
    var target = document.getElementById(id);
    if (!target) return;
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    target.style.outline = '3px solid var(--amber)';
    target.style.outlineOffset = '4px';
  }

  function load() {
    var container = document.getElementById('daily-batches');
    var label = document.getElementById('daily-status-label');
    if (!container) return;

    fetch(dataBase() + 'daily-index.json', { cache: 'no-cache' })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (index) {
        var batches = (index.batches || []).slice(0, BATCHES_TO_RENDER);
        if (!batches.length) {
          renderMessage(
            container,
            '<p>No daily batches published yet. The first automated batch lands as soon as the daily publisher runs (see <code>npm --prefix automation run daily-publish</code>).</p>'
          );
          if (label) label.textContent = 'No batches yet.';
          return;
        }
        if (label) {
          label.textContent =
            index.totalProducts + ' products across ' + index.batches.length + ' batch(es). Last update ' +
            new Date(index.updatedAt || Date.now()).toLocaleDateString() + '.';
        }

        var pending = batches.length;
        var html = '';
        batches.forEach(function (batch) {
          fetch('../' + batch.shard.replace(/^\/+/, ''), { cache: 'no-cache' })
            .then(function (res) {
              return res.ok ? res.json() : { products: [] };
            })
            .then(function (shard) {
              html += batchSection(batch, shard.products || []);
            })
            .catch(function () {
              html += batchSection(batch, []);
            })
            .then(function () {
              pending -= 1;
              if (pending === 0) {
                // Keep newest-first order matching the fetch order.
                var wrapper = document.createElement('div');
                wrapper.innerHTML = html;
                container.innerHTML = '';
                batches.forEach(function (b) {
                  var section = wrapper.querySelector('#' + CSS.escape(b.id));
                  if (section) container.appendChild(section);
                });
                highlightHash();
              }
            });
        });
      })
      .catch(function () {
        renderMessage(container, '<p>Could not load the daily batch index right now. Browse <a href="index.html">all products</a> instead.</p>');
        if (label) label.textContent = 'Daily batch index unavailable.';
      });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', load);
  } else {
    load();
  }
})();
