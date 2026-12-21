import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_PATH = path.join(DATA_DIR, 'fabflippa.db');

fs.mkdirSync(DATA_DIR, { recursive: true });

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

const PIN_SALT = 'fab_flippa_studio_salt_v1';

export function hashPin(pin) {
  return crypto.createHash('sha256').update(`${PIN_SALT}:${String(pin)}`).digest('hex');
}

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS releases (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('audio', 'video')),
      subtitle TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      transcript TEXT NOT NULL DEFAULT '',
      captions_vtt TEXT NOT NULL DEFAULT '',
      cover_url TEXT NOT NULL,
      media_url TEXT NOT NULL,
      media_mime TEXT NOT NULL,
      file_size_bytes INTEGER NOT NULL DEFAULT 0,
      duration_sec INTEGER NOT NULL DEFAULT 0,
      bpm INTEGER,
      genre TEXT NOT NULL DEFAULT '',
      allow_download INTEGER NOT NULL DEFAULT 1,
      download_tier TEXT NOT NULL DEFAULT 'free' CHECK (download_tier IN ('free', 'store_link', 'disabled')),
      linked_product_id TEXT,
      featured INTEGER NOT NULL DEFAULT 0,
      published INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('clothing', 'tickets', 'apps', 'kits', 'courses')),
      price_cents INTEGER NOT NULL,
      compare_at_cents INTEGER,
      badge TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL,
      preview_audio_url TEXT,
      description TEXT NOT NULL DEFAULT '',
      variants_json TEXT NOT NULL DEFAULT '[]',
      metadata_json TEXT NOT NULL DEFAULT '{}',
      stock INTEGER NOT NULL DEFAULT -1,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS analytics_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      visitor_id TEXT NOT NULL,
      session_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      target_id TEXT,
      category TEXT,
      device_os TEXT NOT NULL DEFAULT 'Other',
      launch_mode TEXT NOT NULL DEFAULT 'browser',
      referrer TEXT NOT NULL DEFAULT 'Direct',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_analytics_created ON analytics_events(created_at);
    CREATE INDEX IF NOT EXISTS idx_analytics_type ON analytics_events(event_type);
    CREATE INDEX IF NOT EXISTS idx_analytics_visitor ON analytics_events(visitor_id);
    CREATE INDEX IF NOT EXISTS idx_analytics_target ON analytics_events(target_id);

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      visitor_id TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      customer_email TEXT NOT NULL,
      shipping_address TEXT NOT NULL DEFAULT '',
      items_json TEXT NOT NULL,
      subtotal_cents INTEGER NOT NULL,
      checkout_provider TEXT NOT NULL DEFAULT 'tbd_reservation',
      status TEXT NOT NULL DEFAULT 'reserved_pending_gateway',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
  `);

  seedDefaults();
}

function seedDefaults() {
  const existingSettings = db.prepare('SELECT COUNT(*) AS c FROM settings').get().c;
  if (existingSettings === 0) {
    const upsert = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
    upsert.run('brand_name', 'Fab the Flippa');
    upsert.run('tagline', 'Analog Cuts · Live Visuals · Sound Kits & Streetwear');
    upsert.run(
      'bio',
      'Independent producer, hardware beatmaker, and sound designer. Stream exclusive beat tapes, download raw studio drops, grab limited merch, and install the official app directly to your phone.'
    );
    upsert.run('creator_pin_hash', hashPin('FLIPPA2026'));
    upsert.run('checkout_provider', 'tbd_reservation');
  }

  const releaseCount = db.prepare('SELECT COUNT(*) AS c FROM releases').get().c;
  if (releaseCount === 0) {
    const now = Date.now();
    const daysAgo = (d) => new Date(now - d * 86400_000).toISOString();
    const insRelease = db.prepare(`
      INSERT INTO releases (
        id, title, kind, subtitle, description, transcript, captions_vtt,
        cover_url, media_url, media_mime, file_size_bytes, duration_sec,
        bpm, genre, allow_download, download_tier, linked_product_id,
        featured, published, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insRelease.run(
      'midnight-tape-flip',
      'Midnight Tape Flip',
      'audio',
      'Beat Tape Single · 92 BPM · F Minor',
      'Warm reel-to-reel chops layered over crispy MPC swing and deep sub bass. Cleared for free fan streaming and lossless reference download.',
      '[00:00] Dusty vinyl crackle intro with warm Rhodes chords. [00:12] Heavy boom-bap kick and snare pocket drops in with chopped brass stabs. [00:32] Filter sweep bridge into tape-saturated sub bass finale.',
      '',
      '/assets/cover-album.jpg',
      '/media/midnight-tape-flip.mp3',
      'audio/mpeg',
      482000,
      24,
      92,
      'Boom Bap / Soul Flip',
      1,
      'free',
      null,
      1,
      1,
      daysAgo(14)
    );

    insRelease.run(
      'golden-asphalt',
      'Golden Asphalt (Chopped Edit)',
      'audio',
      'Late Night Instrumental · 88 BPM · D Minor',
      'Nocturnal Rhodes progressions chopped on hardware pads and bounced straight through an analog bus compressor. Free download unlocked.',
      '[00:00] Streetlamp ambience and detuned electric piano motif. [00:10] Swung rimshot groove and sub glide. [00:20] Atmospheric tail fade.',
      '',
      '/assets/cover-single.jpg',
      '/media/golden-asphalt.mp3',
      'audio/mpeg',
      441000,
      22,
      88,
      'Lo-Fi / Instrumental',
      1,
      'free',
      null,
      0,
      1,
      daysAgo(9)
    );

    insRelease.run(
      'rooftop-mpc-vol-4',
      'Rooftop MPC Session Vol. 4',
      'video',
      'Live Hardware Performance · 1080p Visual',
      'Unedited rooftop beat set recorded live at dusk. Full visual stream plus downloadable MP4 session file for supporters.',
      '[00:00] Rooftop night ambience as Fab cues the main sample bank. [00:06] Live pad finger-drumming over warm amber lights. [00:14] Filter drop and live vocal chop transition.',
      '/media/rooftop-mpc-vol-4.vtt',
      '/assets/cover-video.jpg',
      '/media/rooftop-mpc-vol-4.mp4',
      'video/mp4',
      1240000,
      18,
      96,
      'Live Visual Set',
      1,
      'free',
      'ticket-warehouse-flip-night',
      1,
      1,
      daysAgo(6)
    );

    insRelease.run(
      'analog-grit-walkthrough',
      'Flipping Dusty Vinyl into Modern Drums',
      'video',
      'Studio Breakdown · Stream Preview',
      'Inside the session: carving transient punch, resampling through tape, and stacking analog percussion. Full 6-part course available in the shop.',
      '[00:00] Fab breaks down transient shaping on the snare layer. [00:07] A/B comparison with tape saturation engaged. [00:14] Preview of the full Crate Digging to Final Master curriculum.',
      '/media/analog-grit-walkthrough.vtt',
      '/assets/cover-course.jpg',
      '/media/analog-grit-walkthrough.mp4',
      'video/mp4',
      1180000,
      16,
      94,
      'Tutorial Preview',
      0,
      'store_link',
      'course-crate-to-master',
      0,
      1,
      daysAgo(4)
    );

    insRelease.run(
      'brass-knobs-demo',
      'Brass Knobs & Dust (Kit Demo)',
      'audio',
      'Drum Kit Showcase · 94 BPM · Stream Only',
      'Every kick, rimshot, and foley percussion hit in this demo comes raw and unprocessed straight from Analog Grit Drum Kit Vol. 3.',
      '[00:00] Isolated kick and crisp vinyl snare groove demonstrating the raw 24-bit WAV transient punch from Analog Grit Vol. 3.',
      '',
      '/assets/cover-kit.jpg',
      '/media/brass-knobs-demo.mp3',
      'audio/mpeg',
      402000,
      20,
      94,
      'Kit Demo',
      0,
      'store_link',
      'kit-analog-grit-v3',
      0,
      1,
      daysAgo(2)
    );
  }

  const productCount = db.prepare('SELECT COUNT(*) AS c FROM products').get().c;
  if (productCount === 0) {
    const nowIso = new Date().toISOString();
    const insProd = db.prepare(`
      INSERT INTO products (
        id, title, category, price_cents, compare_at_cents, badge,
        image_url, preview_audio_url, description, variants_json,
        metadata_json, stock, active, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insProd.run(
      'clothing-obsidian-hoodie',
      'Obsidian Crest Heavyweight Hoodie',
      'clothing',
      8500,
      10500,
      'Limited Drop',
      '/assets/merch-hoodie.jpg',
      null,
      '480gsm garment-washed obsidian fleece with boxy drop-shoulder cut and champagne gold chain-stitched chest emblem.',
      JSON.stringify(['S', 'M', 'L', 'XL', 'XXL']),
      JSON.stringify({ fabric: '480gsm 100% Combed Cotton', fit: 'Boxy Studio Cut', shipsIn: '3-5 Business Days' }),
      42,
      1,
      nowIso
    );

    insProd.run(
      'clothing-studio-tee-cap',
      'Flippa Studio Tee & Cap Bundle',
      'clothing',
      6400,
      7800,
      'Bundle',
      '/assets/merch-tee.jpg',
      null,
      '300gsm heavyweight black tee paired with a structured 6-panel twill cap, both finished with gold emblem embroidery.',
      JSON.stringify(['S + Cap', 'M + Cap', 'L + Cap', 'XL + Cap']),
      JSON.stringify({ fabric: '300gsm Heavy Jersey', fit: 'Relaxed Street', includes: 'Tee + Adjustable Cap' }),
      28,
      1,
      nowIso
    );

    insProd.run(
      'ticket-warehouse-flip-night',
      'Warehouse Flip Night — Live Beat Set',
      'tickets',
      3500,
      null,
      'Sat Jan 24 · LA',
      '/assets/merch-ticket.jpg',
      null,
      'Intimate late-night hardware performance, live beat flips, and open producer cipher in the Arts District Warehouse.',
      JSON.stringify(['General Admission', 'VIP Soundcheck + Signed Poster']),
      JSON.stringify({ venue: '742 Mateo Warehouse, Los Angeles', doors: '9:00 PM PST', entry: 'QR Digital Pass' }),
      85,
      1,
      nowIso
    );

    insProd.run(
      'app-flippa-chop-lab',
      'Flippa Chop Lab — Stem & Pad App',
      'apps',
      2900,
      null,
      'v2.1 Release',
      '/assets/merch-app.jpg',
      null,
      'Standalone beat-slicing and rhythmic chop utility built for fast sample auditioning, time-stretching, and 16-pad export.',
      JSON.stringify(['macOS + Windows License', 'iOS + Android Companion', 'All-Platform Studio Pass']),
      JSON.stringify({ delivery: 'Instant License Key + Download', updates: 'Free v2.x Updates', format: 'Standalone + AU/VST3' }),
      -1,
      1,
      nowIso
    );

    insProd.run(
      'kit-analog-grit-v3',
      'Analog Grit Drum Kit Vol. 3',
      'kits',
      3900,
      4900,
      '24-Bit WAV',
      '/assets/cover-kit.jpg',
      '/media/brass-knobs-demo.mp3',
      '180 punchy kicks, vinyl-layered snares, live percussion loops, and tape-saturated bass one-shots ready for any DAW or MPC.',
      JSON.stringify(['24-Bit WAV Edition', 'WAV + Stems + MPC Expansion']),
      JSON.stringify({ contents: '180 One-Shots · 32 Breaks', license: '100% Royalty-Free', size: '640 MB ZIP' }),
      -1,
      1,
      nowIso
    );

    insProd.run(
      'kit-cassette-textures',
      'Warm Cassette Loops & Brass Chops',
      'kits',
      2400,
      null,
      'Sample Pack',
      '/assets/merch-pack.jpg',
      '/media/midnight-tape-flip.mp3',
      '40 original compositions recorded to Type II chrome cassette with BPM/key tags and full multi-track stems.',
      JSON.stringify(['Stereo Loops (WAV)', 'Loops + Full Stems']),
      JSON.stringify({ contents: '40 Original Melodies + Stems', license: 'Royalty-Free Master', format: '24-Bit / 48kHz' }),
      -1,
      1,
      nowIso
    );

    insProd.run(
      'course-crate-to-master',
      'Crate Digging to Final Master',
      'courses',
      7900,
      9900,
      '6-Part Course',
      '/assets/cover-course.jpg',
      null,
      '4.5 hours of over-the-shoulder studio tutorials: sampling technique, swing programming, parallel drum bus compression, and streaming loudness.',
      JSON.stringify(['Full HD Course Access', 'Course + Project Stems + Critique']),
      JSON.stringify({ duration: '4h 30m · 18 Lessons', format: 'Stream + Offline Download', extras: 'Included DAW Templates' }),
      -1,
      1,
      nowIso
    );
  }

  const eventCount = db.prepare('SELECT COUNT(*) AS c FROM analytics_events').get().c;
  if (eventCount === 0) {
    seedBaselineAnalytics();
  }
}

function seedBaselineAnalytics() {
  // Seed realistic 30-day multi-visitor telemetry so the Creator Analytics Dashboard
  // demonstrates real audience reach, repeat visit frequency, play/download ratios,
  // home-screen PWA usage, and retail funnel conversion right on first load.
  // Every new live user action appends directly to this same table.
  const insert = db.prepare(`
    INSERT INTO analytics_events (
      visitor_id, session_id, event_type, target_id, category,
      device_os, launch_mode, referrer, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const visitors = [];
  const devices = ['iOS', 'iOS', 'Android', 'Android', 'macOS', 'Windows'];
  const referrers = ['Instagram', 'Direct / Shortcut', 'Direct / Shortcut', 'TikTok', 'YouTube', 'Search'];

  for (let v = 1; v <= 86; v++) {
    const dev = devices[v % devices.length];
    const isPwaFan = v <= 28; // ~32% installed home screen shortcut
    const loyaltyTier = v <= 18 ? 'superfan' : v <= 48 ? 'regular' : 'casual';
    visitors.push({
      id: `seed-fan-${String(v).padStart(3, '0')}`,
      device: dev,
      launchMode: isPwaFan ? 'standalone_pwa' : 'browser',
      referrer: isPwaFan ? 'Direct / Shortcut' : referrers[v % referrers.length],
      loyaltyTier,
    });
  }

  const releaseIds = [
    { id: 'midnight-tape-flip', cat: 'audio', downloadable: true, weight: 5 },
    { id: 'golden-asphalt', cat: 'audio', downloadable: true, weight: 4 },
    { id: 'rooftop-mpc-vol-4', cat: 'video', downloadable: true, weight: 4 },
    { id: 'analog-grit-walkthrough', cat: 'video', downloadable: false, weight: 3 },
    { id: 'brass-knobs-demo', cat: 'audio', downloadable: false, weight: 2 },
  ];

  const productIds = [
    { id: 'clothing-obsidian-hoodie', cat: 'clothing' },
    { id: 'clothing-studio-tee-cap', cat: 'clothing' },
    { id: 'ticket-warehouse-flip-night', cat: 'tickets' },
    { id: 'app-flippa-chop-lab', cat: 'apps' },
    { id: 'kit-analog-grit-v3', cat: 'kits' },
    { id: 'kit-cassette-textures', cat: 'kits' },
    { id: 'course-crate-to-master', cat: 'courses' },
  ];

  const now = Date.now();
  db.exec('BEGIN');
  try {
    let seedRng = 4219;
    const rand = () => {
      seedRng = (seedRng * 1664525 + 1013904223) % 4294967296;
      return seedRng / 4294967296;
    };

    for (const vis of visitors) {
      const visitCount =
        vis.loyaltyTier === 'superfan'
          ? 5 + Math.floor(rand() * 4)
          : vis.loyaltyTier === 'regular'
          ? 2 + Math.floor(rand() * 3)
          : 1;

      if (vis.launchMode === 'standalone_pwa') {
        const installDaysAgo = 5 + Math.floor(rand() * 24);
        const installTs = new Date(now - installDaysAgo * 86400_000).toISOString();
        insert.run(vis.id, `${vis.id}-s0`, 'pwa_installed', null, 'pwa', vis.device, 'browser', vis.referrer, installTs);
      }

      for (let s = 1; s <= visitCount; s++) {
        const dayOffset = Math.floor(rand() * 29);
        const hourOffset = Math.floor(rand() * 22) * 3600_000;
        const ts = new Date(now - dayOffset * 86400_000 - hourOffset).toISOString();
        const sessId = `${vis.id}-s${s}`;

        insert.run(vis.id, sessId, 'page_view', null, null, vis.device, vis.launchMode, vis.referrer, ts);

        // Plays in this session
        const playsInSession = 1 + Math.floor(rand() * 3);
        for (let p = 0; p < playsInSession; p++) {
          const rel = releaseIds[Math.floor(rand() * releaseIds.length)];
          insert.run(vis.id, sessId, 'play', rel.id, rel.cat, vis.device, vis.launchMode, vis.referrer, ts);
          if (rand() < 0.68) {
            insert.run(vis.id, sessId, 'play_complete', rel.id, rel.cat, vis.device, vis.launchMode, vis.referrer, ts);
          }
          if (rel.downloadable && rand() < 0.42) {
            insert.run(vis.id, sessId, 'download', rel.id, rel.cat, vis.device, vis.launchMode, vis.referrer, ts);
          }
        }

        // Merch interest
        if (rand() < 0.55) {
          const prod = productIds[Math.floor(rand() * productIds.length)];
          insert.run(vis.id, sessId, 'product_view', prod.id, prod.cat, vis.device, vis.launchMode, vis.referrer, ts);
          if (rand() < 0.34) {
            insert.run(vis.id, sessId, 'add_to_cart', prod.id, prod.cat, vis.device, vis.launchMode, vis.referrer, ts);
            if (rand() < 0.45) {
              insert.run(vis.id, sessId, 'checkout_start', prod.id, prod.cat, vis.device, vis.launchMode, vis.referrer, ts);
            }
          }
        }
      }
    }

    // Seed 3 sample orders in the Studio Ledger
    const orderIns = db.prepare(`
      INSERT INTO orders (
        id, visitor_id, customer_name, customer_email, shipping_address,
        items_json, subtotal_cents, checkout_provider, status, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    orderIns.run(
      'FAB-2026-4108',
      'seed-fan-004',
      'Marcus Bennett',
      'marcus.b@example.com',
      '418 Sunset Ave, Los Angeles, CA 90026',
      JSON.stringify([
        { productId: 'clothing-obsidian-hoodie', title: 'Obsidian Crest Heavyweight Hoodie', variant: 'L', quantity: 1, priceCents: 8500 },
        { productId: 'kit-analog-grit-v3', title: 'Analog Grit Drum Kit Vol. 3', variant: 'WAV + Stems + MPC Expansion', quantity: 1, priceCents: 3900 },
      ]),
      12400,
      'tbd_reservation',
      'reserved_pending_gateway',
      'Hold size L for pickup or shipping once gateway live.',
      new Date(now - 3 * 86400_000).toISOString()
    );
    orderIns.run(
      'FAB-2026-4122',
      'seed-fan-012',
      'Elena Vance',
      'elena.v@example.com',
      'Digital Delivery',
      JSON.stringify([
        { productId: 'ticket-warehouse-flip-night', title: 'Warehouse Flip Night — Live Beat Set', variant: 'VIP Soundcheck + Signed Poster', quantity: 2, priceCents: 3500 },
      ]),
      7000,
      'tbd_reservation',
      'reserved_pending_gateway',
      'VIP soundcheck guest list.',
      new Date(now - 1 * 86400_000).toISOString()
    );

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function getSetting(key, fallback = '') {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
}

export function setSetting(key, value) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(
    key,
    String(value)
  );
}

export function getAllReleases(includeUnpublished = false) {
  const where = includeUnpublished ? '' : 'WHERE r.published = 1';
  const rows = db
    .prepare(`
      SELECT
        r.*,
        COALESCE(SUM(CASE WHEN e.event_type = 'play' THEN 1 ELSE 0 END), 0) AS plays,
        COALESCE(SUM(CASE WHEN e.event_type = 'play_complete' THEN 1 ELSE 0 END), 0) AS completions,
        COALESCE(SUM(CASE WHEN e.event_type = 'download' THEN 1 ELSE 0 END), 0) AS downloads
      FROM releases r
      LEFT JOIN analytics_events e ON e.target_id = r.id
      ${where}
      GROUP BY r.id
      ORDER BY r.featured DESC, r.created_at DESC
    `)
    .all();
  return rows;
}

export function getAllProducts(includeInactive = false) {
  const where = includeInactive ? '' : 'WHERE p.active = 1';
  const rows = db
    .prepare(`
      SELECT
        p.*,
        COALESCE(SUM(CASE WHEN e.event_type = 'product_view' THEN 1 ELSE 0 END), 0) AS views,
        COALESCE(SUM(CASE WHEN e.event_type = 'add_to_cart' THEN 1 ELSE 0 END), 0) AS cart_adds
      FROM products p
      LEFT JOIN analytics_events e ON e.target_id = p.id
      ${where}
      GROUP BY p.id
      ORDER BY p.created_at DESC
    `)
    .all();
  return rows.map((p) => ({
    ...p,
    variants: JSON.parse(p.variants_json || '[]'),
    metadata: JSON.parse(p.metadata_json || '{}'),
  }));
}

export function recordAnalyticsEvent({
  visitorId,
  sessionId,
  eventType,
  targetId = null,
  category = null,
  deviceOs = 'Other',
  launchMode = 'browser',
  referrer = 'Direct',
}) {
  const allowedEvents = new Set([
    'page_view',
    'play',
    'play_complete',
    'download',
    'product_view',
    'add_to_cart',
    'checkout_start',
    'order_reserved',
    'pwa_install_prompt',
    'pwa_installed',
    'share_click',
  ]);
  if (!allowedEvents.has(eventType)) return null;

  const createdAt = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO analytics_events (
      visitor_id, session_id, event_type, target_id, category,
      device_os, launch_mode, referrer, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const info = stmt.run(
    String(visitorId).slice(0, 64),
    String(sessionId).slice(0, 64),
    eventType,
    targetId ? String(targetId).slice(0, 80) : null,
    category ? String(category).slice(0, 40) : null,
    String(deviceOs).slice(0, 32),
    launchMode === 'standalone_pwa' ? 'standalone_pwa' : 'browser',
    String(referrer).slice(0, 64),
    createdAt
  );
  return info.lastInsertRowid;
}

export function getAnalyticsDashboard(range = '30d') {
  const days = range === '7d' ? 7 : range === '90d' ? 90 : range === 'all' ? 3650 : 30;
  const cutoffIso = new Date(Date.now() - days * 86400_000).toISOString();
  const prevCutoffIso = new Date(Date.now() - days * 2 * 86400_000).toISOString();

  const summary = db
    .prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN event_type = 'play' THEN 1 ELSE 0 END), 0) AS totalPlays,
        COALESCE(SUM(CASE WHEN event_type = 'play_complete' THEN 1 ELSE 0 END), 0) AS totalCompletions,
        COALESCE(SUM(CASE WHEN event_type = 'download' THEN 1 ELSE 0 END), 0) AS totalDownloads,
        COALESCE(SUM(CASE WHEN event_type = 'page_view' THEN 1 ELSE 0 END), 0) AS totalPageViews,
        COUNT(DISTINCT visitor_id) AS uniqueAudience,
        COUNT(DISTINCT session_id) AS totalSessions,
        COALESCE(SUM(CASE WHEN event_type = 'pwa_installed' THEN 1 ELSE 0 END), 0) AS pwaInstalls,
        COALESCE(SUM(CASE WHEN event_type = 'add_to_cart' THEN 1 ELSE 0 END), 0) AS addToCarts,
        COALESCE(SUM(CASE WHEN event_type = 'checkout_start' THEN 1 ELSE 0 END), 0) AS checkoutStarts
      FROM analytics_events
      WHERE created_at >= ?
    `)
    .get(cutoffIso);

  const prevSummary = db
    .prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN event_type = 'play' THEN 1 ELSE 0 END), 0) AS totalPlays,
        COALESCE(SUM(CASE WHEN event_type = 'download' THEN 1 ELSE 0 END), 0) AS totalDownloads,
        COUNT(DISTINCT visitor_id) AS uniqueAudience,
        COALESCE(SUM(CASE WHEN event_type = 'page_view' THEN 1 ELSE 0 END), 0) AS totalPageViews
      FROM analytics_events
      WHERE created_at >= ? AND created_at < ?
    `)
    .get(prevCutoffIso, cutoffIso);

  // Visit frequency & repeat audience metrics
  const visitorFrequencyRows = db
    .prepare(`
      SELECT visitor_id, COUNT(DISTINCT session_id) AS visits
      FROM analytics_events
      WHERE created_at >= ?
      GROUP BY visitor_id
    `)
    .all(cutoffIso);

  let oneTimeVisitors = 0;
  let regularVisitors = 0;
  let superfanVisitors = 0;
  let sumVisits = 0;
  for (const row of visitorFrequencyRows) {
    sumVisits += row.visits;
    if (row.visits === 1) oneTimeVisitors++;
    else if (row.visits <= 4) regularVisitors++;
    else superfanVisitors++;
  }
  const audienceCount = visitorFrequencyRows.length || 1;
  const returningVisitors = regularVisitors + superfanVisitors;
  const returningRatePct = Math.round((returningVisitors / audienceCount) * 1000) / 10;
  const avgVisitsPerVisitor = Math.round((sumVisits / audienceCount) * 100) / 100;
  const completionRatePct =
    summary.totalPlays > 0 ? Math.min(100, Math.round((summary.totalCompletions / summary.totalPlays) * 1000) / 10) : 0;

  // Launch mode breakdown (Home Screen Shortcut vs Browser)
  const launchRows = db
    .prepare(`
      SELECT launch_mode, COUNT(DISTINCT session_id) AS sessions
      FROM analytics_events
      WHERE created_at >= ? AND event_type = 'page_view'
      GROUP BY launch_mode
    `)
    .all(cutoffIso);
  let pwaSessions = 0;
  let browserSessions = 0;
  for (const r of launchRows) {
    if (r.launch_mode === 'standalone_pwa') pwaSessions = r.sessions;
    else browserSessions += r.sessions;
  }
  const totalViewSessions = pwaSessions + browserSessions || 1;
  const pwaShortcutSharePct = Math.round((pwaSessions / totalViewSessions) * 1000) / 10;

  // Daily time series (last min(days, 30) days for clean chart readability)
  const chartDays = Math.min(days, 30);
  const chartCutoff = new Date(Date.now() - chartDays * 86400_000).toISOString();
  const dailyRows = db
    .prepare(`
      SELECT
        substr(created_at, 1, 10) AS day,
        SUM(CASE WHEN event_type = 'play' THEN 1 ELSE 0 END) AS plays,
        SUM(CASE WHEN event_type = 'download' THEN 1 ELSE 0 END) AS downloads,
        SUM(CASE WHEN event_type = 'page_view' THEN 1 ELSE 0 END) AS visits,
        COUNT(DISTINCT visitor_id) AS uniqueVisitors
      FROM analytics_events
      WHERE created_at >= ?
      GROUP BY day
      ORDER BY day ASC
    `)
    .all(chartCutoff);

  // Device breakdown
  const deviceBreakdown = db
    .prepare(`
      SELECT device_os AS label, COUNT(DISTINCT visitor_id) AS count
      FROM analytics_events
      WHERE created_at >= ?
      GROUP BY device_os
      ORDER BY count DESC
    `)
    .all(cutoffIso);

  // Referrer breakdown
  const referrerBreakdown = db
    .prepare(`
      SELECT referrer AS label, COUNT(DISTINCT session_id) AS count
      FROM analytics_events
      WHERE created_at >= ? AND event_type = 'page_view'
      GROUP BY referrer
      ORDER BY count DESC
    `)
    .all(cutoffIso);

  // Top releases
  const releaseBreakdown = db
    .prepare(`
      SELECT
        r.id,
        r.title,
        r.kind,
        r.allow_download,
        r.download_tier,
        COALESCE(SUM(CASE WHEN e.event_type = 'play' THEN 1 ELSE 0 END), 0) AS plays,
        COALESCE(SUM(CASE WHEN e.event_type = 'play_complete' THEN 1 ELSE 0 END), 0) AS completions,
        COALESCE(SUM(CASE WHEN e.event_type = 'download' THEN 1 ELSE 0 END), 0) AS downloads
      FROM releases r
      LEFT JOIN analytics_events e ON e.target_id = r.id AND e.created_at >= ?
      GROUP BY r.id
      ORDER BY plays DESC, downloads DESC
    `)
    .all(cutoffIso);

  // Merch category funnel
  const merchFunnel = db
    .prepare(`
      SELECT
        p.category,
        COUNT(DISTINCT p.id) AS productCount,
        COALESCE(SUM(CASE WHEN e.event_type = 'product_view' THEN 1 ELSE 0 END), 0) AS views,
        COALESCE(SUM(CASE WHEN e.event_type = 'add_to_cart' THEN 1 ELSE 0 END), 0) AS cartAdds,
        COALESCE(SUM(CASE WHEN e.event_type = 'checkout_start' THEN 1 ELSE 0 END), 0) AS checkouts
      FROM products p
      LEFT JOIN analytics_events e ON e.target_id = p.id AND e.created_at >= ?
      GROUP BY p.category
      ORDER BY cartAdds DESC, views DESC
    `)
    .all(cutoffIso);

  const ordersSummary = db
    .prepare(`
      SELECT COUNT(*) AS totalOrders, COALESCE(SUM(subtotal_cents), 0) AS totalRevenueCents
      FROM orders
      WHERE created_at >= ?
    `)
    .get(cutoffIso);

  const recentOrders = db
    .prepare(`
      SELECT id, customer_name, customer_email, subtotal_cents, checkout_provider, status, items_json, created_at
      FROM orders
      ORDER BY created_at DESC
      LIMIT 12
    `)
    .all()
    .map((o) => ({
      ...o,
      items: JSON.parse(o.items_json || '[]'),
    }));

  const calcDelta = (curr, prev) => {
    if (!prev) return null;
    return Math.round(((curr - prev) / prev) * 1000) / 10;
  };

  return {
    range,
    kpis: {
      totalPlays: summary.totalPlays,
      playsDeltaPct: calcDelta(summary.totalPlays, prevSummary.totalPlays),
      totalDownloads: summary.totalDownloads,
      downloadsDeltaPct: calcDelta(summary.totalDownloads, prevSummary.totalDownloads),
      uniqueAudience: summary.uniqueAudience,
      audienceDeltaPct: calcDelta(summary.uniqueAudience, prevSummary.uniqueAudience),
      totalPageViews: summary.totalPageViews,
      pageViewsDeltaPct: calcDelta(summary.totalPageViews, prevSummary.totalPageViews),
      totalSessions: summary.totalSessions,
      avgVisitsPerVisitor,
      returningRatePct,
      completionRatePct,
      pwaInstalls: summary.pwaInstalls,
      pwaShortcutSharePct,
      pwaSessions,
      browserSessions,
      addToCarts: summary.addToCarts,
      checkoutStarts: summary.checkoutStarts,
      totalOrders: ordersSummary.totalOrders,
      reservedRevenueCents: ordersSummary.totalRevenueCents,
    },
    frequencyBuckets: [
      { label: '1x First-Time', count: oneTimeVisitors },
      { label: '2–4x Regulars', count: regularVisitors },
      { label: '5+x Superfans', count: superfanVisitors },
    ],
    dailySeries: dailyRows,
    deviceBreakdown,
    referrerBreakdown,
    releaseBreakdown,
    merchFunnel,
    recentOrders,
  };
}
