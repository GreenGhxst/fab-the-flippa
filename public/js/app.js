import { buildDownloadUrl, getTelemetryContext, trackEvent } from './tracker.js';
import { initPwaInstall, setupDialogLightDismissFallbacks } from './pwa.js';
import { formatTime, initMediaPlayer } from './player.js';

const CART_STORAGE_KEY = 'fab_flippa_cart_v1';

const CATEGORY_LABELS = {
  clothing: 'Clothing',
  tickets: 'Event Tickets',
  apps: 'Apps',
  kits: 'Drum Kits & Packs',
  courses: 'Courses & Tutorials',
};

const state = {
  view: 'drops',
  releaseFilter: 'all',
  releaseSearch: '',
  storeCategory: 'all',
  storeSearch: '',
  studioTab: 'tab-analytics',
  analyticsRange: '30d',
  isCreator: false,
  brand: {},
  releases: [],
  products: [],
  cart: loadCart(),
};

function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function loadCart() {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveCart() {
  localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(state.cart));
  updateCartBadge();
}

function updateCartBadge() {
  const badge = document.getElementById('cart-count-badge');
  const count = state.cart.reduce((sum, item) => sum + item.quantity, 0);
  if (badge) badge.textContent = String(count);
}

function showToast(msg) {
  const region = document.getElementById('toast-region');
  if (!region) return;
  const pill = document.createElement('div');
  pill.className = 'toast-pill';
  pill.textContent = msg;
  region.appendChild(pill);
  setTimeout(() => {
    pill.remove();
  }, 3400);
}

function webpVariant(imgPath) {
  if (typeof imgPath === 'string' && imgPath.startsWith('/assets/') && imgPath.endsWith('.jpg')) {
    return imgPath.replace(/\.jpg$/, '.webp');
  }
  return null;
}

function renderPicture(imgPath, alt, width, height, className, lazy = true) {
  const webp = webpVariant(imgPath);
  const loadingAttr = lazy ? 'loading="lazy"' : 'loading="eager"';
  if (webp) {
    return `
      <picture>
        <source srcset="${esc(webp)}" type="image/webp">
        <img src="${esc(imgPath)}" alt="${esc(alt)}" width="${width}" height="${height}" class="${esc(className)}" ${loadingAttr}>
      </picture>
    `;
  }
  return `<img src="${esc(imgPath)}" alt="${esc(alt)}" width="${width}" height="${height}" class="${esc(className)}" ${loadingAttr}>`;
}

let mediaPlayer = null;

function renderHeroStats() {
  const totalPlays = state.releases.reduce((s, r) => s + (r.plays || 0), 0);
  const totalDls = state.releases.reduce((s, r) => s + (r.downloads || 0), 0);
  const playsEl = document.getElementById('hero-stat-plays');
  const dlsEl = document.getElementById('hero-stat-downloads');
  const prodsEl = document.getElementById('hero-stat-products');
  if (playsEl) playsEl.textContent = totalPlays.toLocaleString();
  if (dlsEl) dlsEl.textContent = totalDls.toLocaleString();
  if (prodsEl) prodsEl.textContent = String(state.products.length);
}

function renderReleases() {
  const grid = document.getElementById('releases-grid');
  if (!grid) return;

  const q = state.releaseSearch.trim().toLowerCase();
  const filtered = state.releases.filter((r) => {
    if (state.releaseFilter === 'audio' && r.kind !== 'audio') return false;
    if (state.releaseFilter === 'video' && r.kind !== 'video') return false;
    if (state.releaseFilter === 'downloadable' && !r.allow_download) return false;
    if (q) {
      const hay = `${r.title} ${r.subtitle} ${r.genre} ${r.description} ${r.bpm || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (filtered.length === 0) {
    grid.innerHTML = '<p class="panel-hint">No releases match this filter yet.</p>';
    return;
  }

  grid.innerHTML = filtered
    .map((r) => {
      const isVideo = r.kind === 'video';
      const w = isVideo ? 1280 : 800;
      const h = isVideo ? 720 : 800;
      const canDownload = Boolean(r.allow_download && r.download_tier === 'free');
      const dlUrl = canDownload ? buildDownloadUrl(r.id) : '';
      const badgeLabel = isVideo ? 'Video Drop' : canDownload ? 'Free Download' : 'Stream';

      return `
        <article class="drop-card" data-kind="${esc(r.kind)}" data-release-id="${esc(r.id)}">
          <div class="card-art-wrap">
            ${renderPicture(r.cover_url, `${r.title} cover artwork`, w, h, 'card-art', true)}
            <span class="card-badge-overlay ${canDownload ? 'is-free' : ''}">${esc(badgeLabel)}</span>
          </div>

          <div class="card-body">
            <div class="card-meta-top">
              <span>${esc(r.genre || (isVideo ? 'Video' : 'Music'))}</span>
              <span class="mono-num">${r.duration_sec ? formatTime(r.duration_sec) : r.bpm ? `${r.bpm} BPM` : ''}</span>
            </div>

            <h3 class="card-title">${esc(r.title)}</h3>
            <p class="card-desc">${esc(r.description || r.subtitle)}</p>

            <div class="card-counters">
              <span>${(r.plays || 0).toLocaleString()} plays</span>
              <span>${(r.downloads || 0).toLocaleString()} downloads</span>
            </div>

            ${
              r.transcript
                ? `<details class="transcript-box">
                     <summary>Transcript &amp; Liner Notes</summary>
                     <p>${esc(r.transcript)}</p>
                   </details>`
                : ''
            }

            <div class="card-actions">
              <button type="button" class="btn btn-gold" data-play-release="${esc(r.id)}">
                ${isVideo ? 'Watch Video' : 'Stream Track'}
              </button>
              ${
                canDownload
                  ? `<a class="btn btn-surface" href="${esc(dlUrl)}" download data-download-release="${esc(r.id)}">Download</a>`
                  : r.linked_product_id
                  ? `<button type="button" class="btn btn-surface" data-jump-product="${esc(r.linked_product_id)}">Get Full Pack</button>`
                  : ''
              }
            </div>
          </div>
        </article>
      `;
    })
    .join('');

  grid.querySelectorAll('[data-play-release]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const rel = state.releases.find((r) => r.id === btn.dataset.playRelease);
      if (rel) mediaPlayer.playRelease(rel);
    });
  });

  grid.querySelectorAll('[data-download-release]').forEach((link) => {
    link.addEventListener('click', () => {
      const rel = state.releases.find((r) => r.id === link.dataset.downloadRelease);
      if (rel) {
        rel.downloads = (rel.downloads || 0) + 1;
        renderHeroStats();
        showToast(`Downloading "${rel.title}"…`);
        setTimeout(renderReleases, 150);
      }
    });
  });

  grid.querySelectorAll('[data-jump-product]').forEach((btn) => {
    btn.addEventListener('click', () => {
      jumpToStoreProduct(btn.dataset.jumpProduct);
    });
  });
}

function renderProducts() {
  const grid = document.getElementById('products-grid');
  if (!grid) return;

  const q = state.storeSearch.trim().toLowerCase();
  const filtered = state.products.filter((p) => {
    if (state.storeCategory !== 'all' && p.category !== state.storeCategory) return false;
    if (q) {
      const hay = `${p.title} ${p.category} ${p.badge} ${p.description}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (filtered.length === 0) {
    grid.innerHTML = '<p class="panel-hint">No items found in this store category.</p>';
    return;
  }

  grid.innerHTML = filtered
    .map((p) => {
      const variants = p.variants?.length ? p.variants : ['Standard'];
      const specValues = Object.values(p.metadata || {}).filter(Boolean).slice(0, 3);
      const outOfStock = p.stock === 0;

      return `
        <article class="product-card" id="product-card-${esc(p.id)}">
          <div class="card-art-wrap">
            ${renderPicture(p.image_url, `${p.title} product photo`, 800, 800, 'card-art', true)}
            <span class="card-badge-overlay">${esc(p.badge || CATEGORY_LABELS[p.category] || p.category)}</span>
          </div>

          <div class="card-body">
            <div class="card-meta-top">
              <span>${esc(CATEGORY_LABELS[p.category] || p.category)}</span>
              <span class="mono-num">${p.stock > 0 ? `${p.stock} left` : 'Instant / In Stock'}</span>
            </div>

            <h2 class="card-title">${esc(p.title)}</h2>

            <div class="price-row">
              <strong class="price-main">$${(p.price_cents / 100).toFixed(2)}</strong>
              ${p.compare_at_cents ? `<span class="price-compare">$${(p.compare_at_cents / 100).toFixed(2)}</span>` : ''}
            </div>

            <p class="card-desc">${esc(p.description)}</p>

            ${
              specValues.length
                ? `<div class="product-specs">${specValues.map((s) => `<span>· ${esc(s)}</span>`).join('')}</div>`
                : ''
            }

            <div class="variant-field">
              <label for="variant-select-${esc(p.id)}">Option / Tier</label>
              <select id="variant-select-${esc(p.id)}">
                ${variants.map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join('')}
              </select>
            </div>

            <div class="card-actions">
              ${
                p.preview_audio_url
                  ? `<button type="button" class="btn btn-surface" data-preview-kit="${esc(p.id)}">Preview Kit</button>`
                  : ''
              }
              <button
                type="button"
                class="btn btn-gold"
                data-add-cart="${esc(p.id)}"
                ${outOfStock ? 'disabled' : ''}
              >
                ${outOfStock ? 'Sold Out' : 'Add to Bag'}
              </button>
            </div>
          </div>
        </article>
      `;
    })
    .join('');

  grid.querySelectorAll('[data-preview-kit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const prod = state.products.find((p) => p.id === btn.dataset.previewKit);
      if (prod) mediaPlayer.playProductPreview(prod);
    });
  });

  grid.querySelectorAll('[data-add-cart]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const prod = state.products.find((p) => p.id === btn.dataset.addCart);
      if (!prod) return;
      const selectEl = document.getElementById(`variant-select-${prod.id}`);
      const variant = selectEl ? selectEl.value : 'Standard';
      addToCart(prod, variant);
    });
  });
}

function addToCart(product, variant) {
  const existing = state.cart.find((c) => c.productId === product.id && c.variant === variant);
  if (existing) existing.quantity += 1;
  else {
    state.cart.push({
      productId: product.id,
      title: product.title,
      category: product.category,
      priceCents: product.price_cents,
      imageUrl: product.image_url,
      variant,
      quantity: 1,
    });
  }
  saveCart();
  trackEvent('add_to_cart', { targetId: product.id, category: product.category });
  showToast(`Added "${product.title}" to your bag.`);
}

function renderCartDialog() {
  const body = document.getElementById('cart-dialog-body');
  if (!body) return;

  if (state.cart.length === 0) {
    body.innerHTML = `
      <p class="card-desc">Your bag is empty. Browse Clothing, Event Tickets, Apps, Drum Kits, or Courses in the Merch Store.</p>
      <div class="dialog-footer">
        <button type="button" id="cart-browse-store-btn" class="btn btn-gold">Browse Merch Store</button>
      </div>
    `;
    document.getElementById('cart-browse-store-btn')?.addEventListener('click', () => {
      document.getElementById('cart-dialog').close();
      switchView('store');
    });
    return;
  }

  const subtotalCents = state.cart.reduce((sum, i) => sum + i.priceCents * i.quantity, 0);
  const needsShipping = state.cart.some((i) => i.category === 'clothing');
  const providerLabel = state.brand.checkoutProvider?.label || 'Reservation Mode (Gateway Pending)';

  body.innerHTML = `
    <div class="platform-note">
      <strong>${esc(providerLabel)}</strong>
      <p class="field-hint">Your cart is wired for checkout — placing this reservation locks in your items and issues a studio confirmation ID while the live payment processor is finalized.</p>
    </div>

    <div class="manager-list">
      ${state.cart
        .map(
          (item, idx) => `
          <div class="cart-item-row">
            <div class="manager-row-info">
              <img src="${esc(item.imageUrl)}" alt="" width="48" height="48" class="manager-thumb">
              <div>
                <strong>${esc(item.title)}</strong>
                <div class="field-hint">${esc(item.variant)} · $${(item.priceCents / 100).toFixed(2)}</div>
              </div>
            </div>
            <div class="qty-controls">
              <button type="button" class="btn btn-surface btn-sm" data-cart-dec="${idx}" aria-label="Decrease quantity">−</button>
              <span class="mono-num">${item.quantity}</span>
              <button type="button" class="btn btn-surface btn-sm" data-cart-inc="${idx}" aria-label="Increase quantity">+</button>
            </div>
          </div>
        `
        )
        .join('')}
    </div>

    <div class="cart-summary-box">
      <span>Estimated Subtotal</span>
      <span class="mono-num price-main">$${(subtotalCents / 100).toFixed(2)}</span>
    </div>

    <form id="checkout-form" class="stack-form">
      <div class="field">
        <label for="checkout-name">Full Name <span aria-hidden="true">*</span></label>
        <input type="text" id="checkout-name" name="customerName" autocomplete="name" required>
      </div>
      <div class="field">
        <label for="checkout-email">Email for Download / Receipt <span aria-hidden="true">*</span></label>
        <input type="email" id="checkout-email" name="customerEmail" autocomplete="email" inputmode="email" required>
      </div>
      ${
        needsShipping
          ? `<div class="field">
               <label for="checkout-address">Shipping Address (for Apparel) <span aria-hidden="true">*</span></label>
               <textarea id="checkout-address" name="shippingAddress" rows="2" autocomplete="street-address" required></textarea>
             </div>`
          : ''
      }
      <div class="field">
        <label for="checkout-notes">Order Notes (Optional)</label>
        <input type="text" id="checkout-notes" name="notes" placeholder="Ticket guest name, preferred delivery, etc.">
      </div>

      <button type="submit" id="checkout-submit-btn" class="btn btn-gold btn-lg">
        Reserve Order ($${(subtotalCents / 100).toFixed(2)})
      </button>
    </form>
  `;

  body.querySelectorAll('[data-cart-dec]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = parseInt(btn.dataset.cartDec, 10);
      if (state.cart[idx].quantity > 1) state.cart[idx].quantity -= 1;
      else state.cart.splice(idx, 1);
      saveCart();
      renderCartDialog();
    });
  });

  body.querySelectorAll('[data-cart-inc]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = parseInt(btn.dataset.cartInc, 10);
      state.cart[idx].quantity += 1;
      saveCart();
      renderCartDialog();
    });
  });

  const checkoutForm = document.getElementById('checkout-form');
  checkoutForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const submitBtn = document.getElementById('checkout-submit-btn');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Reserving Order…';

    const firstProd = state.cart[0];
    trackEvent('checkout_start', { targetId: firstProd?.productId, category: firstProd?.category });

    const ctx = getTelemetryContext();
    const payload = {
      customerName: document.getElementById('checkout-name').value,
      customerEmail: document.getElementById('checkout-email').value,
      shippingAddress: document.getElementById('checkout-address')?.value || 'Digital / Local Pickup',
      notes: document.getElementById('checkout-notes').value,
      items: state.cart.map((c) => ({ productId: c.productId, variant: c.variant, quantity: c.quantity })),
      ...ctx,
    };

    try {
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Checkout failed');

      state.cart = [];
      saveCart();
      await refreshBootstrap();

      body.innerHTML = `
        <div class="platform-note">
          <strong>Order Reserved: ${esc(data.order.id)}</strong>
          <p class="field-hint">${esc(data.session.nextStepNote)}</p>
        </div>
        <div class="cart-summary-box">
          <span>Order Total</span>
          <span class="mono-num">$${(data.order.subtotalCents / 100).toFixed(2)}</span>
        </div>
        <div class="dialog-footer">
          <button type="button" id="order-done-btn" class="btn btn-gold">Back to Store</button>
        </div>
      `;
      document.getElementById('order-done-btn')?.addEventListener('click', () => {
        document.getElementById('cart-dialog').close();
      });
      showToast(`Order ${data.order.id} saved!`);
    } catch (err) {
      showToast(err.message);
      submitBtn.disabled = false;
      submitBtn.textContent = `Reserve Order ($${(subtotalCents / 100).toFixed(2)})`;
    }
  });
}

async function syncStudioWorkspace() {
  const locked = document.getElementById('studio-locked-gate');
  const workspace = document.getElementById('studio-workspace');
  const authBtnLabel = document.getElementById('creator-auth-label');
  const studioAuthBar = document.getElementById('studio-auth-status-bar');

  if (authBtnLabel) authBtnLabel.textContent = state.isCreator ? 'Studio: Live' : 'Studio';

  if (!state.isCreator) {
    if (locked) locked.hidden = false;
    if (workspace) workspace.hidden = true;
    if (studioAuthBar) studioAuthBar.innerHTML = '';
    return;
  }

  if (locked) locked.hidden = true;
  if (workspace) workspace.hidden = false;
  if (studioAuthBar) {
    studioAuthBar.innerHTML = '<button type="button" id="studio-signout-btn" class="btn btn-surface btn-sm">Sign Out</button>';
    document.getElementById('studio-signout-btn')?.addEventListener('click', async () => {
      await fetch('/api/auth/logout', { method: 'POST' });
      state.isCreator = false;
      showToast('Signed out of Creator Studio.');
      await syncStudioWorkspace();
    });
  }

  if (state.view !== 'studio') return;

  if (state.studioTab === 'tab-analytics') {
    const { renderAnalyticsDashboard } = await import('./analytics.js');
    const container = document.getElementById('analytics-container');
    await renderAnalyticsDashboard(container, {
      range: state.analyticsRange,
      onRangeChange: async (nextRange) => {
        state.analyticsRange = nextRange;
        await syncStudioWorkspace();
      },
    });
  } else if (state.studioTab === 'tab-post-media') {
    const { renderPostMediaManager } = await import('./studio.js');
    renderPostMediaManager(document.getElementById('post-media-container'), {
      releases: state.releases,
      products: state.products,
      onCatalogUpdated: async () => {
        await refreshBootstrap();
        await syncStudioWorkspace();
      },
      showToast,
    });
  } else if (state.studioTab === 'tab-manage-merch') {
    const { renderMerchAndSettingsManager } = await import('./studio.js');
    renderMerchAndSettingsManager(document.getElementById('manage-merch-container'), {
      brand: state.brand,
      products: state.products,
      onCatalogUpdated: async () => {
        await refreshBootstrap();
        await syncStudioWorkspace();
      },
      showToast,
    });
  }
}

function switchView(nextView) {
  state.view = nextView;
  const views = ['drops', 'store', 'studio'];
  for (const v of views) {
    const sec = document.getElementById(`view-${v}`);
    const navBtn = document.getElementById(`nav-${v}`);
    const active = v === nextView;
    if (sec) sec.hidden = !active;
    if (navBtn) {
      if (active) navBtn.setAttribute('aria-current', 'page');
      else navBtn.removeAttribute('aria-current');
    }
  }

  const titles = {
    drops: 'Fab the Flippa | Music, Visuals & Downloads',
    store: 'Merch Store | Fab the Flippa',
    studio: 'Analytics & Studio | Fab the Flippa',
  };
  document.title = titles[nextView] || titles.drops;

  if (nextView === 'studio') syncStudioWorkspace();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function jumpToStoreProduct(productId) {
  const prod = state.products.find((p) => p.id === productId);
  if (prod) {
    state.storeCategory = prod.category;
    document.querySelectorAll('[data-store-cat]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.storeCat === prod.category));
    });
  }
  switchView('store');
  renderProducts();
  setTimeout(() => {
    const el = document.getElementById(`product-card-${productId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      trackEvent('product_view', { targetId: productId, category: prod?.category || 'merch' });
    }
  }, 60);
}

function setupStudioTabs() {
  const tabs = Array.from(document.querySelectorAll('.tablist [role="tab"]'));
  const panels = [
    document.getElementById('panel-analytics'),
    document.getElementById('panel-post-media'),
    document.getElementById('panel-manage-merch'),
  ];

  const activateTab = (tab) => {
    state.studioTab = tab.id;
    tabs.forEach((t, i) => {
      const selected = t === tab;
      t.setAttribute('aria-selected', String(selected));
      t.toggleAttribute('focusgroupstart', selected);
      if (panels[i]) panels[i].hidden = !selected;
    });
    tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    syncStudioWorkspace();
  };

  tabs.forEach((tab, idx) => {
    tab.addEventListener('click', () => activateTab(tab));
    tab.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        const next = tabs[(idx + 1) % tabs.length];
        next.focus();
        activateTab(next);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const prev = tabs[(idx - 1 + tabs.length) % tabs.length];
        prev.focus();
        activateTab(prev);
      }
    });
  });
}

async function refreshBootstrap() {
  const res = await fetch('/api/bootstrap');
  if (!res.ok) return;
  const data = await res.json();
  state.brand = data.brand || {};
  state.isCreator = Boolean(data.isCreator);
  state.releases = data.releases || [];
  state.products = data.products || [];

  const taglineEl = document.getElementById('header-tagline');
  const bioEl = document.getElementById('hero-bio');
  const checkoutModeEl = document.getElementById('store-checkout-mode-label');
  if (taglineEl && state.brand.tagline) taglineEl.textContent = state.brand.tagline;
  if (bioEl && state.brand.bio) bioEl.textContent = state.brand.bio;
  if (checkoutModeEl && state.brand.checkoutProvider?.label) {
    checkoutModeEl.textContent = state.brand.checkoutProvider.label;
  }

  renderHeroStats();
  renderReleases();
  renderProducts();
}

async function init() {
  setupDialogLightDismissFallbacks();
  updateCartBadge();

  mediaPlayer = initMediaPlayer({
    getReleases: () => state.releases,
    onPlayRecorded: (releaseId) => {
      const rel = state.releases.find((r) => r.id === releaseId);
      if (rel) {
        rel.plays = (rel.plays || 0) + 1;
        renderHeroStats();
        renderReleases();
      }
    },
    onJumpToStore: jumpToStoreProduct,
    showToast,
  });

  initPwaInstall({ showToast });
  setupStudioTabs();

  // Primary navigation
  document.querySelectorAll('[data-view-target], [data-nav]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      const target = el.dataset.viewTarget || el.dataset.nav;
      if (target) switchView(target);
    });
  });

  // Hero CTAs
  document.getElementById('hero-play-latest')?.addEventListener('click', () => {
    const firstAudio = state.releases.find((r) => r.kind === 'audio') || state.releases[0];
    if (firstAudio) mediaPlayer.playRelease(firstAudio);
  });
  document.getElementById('hero-jump-store')?.addEventListener('click', () => switchView('store'));

  // Release filters & search
  document.querySelectorAll('[data-release-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.releaseFilter = btn.dataset.releaseFilter;
      document.querySelectorAll('[data-release-filter]').forEach((b) => {
        b.setAttribute('aria-pressed', String(b === btn));
      });
      renderReleases();
    });
  });

  document.getElementById('drops-search-form')?.addEventListener('submit', (e) => e.preventDefault());
  document.getElementById('drops-search-input')?.addEventListener('input', (e) => {
    state.releaseSearch = e.target.value;
    renderReleases();
  });

  // Store filters & search
  document.querySelectorAll('[data-store-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.storeCategory = btn.dataset.storeCat;
      document.querySelectorAll('[data-store-cat]').forEach((b) => {
        b.setAttribute('aria-pressed', String(b === btn));
      });
      renderProducts();
    });
  });

  document.getElementById('store-search-form')?.addEventListener('submit', (e) => e.preventDefault());
  document.getElementById('store-search-input')?.addEventListener('input', (e) => {
    state.storeSearch = e.target.value;
    renderProducts();
  });

  // Cart dialog
  document.getElementById('cart-open-btn')?.addEventListener('click', () => {
    renderCartDialog();
    document.getElementById('cart-dialog').showModal();
  });

  // Creator Auth dialog
  const authDialog = document.getElementById('auth-dialog');
  const passcodeInput = document.getElementById('studio-passcode-input');
  const passcodeErr = document.getElementById('passcode-error');
  const togglePassVis = document.getElementById('toggle-passcode-vis');

  const openAuthOrStudio = () => {
    if (state.isCreator) {
      switchView('studio');
    } else {
      passcodeErr.textContent = '';
      passcodeInput.removeAttribute('aria-invalid');
      authDialog.showModal();
    }
  };

  document.getElementById('creator-auth-btn')?.addEventListener('click', openAuthOrStudio);
  document.getElementById('unlock-studio-cta')?.addEventListener('click', openAuthOrStudio);

  togglePassVis?.addEventListener('click', () => {
    const isHidden = passcodeInput.type === 'password';
    passcodeInput.type = isHidden ? 'text' : 'password';
    togglePassVis.setAttribute('aria-pressed', String(isHidden));
    togglePassVis.textContent = isHidden ? 'Hide' : 'Show';
  });

  document.getElementById('fill-demo-passcode')?.addEventListener('click', () => {
    passcodeInput.value = 'FLIPPA2026';
    passcodeErr.textContent = '';
    passcodeInput.removeAttribute('aria-invalid');
    passcodeInput.focus();
  });

  passcodeInput?.addEventListener('input', () => {
    passcodeErr.textContent = '';
    passcodeInput.removeAttribute('aria-invalid');
  });

  document.getElementById('creator-login-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = passcodeInput.value.trim();
    if (!code) {
      passcodeErr.textContent = 'Enter your studio passcode.';
      passcodeInput.setAttribute('aria-invalid', 'true');
      passcodeInput.focus();
      return;
    }

    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: code }),
    });
    const data = await res.json();
    if (!res.ok) {
      passcodeErr.textContent = data.error || 'Incorrect studio passcode.';
      passcodeInput.setAttribute('aria-invalid', 'true');
      passcodeInput.focus();
      return;
    }

    state.isCreator = true;
    passcodeInput.value = '';
    authDialog.close();
    showToast('Creator Studio unlocked.');
    await refreshBootstrap();
    switchView('studio');
  });

  await refreshBootstrap();

  // Support PWA shortcut deep links (?view=store)
  const urlParams = new URLSearchParams(window.location.search);
  const initialView = urlParams.get('view');
  if (initialView && ['drops', 'store', 'studio'].includes(initialView)) {
    switchView(initialView);
  }

  // Record visit once per load
  trackEvent('page_view');
}

init();
