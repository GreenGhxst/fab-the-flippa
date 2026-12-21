function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const CAT_LABELS = {
  clothing: 'Clothing',
  tickets: 'Event Tickets',
  apps: 'Apps',
  kits: 'Drum Kits & Packs',
  courses: 'Courses & Tutorials',
};

export function renderPostMediaManager(container, { releases, products, onCatalogUpdated, showToast }) {
  container.innerHTML = `
    <div class="studio-split">
      <div class="panel-card">
        <div class="panel-head">
          <h2>Post New Music or Video</h2>
          <span class="panel-hint">Direct upload with Range streaming &amp; optional free download</span>
        </div>

        <form id="post-release-form" class="stack-form" enctype="multipart/form-data">
          <div class="field">
            <label for="release-title-input">Release Title <span aria-hidden="true">*</span></label>
            <input type="text" id="release-title-input" name="title" required placeholder="e.g. Late Night MPC Flip">
          </div>

          <div class="field-row-2">
            <div class="field">
              <label for="release-kind-select">Media Format</label>
              <select id="release-kind-select" name="kind">
                <option value="audio">Audio Track / Beat</option>
                <option value="video">Video / Visual Session</option>
              </select>
            </div>
            <div class="field">
              <label for="release-bpm-input">BPM (Optional)</label>
              <input type="number" id="release-bpm-input" name="bpm" min="40" max="240" placeholder="92">
            </div>
          </div>

          <div class="field-row-2">
            <div class="field">
              <label for="release-genre-input">Genre / Vibe</label>
              <input type="text" id="release-genre-input" name="genre" placeholder="Boom Bap, Live Set…">
            </div>
            <div class="field">
              <label for="release-subtitle-input">Subtitle Tag</label>
              <input type="text" id="release-subtitle-input" name="subtitle" placeholder="Single · 92 BPM · F Minor">
            </div>
          </div>

          <div class="field">
            <label for="release-media-file">Audio or Video File <span aria-hidden="true">*</span></label>
            <span class="field-hint">Supports MP3, WAV, M4A, FLAC, OGG, MP4, WebM, MOV (up to 250 MB).</span>
            <input type="file" id="release-media-file" name="mediaFile" accept="audio/*,video/*" required>
          </div>

          <div class="field">
            <label for="release-cover-file">Cover Artwork / Video Poster (Optional)</label>
            <input type="file" id="release-cover-file" name="coverFile" accept="image/*">
          </div>

          <div class="field">
            <label for="release-desc-input">Description / Liner Notes</label>
            <textarea id="release-desc-input" name="description" rows="2" placeholder="Story behind the beat, hardware used, or session details…"></textarea>
          </div>

          <div class="field">
            <label for="release-linked-product">Link Related Merch / Pack (Optional)</label>
            <select id="release-linked-product" name="linkedProductId">
              <option value="">None</option>
              ${products.map((p) => `<option value="${esc(p.id)}">${esc(p.title)} (${esc(CAT_LABELS[p.category] || p.category)})</option>`).join('')}
            </select>
          </div>

          <div class="checkbox-row">
            <input type="checkbox" id="release-allow-dl" name="allowDownload" value="true" checked>
            <label for="release-allow-dl">Allow direct fan downloads (tracked in analytics)</label>
          </div>

          <div class="checkbox-row">
            <input type="checkbox" id="release-featured" name="featured" value="true">
            <label for="release-featured">Feature at top of vault</label>
          </div>

          <button type="submit" id="publish-release-btn" class="btn btn-gold btn-lg">Publish Drop Live</button>
        </form>
      </div>

      <div class="panel-card">
        <div class="panel-head">
          <h2>Published Vault (${releases.length})</h2>
          <span class="panel-hint">Toggle downloads or remove drops</span>
        </div>

        <div class="manager-list">
          ${releases
            .map(
              (r) => `
              <div class="manager-row">
                <div class="manager-row-info">
                  <img src="${esc(r.cover_url)}" alt="" width="48" height="48" class="manager-thumb">
                  <div>
                    <strong>${esc(r.title)}</strong>
                    <div class="field-hint">${r.kind.toUpperCase()} · ${r.plays} plays · ${r.downloads} downloads</div>
                  </div>
                </div>
                <div class="manager-row-actions">
                  <button
                    type="button"
                    class="btn btn-surface btn-sm"
                    data-toggle-dl-id="${esc(r.id)}"
                    data-current-dl="${r.allow_download ? '1' : '0'}"
                  >
                    ${r.allow_download ? 'Free DL: ON' : 'Stream Only'}
                  </button>
                  <button type="button" class="btn btn-danger btn-sm" data-delete-release-id="${esc(r.id)}">Delete</button>
                </div>
              </div>
            `
            )
            .join('')}
        </div>
      </div>
    </div>
  `;

  const form = document.getElementById('post-release-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const submitBtn = document.getElementById('publish-release-btn');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Uploading & Publishing…';
    try {
      const fd = new FormData(form);
      if (!document.getElementById('release-allow-dl').checked) fd.set('allowDownload', 'false');
      const res = await fetch('/api/releases', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed');
      showToast(`Published "${data.release.title}" to vault.`);
      await onCatalogUpdated();
    } catch (err) {
      showToast(err.message);
      submitBtn.disabled = false;
      submitBtn.textContent = 'Publish Drop Live';
    }
  });

  container.querySelectorAll('[data-toggle-dl-id]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.toggleDlId;
      const next = btn.dataset.currentDl !== '1';
      const res = await fetch(`/api/releases/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ allowDownload: next }),
      });
      if (res.ok) {
        showToast(next ? 'Direct downloads enabled.' : 'Switched to stream-only.');
        await onCatalogUpdated();
      }
    });
  });

  container.querySelectorAll('[data-delete-release-id]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.deleteReleaseId;
      const res = await fetch(`/api/releases/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (res.ok) {
        showToast('Release deleted.');
        await onCatalogUpdated();
      }
    });
  });
}

export function renderMerchAndSettingsManager(container, { brand, products, onCatalogUpdated, showToast }) {
  container.innerHTML = `
    <div class="studio-split">
      <div class="panel-card">
        <div class="panel-head">
          <h2>Add Retail / Merch Item</h2>
          <span class="panel-hint">Clothing, Event Tickets, Apps, Drum Kits, or Courses</span>
        </div>

        <form id="add-product-form" class="stack-form" enctype="multipart/form-data">
          <div class="field">
            <label for="prod-title-input">Item Name <span aria-hidden="true">*</span></label>
            <input type="text" id="prod-title-input" name="title" required placeholder="e.g. Flippa Heavyweight Tee">
          </div>

          <div class="field-row-2">
            <div class="field">
              <label for="prod-cat-select">Category</label>
              <select id="prod-cat-select" name="category">
                <option value="clothing">Clothing</option>
                <option value="tickets">Tickets to Events</option>
                <option value="apps">Apps</option>
                <option value="kits">Drum Kits &amp; Sample Packs</option>
                <option value="courses">Courses &amp; Tutorials</option>
              </select>
            </div>
            <div class="field">
              <label for="prod-price-input">Price (USD) <span aria-hidden="true">*</span></label>
              <input type="number" id="prod-price-input" name="priceDollars" min="0" step="0.01" required placeholder="45.00">
            </div>
          </div>

          <div class="field-row-2">
            <div class="field">
              <label for="prod-badge-input">Badge Label</label>
              <input type="text" id="prod-badge-input" name="badge" placeholder="Limited Drop / 24-Bit WAV">
            </div>
            <div class="field">
              <label for="prod-stock-input">Stock (-1 for Unlimited Digital)</label>
              <input type="number" id="prod-stock-input" name="stock" value="-1">
            </div>
          </div>

          <div class="field">
            <label for="prod-variants-input">Variants / Sizes / Tiers (Comma-Separated)</label>
            <input type="text" id="prod-variants-input" name="variants" value="S, M, L, XL" placeholder="S, M, L, XL or GA, VIP">
          </div>

          <div class="field">
            <label for="prod-desc-input">Description</label>
            <textarea id="prod-desc-input" name="description" rows="2" placeholder="Specs, event date/venue, pack contents, or curriculum overview…"></textarea>
          </div>

          <div class="field">
            <label for="prod-image-file">Product Image (Optional)</label>
            <input type="file" id="prod-image-file" name="imageFile" accept="image/*">
          </div>

          <div class="field">
            <label for="prod-audio-file">Audio Preview Snippet (Optional for Drum Kits)</label>
            <input type="file" id="prod-audio-file" name="previewAudioFile" accept="audio/*">
          </div>

          <button type="submit" id="add-product-btn" class="btn btn-gold btn-lg">Add to Retail Store</button>
        </form>
      </div>

      <div class="stack-form">
        <div class="panel-card">
          <div class="panel-head">
            <h2>Checkout Gateway Adapter (Wired for TBD)</h2>
            <span class="panel-hint">Swap payment provider when you choose one</span>
          </div>

          <form id="studio-settings-form" class="stack-form">
            <div class="field">
              <label for="checkout-provider-select">Active Checkout Mode</label>
              <select id="checkout-provider-select" name="checkoutProvider">
                ${(brand.availableCheckoutProviders || [])
                  .map(
                    (prov) =>
                      `<option value="${esc(prov.id)}" ${prov.id === brand.checkoutProvider?.id ? 'selected' : ''}>${esc(
                        prov.label
                      )}</option>`
                  )
                  .join('')}
              </select>
              <span class="field-hint">${esc(brand.checkoutProvider?.description || '')}</span>
            </div>

            <div class="field">
              <label for="settings-tagline-input">Header Tagline</label>
              <input type="text" id="settings-tagline-input" name="tagline" value="${esc(brand.tagline)}">
            </div>

            <div class="field">
              <label for="settings-bio-input">Artist Bio</label>
              <textarea id="settings-bio-input" name="bio" rows="3">${esc(brand.bio)}</textarea>
            </div>

            <button type="submit" class="btn btn-surface">Save Store &amp; Profile Settings</button>
          </form>
        </div>

        <div class="panel-card">
          <div class="panel-head">
            <h2>Active Catalog (${products.length})</h2>
          </div>
          <div class="manager-list">
            ${products
              .map(
                (p) => `
                  <div class="manager-row">
                    <div class="manager-row-info">
                      <img src="${esc(p.image_url)}" alt="" width="44" height="44" class="manager-thumb">
                      <div>
                        <strong>${esc(p.title)}</strong>
                        <div class="field-hint">${esc(CAT_LABELS[p.category] || p.category)} · $${(p.price_cents / 100).toFixed(2)}</div>
                      </div>
                    </div>
                    <button type="button" class="btn btn-danger btn-sm" data-delete-product-id="${esc(p.id)}">Remove</button>
                  </div>
                `
              )
              .join('')}
          </div>
        </div>
      </div>
    </div>
  `;

  const addProdForm = document.getElementById('add-product-form');
  addProdForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('add-product-btn');
    btn.disabled = true;
    try {
      const fd = new FormData(addProdForm);
      const res = await fetch('/api/products', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not add product');
      showToast(`Added "${data.product.title}" to Merch Store.`);
      await onCatalogUpdated();
    } catch (err) {
      showToast(err.message);
      btn.disabled = false;
    }
  });

  const settingsForm = document.getElementById('studio-settings-form');
  settingsForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      checkoutProvider: document.getElementById('checkout-provider-select').value,
      tagline: document.getElementById('settings-tagline-input').value,
      bio: document.getElementById('settings-bio-input').value,
    };
    const res = await fetch('/api/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      showToast('Checkout & profile settings saved.');
      await onCatalogUpdated();
    }
  });

  container.querySelectorAll('[data-delete-product-id]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const res = await fetch(`/api/products/${encodeURIComponent(btn.dataset.deleteProductId)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        showToast('Store item removed.');
        await onCatalogUpdated();
      }
    });
  });
}
