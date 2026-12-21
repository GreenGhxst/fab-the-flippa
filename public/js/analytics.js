function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtCurrency(cents) {
  return `$${((cents || 0) / 100).toFixed(2)}`;
}

function fmtDelta(pct) {
  if (pct === null || pct === undefined) return '<span class="panel-hint">Baseline period</span>';
  const sign = pct >= 0 ? '+' : '';
  const cls = pct >= 0 ? 'delta-up' : 'field-error';
  return `<span class="${cls}">${sign}${pct}% vs prior period</span>`;
}

function renderDailySvgChart(series) {
  if (!series || series.length === 0) {
    return '<p class="panel-hint">No activity recorded in this window yet.</p>';
  }

  const width = 760;
  const height = 240;
  const padL = 38;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxVal = Math.max(
    4,
    ...series.map((d) => Math.max(d.plays || 0, d.visits || 0, d.downloads || 0))
  );
  const stepX = plotW / Math.max(1, series.length);
  const barW = Math.max(6, Math.min(18, stepX * 0.34));

  const gridLines = [0, 0.25, 0.5, 0.75, 1].map((t) => {
    const y = padT + plotH * (1 - t);
    const val = Math.round(maxVal * t);
    return `
      <line x1="${padL}" y1="${y.toFixed(1)}" x2="${width - padR}" y2="${y.toFixed(1)}" stroke="rgba(244,239,230,0.09)" stroke-dasharray="3 3" />
      <text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="#938b7d" font-size="11" font-family="JetBrains Mono, monospace">${val}</text>
    `;
  });

  const barsAndPoints = [];
  const visitPoints = [];
  const xLabels = [];
  const labelStride = Math.max(1, Math.ceil(series.length / 6));

  series.forEach((d, idx) => {
    const cx = padL + idx * stepX + stepX / 2;
    const playH = ((d.plays || 0) / maxVal) * plotH;
    const dlH = ((d.downloads || 0) / maxVal) * plotH;
    const visitY = padT + plotH - ((d.visits || 0) / maxVal) * plotH;

    barsAndPoints.push(`
      <rect
        x="${(cx - barW - 1).toFixed(1)}"
        y="${(padT + plotH - playH).toFixed(1)}"
        width="${barW.toFixed(1)}"
        height="${Math.max(1, playH).toFixed(1)}"
        rx="2"
        fill="#e0b05c"
        data-day="${esc(d.day)}"
        data-plays="${d.plays}"
        data-downloads="${d.downloads}"
        data-visits="${d.visits}"
        data-unique="${d.uniqueVisitors}"
        class="chart-hit"
      />
      <rect
        x="${(cx + 1).toFixed(1)}"
        y="${(padT + plotH - dlH).toFixed(1)}"
        width="${barW.toFixed(1)}"
        height="${Math.max(1, dlH).toFixed(1)}"
        rx="2"
        fill="#4ade80"
        data-day="${esc(d.day)}"
        data-plays="${d.plays}"
        data-downloads="${d.downloads}"
        data-visits="${d.visits}"
        data-unique="${d.uniqueVisitors}"
        class="chart-hit"
      />
    `);

    visitPoints.push(`${cx.toFixed(1)},${visitY.toFixed(1)}`);

    if (idx % labelStride === 0 || idx === series.length - 1) {
      xLabels.push(
        `<text x="${cx.toFixed(1)}" y="${height - 10}" text-anchor="middle" fill="#938b7d" font-size="11" font-family="JetBrains Mono, monospace">${esc(d.day.slice(5))}</text>`
      );
    }
  });

  const polyline = `<polyline fill="none" stroke="#f4efe6" stroke-width="2" stroke-linejoin="round" points="${visitPoints.join(' ')}" />`;

  return `
    <div class="svg-chart-wrap">
      <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Daily streams, downloads, and page visits over time" id="analytics-daily-svg">
        ${gridLines.join('')}
        ${barsAndPoints.join('')}
        ${polyline}
        ${xLabels.join('')}
      </svg>
    </div>
    <div class="chart-legend">
      <span class="legend-item"><span class="legend-swatch" style="background:#e0b05c"></span> Plays</span>
      <span class="legend-item"><span class="legend-swatch" style="background:#4ade80"></span> Downloads</span>
      <span class="legend-item"><span class="legend-swatch" style="background:#f4efe6"></span> Page Visits</span>
      <span class="panel-hint" id="chart-hover-readout">Hover or tap bars to inspect a day</span>
    </div>
  `;
}

function renderBreakdownMeters(items, color = '#e0b05c') {
  if (!items || items.length === 0) return '<p class="panel-hint">No data yet.</p>';
  const total = items.reduce((sum, i) => sum + (i.count || 0), 0) || 1;
  return `
    <div class="breakdown-bars">
      ${items
        .map((item) => {
          const pct = Math.round(((item.count || 0) / total) * 100);
          return `
            <div class="bar-row">
              <div class="bar-row-label">
                <span>${esc(item.label)}</span>
                <span class="mono-num">${item.count} (${pct}%)</span>
              </div>
              <div class="bar-track">
                <div class="bar-fill" style="width:${pct}%; background:${color}"></div>
              </div>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

const CATEGORY_LABELS = {
  clothing: 'Clothing',
  tickets: 'Event Tickets',
  apps: 'Apps',
  kits: 'Drum Kits & Packs',
  courses: 'Courses & Tutorials',
};

export async function renderAnalyticsDashboard(container, { range = '30d', onRangeChange } = {}) {
  container.innerHTML = '<p class="panel-hint">Loading live SQLite analytics…</p>';

  const res = await fetch(`/api/analytics/dashboard?range=${encodeURIComponent(range)}`);
  if (!res.ok) {
    container.innerHTML = '<p class="field-error">Unable to load analytics. Ensure you are signed in to Creator Studio.</p>';
    return;
  }
  const data = await res.json();
  const k = data.kpis;

  container.innerHTML = `
    <div class="dash-toolbar">
      <div class="chip-row" role="group" aria-label="Analytics timeframe">
        ${['7d', '30d', '90d', 'all']
          .map(
            (r) =>
              `<button type="button" class="filter-chip" data-analytics-range="${r}" aria-pressed="${r === data.range}">${
                r === 'all' ? 'All Time' : r.toUpperCase()
              }</button>`
          )
          .join('')}
      </div>
      <button type="button" id="refresh-analytics-btn" class="btn btn-surface btn-sm">Refresh Live Telemetry</button>
    </div>

    <div class="kpi-grid">
      <article class="kpi-card">
        <span class="kpi-label">Total Streams / Plays</span>
        <strong class="kpi-value">${k.totalPlays.toLocaleString()}</strong>
        <span class="kpi-sub">${fmtDelta(k.playsDeltaPct)} · ${k.completionRatePct}% completion</span>
      </article>

      <article class="kpi-card">
        <span class="kpi-label">Total Downloads</span>
        <strong class="kpi-value">${k.totalDownloads.toLocaleString()}</strong>
        <span class="kpi-sub">${fmtDelta(k.downloadsDeltaPct)} · Direct file saves</span>
      </article>

      <article class="kpi-card">
        <span class="kpi-label">Audience Reach</span>
        <strong class="kpi-value">${k.uniqueAudience.toLocaleString()}</strong>
        <span class="kpi-sub">${fmtDelta(k.audienceDeltaPct)} · Unique listeners</span>
      </article>

      <article class="kpi-card">
        <span class="kpi-label">Visit Frequency</span>
        <strong class="kpi-value">${k.avgVisitsPerVisitor}x</strong>
        <span class="kpi-sub">${k.returningRatePct}% returning fans · ${k.totalPageViews.toLocaleString()} views</span>
      </article>

      <article class="kpi-card">
        <span class="kpi-label">Home Screen Installs</span>
        <strong class="kpi-value">${k.pwaInstalls.toLocaleString()}</strong>
        <span class="kpi-sub">${k.pwaShortcutSharePct}% of visits open from shortcut</span>
      </article>

      <article class="kpi-card">
        <span class="kpi-label">Storefront &amp; Orders</span>
        <strong class="kpi-value">${fmtCurrency(k.reservedRevenueCents)}</strong>
        <span class="kpi-sub">${k.totalOrders} orders · ${k.addToCarts} cart adds</span>
      </article>
    </div>

    <div class="panel-card">
      <div class="panel-head">
        <h2>Daily Activity: Streams, Downloads &amp; Page Visits</h2>
        <span class="panel-hint">Includes live activity plus 30-day baseline telemetry</span>
      </div>
      ${renderDailySvgChart(data.dailySeries)}
    </div>

    <div class="charts-row">
      <div class="panel-card">
        <div class="panel-head">
          <h2>Audience Check-In Frequency</h2>
          <span class="panel-hint">How often people return</span>
        </div>
        ${renderBreakdownMeters(data.frequencyBuckets, '#e0b05c')}
      </div>

      <div class="panel-card">
        <div class="panel-head">
          <h2>App Shortcut vs Browser Visits</h2>
          <span class="panel-hint">Measuring home-screen retention</span>
        </div>
        ${renderBreakdownMeters(
          [
            { label: 'Home Screen Shortcut (PWA)', count: k.pwaSessions },
            { label: 'Standard Web Browser', count: k.browserSessions },
          ],
          '#4ade80'
        )}
      </div>

      <div class="panel-card">
        <div class="panel-head">
          <h2>Devices</h2>
          <span class="panel-hint">Unique audience by OS</span>
        </div>
        ${renderBreakdownMeters(data.deviceBreakdown, '#d8b46d')}
      </div>

      <div class="panel-card">
        <div class="panel-head">
          <h2>Traffic Sources</h2>
          <span class="panel-hint">Where listeners arrive from</span>
        </div>
        ${renderBreakdownMeters(data.referrerBreakdown, '#b7b0a2')}
      </div>
    </div>

    <div class="panel-card">
      <div class="panel-head">
        <h2>Music &amp; Video Performance</h2>
        <span class="panel-hint">Plays, finish rate, and download conversion per release</span>
      </div>
      <div tabindex="0" role="region" aria-labelledby="release-perf-caption" class="table-wrapper">
        <table class="data-table">
          <caption id="release-perf-caption">Release Streaming and Download Breakdown</caption>
          <thead>
            <tr>
              <th scope="col">Release</th>
              <th scope="col">Type</th>
              <th scope="col">Plays</th>
              <th scope="col">Completions</th>
              <th scope="col">Downloads</th>
              <th scope="col">Access</th>
            </tr>
          </thead>
          <tbody>
            ${data.releaseBreakdown
              .map(
                (r) => `
                  <tr>
                    <th scope="row">${esc(r.title)}</th>
                    <td data-label="Type">${r.kind === 'video' ? 'Video' : 'Audio'}</td>
                    <td data-label="Plays" class="mono-num">${r.plays}</td>
                    <td data-label="Completions" class="mono-num">${r.completions}</td>
                    <td data-label="Downloads" class="mono-num">${r.downloads}</td>
                    <td data-label="Access">${r.allow_download ? 'Free Download' : 'Stream / Store'}</td>
                  </tr>
                `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </div>

    <div class="charts-row">
      <div class="panel-card">
        <div class="panel-head">
          <h2>Retail Category Funnel</h2>
          <span class="panel-hint">Interest across all 5 storefront categories</span>
        </div>
        <div tabindex="0" role="region" aria-labelledby="merch-funnel-caption" class="table-wrapper">
          <table class="data-table">
            <caption id="merch-funnel-caption">Merch Store Views, Cart Adds, and Checkouts</caption>
            <thead>
              <tr>
                <th scope="col">Category</th>
                <th scope="col">Items</th>
                <th scope="col">Views</th>
                <th scope="col">Cart Adds</th>
                <th scope="col">Checkouts</th>
              </tr>
            </thead>
            <tbody>
              ${data.merchFunnel
                .map(
                  (m) => `
                    <tr>
                      <th scope="row">${esc(CATEGORY_LABELS[m.category] || m.category)}</th>
                      <td data-label="Items" class="mono-num">${m.productCount}</td>
                      <td data-label="Views" class="mono-num">${m.views}</td>
                      <td data-label="Cart Adds" class="mono-num">${m.cartAdds}</td>
                      <td data-label="Checkouts" class="mono-num">${m.checkouts}</td>
                    </tr>
                  `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="panel-card">
        <div class="panel-head">
          <h2>Recent Reservations &amp; Orders</h2>
          <span class="panel-hint">Captured while payment gateway is TBD</span>
        </div>
        <div tabindex="0" role="region" aria-labelledby="orders-ledger-caption" class="table-wrapper">
          <table class="data-table">
            <caption id="orders-ledger-caption">Studio Merch Order Ledger</caption>
            <thead>
              <tr>
                <th scope="col">Order ID</th>
                <th scope="col">Fan</th>
                <th scope="col">Total</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              ${data.recentOrders
                .map(
                  (o) => `
                    <tr>
                      <th scope="row" class="mono-num">${esc(o.id)}</th>
                      <td data-label="Fan">${esc(o.customer_name)}</td>
                      <td data-label="Total" class="mono-num">${fmtCurrency(o.subtotal_cents)}</td>
                      <td data-label="Status">${esc(o.status === 'reserved_pending_gateway' ? 'Reserved (Gateway TBD)' : o.status)}</td>
                    </tr>
                  `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  container.querySelectorAll('[data-analytics-range]').forEach((btn) => {
    btn.addEventListener('click', () => onRangeChange(btn.dataset.analyticsRange));
  });

  const refreshBtn = document.getElementById('refresh-analytics-btn');
  if (refreshBtn) {
    refreshBtn.addEventListener('click', () => onRangeChange(range));
  }

  const svg = document.getElementById('analytics-daily-svg');
  const readout = document.getElementById('chart-hover-readout');
  if (svg && readout) {
    svg.addEventListener('pointermove', (e) => {
      const hit = e.target.closest?.('.chart-hit');
      if (!hit) return;
      readout.textContent = `${hit.dataset.day}: ${hit.dataset.plays} plays · ${hit.dataset.downloads} downloads · ${hit.dataset.visits} visits (${hit.dataset.unique} unique)`;
    });
  }
}
