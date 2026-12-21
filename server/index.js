import express from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  db,
  initDatabase,
  hashPin,
  getSetting,
  setSetting,
  getAllReleases,
  getAllProducts,
  recordAnalyticsEvent,
  getAnalyticsDashboard,
} from './db.js';
import { CHECKOUT_PROVIDERS, createCheckoutSession } from './checkout-provider.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.join(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const STORAGE_MEDIA_DIR = path.join(ROOT_DIR, 'storage', 'media');
const STORAGE_MERCH_DIR = path.join(ROOT_DIR, 'storage', 'merch');
const SECRET_FILE = path.join(ROOT_DIR, 'data', '.session_secret');

fs.mkdirSync(STORAGE_MEDIA_DIR, { recursive: true });
fs.mkdirSync(STORAGE_MERCH_DIR, { recursive: true });

initDatabase();

function getSessionSecret() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  if (fs.existsSync(SECRET_FILE)) {
    return fs.readFileSync(SECRET_FILE, 'utf8').trim();
  }
  const secret = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(SECRET_FILE, secret, { mode: 0o600 });
  return secret;
}

const SESSION_SECRET = getSessionSecret();

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const map = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = decodeURIComponent(part.slice(idx + 1).trim());
    map[k] = v;
  }
  return map;
}

function signSessionToken(payload) {
  const json = JSON.stringify(payload);
  const b64 = Buffer.from(json, 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(b64).digest('base64url');
  return `${b64}.${sig}`;
}

function verifySessionToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [b64, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(b64).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8'));
    if (payload.exp && Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

function isCreatorAuthenticated(req) {
  const cookies = parseCookies(req);
  const session = verifySessionToken(cookies.fab_studio_session);
  return Boolean(session && session.role === 'creator');
}

function requireCreator(req, res, next) {
  if (!isCreatorAuthenticated(req)) {
    return res.status(401).json({ error: 'Creator Studio sign-in required.' });
  }
  next();
}

function slugify(str) {
  return String(str || 'drop')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'drop';
}

const MIME_BY_EXT = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.flac': 'audio/flac',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.vtt': 'text/vtt; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    if (file.fieldname === 'mediaFile' || file.fieldname === 'previewAudioFile') {
      cb(null, STORAGE_MEDIA_DIR);
    } else {
      cb(null, STORAGE_MERCH_DIR);
    }
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.bin';
    const base = slugify(path.basename(file.originalname || 'upload', ext));
    const unique = `${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    cb(null, `${base}-${unique}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 250 * 1024 * 1024 },
});

const app = express();
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.on('finish', () => {
    console.log(`[HTTP] ${req.method} ${req.originalUrl} -> ${res.statusCode}`);
  });
  next();
});
app.use(express.json({ limit: '2mb' }));

// Ensure proper PWA manifest MIME type & service worker freshness
app.get('/manifest.webmanifest', (req, res) => {
  res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(PUBLIC_DIR, 'manifest.webmanifest'));
});

app.get('/sw.js', (req, res) => {
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Service-Worker-Allowed', '/');
  res.sendFile(path.join(PUBLIC_DIR, 'sw.js'));
});

// Serve uploaded & seeded images safely
app.use('/uploads/merch', express.static(STORAGE_MERCH_DIR, { maxAge: '7d' }));

// HTTP Range-capable media streaming for audio, video, and WebVTT captions
app.get('/media/:filename', (req, res) => {
  const safeName = path.basename(req.params.filename);
  const filePath = path.join(STORAGE_MEDIA_DIR, safeName);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Media file not found' });
  }

  const stat = fs.statSync(filePath);
  const ext = path.extname(safeName).toLowerCase();
  const contentType = MIME_BY_EXT[ext] || 'application/octet-stream';
  const fileSize = stat.size;
  const range = req.headers.range;

  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'public, max-age=3600');

  if (range) {
    const match = range.match(/bytes=(\d*)-(\d*)/);
    if (!match) {
      return res.status(416).set('Content-Range', `bytes */${fileSize}`).end();
    }
    const start = match[1] ? parseInt(match[1], 10) : 0;
    const end = match[2] ? Math.min(parseInt(match[2], 10), fileSize - 1) : fileSize - 1;
    if (start >= fileSize || start > end) {
      return res.status(416).set('Content-Range', `bytes */${fileSize}`).end();
    }
    const chunkSize = end - start + 1;
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Content-Length': chunkSize,
      'Content-Type': contentType,
    });
    fs.createReadStream(filePath, { start, end }).pipe(res);
  } else {
    res.writeHead(200, {
      'Content-Length': fileSize,
      'Content-Type': contentType,
    });
    fs.createReadStream(filePath).pipe(res);
  }
});

// Download endpoint with Content-Disposition + server-side analytics tracking
app.get('/api/releases/:id/download', (req, res) => {
  const release = db.prepare('SELECT * FROM releases WHERE id = ?').get(req.params.id);
  if (!release) {
    return res.status(404).json({ error: 'Release not found' });
  }
  if (!release.allow_download || release.download_tier !== 'free') {
    return res.status(403).json({
      error: 'Download is gated to store bundle.',
      linkedProductId: release.linked_product_id,
    });
  }

  const filename = path.basename(release.media_url);
  const filePath = path.join(STORAGE_MEDIA_DIR, filename);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Media asset missing on disk' });
  }

  const cookies = parseCookies(req);
  const visitorId = req.query.vid || cookies.fab_vid || `dl-${crypto.randomBytes(6).toString('hex')}`;
  const sessionId = req.query.sid || `${visitorId}-dl`;
  const deviceOs = req.query.os || 'Other';
  const launchMode = req.query.mode || 'browser';
  const referrer = req.query.ref || 'Direct / Shortcut';

  recordAnalyticsEvent({
    visitorId,
    sessionId,
    eventType: 'download',
    targetId: release.id,
    category: release.kind,
    deviceOs,
    launchMode,
    referrer,
  });

  const ext = path.extname(filename);
  const cleanTitle = slugify(release.title) + ext;
  res.download(filePath, cleanTitle);
});

// Public catalog & settings
app.get('/api/bootstrap', (req, res) => {
  const isCreator = isCreatorAuthenticated(req);
  const checkoutProviderId = getSetting('checkout_provider', 'tbd_reservation');
  res.json({
    brand: {
      name: getSetting('brand_name', 'Fab the Flippa'),
      tagline: getSetting('tagline', 'Analog Cuts · Live Visuals · Sound Kits & Streetwear'),
      bio: getSetting('bio', ''),
      checkoutProvider: CHECKOUT_PROVIDERS[checkoutProviderId] || CHECKOUT_PROVIDERS.tbd_reservation,
      availableCheckoutProviders: Object.values(CHECKOUT_PROVIDERS),
    },
    isCreator,
    releases: getAllReleases(isCreator),
    products: getAllProducts(isCreator),
  });
});

// Creator Authentication
app.get('/api/auth/status', (req, res) => {
  res.json({ isCreator: isCreatorAuthenticated(req) });
});

app.post('/api/auth/login', (req, res) => {
  const { passcode } = req.body || {};
  if (!passcode || typeof passcode !== 'string') {
    return res.status(400).json({ error: 'Passcode is required.' });
  }
  const expectedHash = getSetting('creator_pin_hash', hashPin('FLIPPA2026'));
  const incomingHash = hashPin(passcode.trim());
  const a = Buffer.from(incomingHash, 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(401).json({ error: 'Incorrect studio passcode.' });
  }

  const token = signSessionToken({
    role: 'creator',
    exp: Date.now() + 7 * 86400_000,
  });
  res.cookie('fab_studio_session', token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 7 * 86400_000,
  });
  res.json({ ok: true, isCreator: true });
});

app.post('/api/auth/logout', (req, res) => {
  res.clearCookie('fab_studio_session', { path: '/' });
  res.json({ ok: true, isCreator: false });
});

app.post('/api/auth/passcode', requireCreator, (req, res) => {
  const { newPasscode } = req.body || {};
  if (!newPasscode || String(newPasscode).trim().length < 6) {
    return res.status(400).json({ error: 'Passcode must be at least 6 characters.' });
  }
  setSetting('creator_pin_hash', hashPin(String(newPasscode).trim()));
  res.json({ ok: true });
});

// Analytics tracking endpoint
app.post('/api/analytics/track', (req, res) => {
  const { visitorId, sessionId, eventType, targetId, category, deviceOs, launchMode, referrer } = req.body || {};
  if (!visitorId || !sessionId || !eventType) {
    return res.status(400).json({ error: 'visitorId, sessionId, and eventType are required.' });
  }
  const id = recordAnalyticsEvent({
    visitorId,
    sessionId,
    eventType,
    targetId,
    category,
    deviceOs,
    launchMode,
    referrer,
  });
  res.status(201).json({ ok: true, id });
});

// Creator Analytics Dashboard endpoint
app.get('/api/analytics/dashboard', requireCreator, (req, res) => {
  const range = ['7d', '30d', '90d', 'all'].includes(req.query.range) ? req.query.range : '30d';
  res.json(getAnalyticsDashboard(range));
});

// Creator Studio: Post new Music or Video drop
app.post(
  '/api/releases',
  requireCreator,
  upload.fields([
    { name: 'mediaFile', maxCount: 1 },
    { name: 'coverFile', maxCount: 1 },
  ]),
  (req, res) => {
    const media = req.files?.mediaFile?.[0];
    if (!media) {
      return res.status(400).json({ error: 'Audio or video file is required.' });
    }
    const cover = req.files?.coverFile?.[0];
    const body = req.body || {};
    const title = String(body.title || '').trim();
    if (!title) {
      return res.status(400).json({ error: 'Release title is required.' });
    }
    const ext = path.extname(media.filename).toLowerCase();
    const isVideo = ['.mp4', '.webm', '.mov'].includes(ext) || body.kind === 'video';
    const kind = isVideo ? 'video' : 'audio';
    const id = `${slugify(title)}-${crypto.randomBytes(2).toString('hex')}`;
    const coverUrl = cover
      ? `/uploads/merch/${cover.filename}`
      : isVideo
      ? '/assets/cover-video.jpg'
      : '/assets/cover-album.jpg';
    const mediaUrl = `/media/${media.filename}`;
    const allowDownload = body.allowDownload === 'true' || body.allowDownload === '1' ? 1 : 0;
    const downloadTier = allowDownload ? 'free' : body.linkedProductId ? 'store_link' : 'disabled';
    const durationSec = Math.max(0, parseInt(body.durationSec || '0', 10) || 0);
    const bpm = body.bpm ? parseInt(body.bpm, 10) || null : null;

    db.prepare(`
      INSERT INTO releases (
        id, title, kind, subtitle, description, transcript, captions_vtt,
        cover_url, media_url, media_mime, file_size_bytes, duration_sec,
        bpm, genre, allow_download, download_tier, linked_product_id,
        featured, published, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      title,
      kind,
      String(body.subtitle || `${kind === 'video' ? 'Video Release' : 'Audio Drop'}${bpm ? ` · ${bpm} BPM` : ''}`).trim(),
      String(body.description || '').trim(),
      String(body.transcript || '').trim(),
      '',
      coverUrl,
      mediaUrl,
      MIME_BY_EXT[ext] || media.mimetype || (isVideo ? 'video/mp4' : 'audio/mpeg'),
      media.size,
      durationSec,
      bpm,
      String(body.genre || (isVideo ? 'Visual' : 'Beat Tape')).trim(),
      allowDownload,
      downloadTier,
      body.linkedProductId ? String(body.linkedProductId).trim() : null,
      body.featured === 'true' ? 1 : 0,
      1,
      new Date().toISOString()
    );

    const created = getAllReleases(true).find((r) => r.id === id);
    res.status(201).json({ release: created });
  }
);

app.patch('/api/releases/:id', requireCreator, (req, res) => {
  const existing = db.prepare('SELECT * FROM releases WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Release not found.' });
  const { title, subtitle, description, allowDownload, featured } = req.body || {};
  const nextAllow = allowDownload !== undefined ? (allowDownload ? 1 : 0) : existing.allow_download;
  const nextTier = nextAllow ? 'free' : existing.linked_product_id ? 'store_link' : 'disabled';

  db.prepare(`
    UPDATE releases
    SET title = ?, subtitle = ?, description = ?, allow_download = ?, download_tier = ?, featured = ?
    WHERE id = ?
  `).run(
    title !== undefined ? String(title).trim() : existing.title,
    subtitle !== undefined ? String(subtitle).trim() : existing.subtitle,
    description !== undefined ? String(description).trim() : existing.description,
    nextAllow,
    nextTier,
    featured !== undefined ? (featured ? 1 : 0) : existing.featured,
    req.params.id
  );
  res.json({ release: getAllReleases(true).find((r) => r.id === req.params.id) });
});

app.delete('/api/releases/:id', requireCreator, (req, res) => {
  const info = db.prepare('DELETE FROM releases WHERE id = ?').run(req.params.id);
  if (info.changes === 0) return res.status(404).json({ error: 'Release not found.' });
  res.json({ ok: true });
});

// Creator Studio: Add / Update / Delete Merch Products
app.post(
  '/api/products',
  requireCreator,
  upload.fields([
    { name: 'imageFile', maxCount: 1 },
    { name: 'previewAudioFile', maxCount: 1 },
  ]),
  (req, res) => {
    const body = req.body || {};
    const title = String(body.title || '').trim();
    const category = String(body.category || '').trim();
    if (!title || !['clothing', 'tickets', 'apps', 'kits', 'courses'].includes(category)) {
      return res.status(400).json({ error: 'Valid title and category are required.' });
    }
    const priceNum = parseFloat(body.priceDollars || '0');
    const priceCents = Math.max(0, Math.round(priceNum * 100));
    const imgFile = req.files?.imageFile?.[0];
    const audioFile = req.files?.previewAudioFile?.[0];

    const fallbackImgByCategory = {
      clothing: '/assets/merch-hoodie.jpg',
      tickets: '/assets/merch-ticket.jpg',
      apps: '/assets/merch-app.jpg',
      kits: '/assets/cover-kit.jpg',
      courses: '/assets/cover-course.jpg',
    };

    const variants = String(body.variants || 'Standard Edition')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const id = `${category}-${slugify(title)}-${crypto.randomBytes(2).toString('hex')}`;
    const stock = body.stock === '' || body.stock === undefined ? -1 : parseInt(body.stock, 10);

    db.prepare(`
      INSERT INTO products (
        id, title, category, price_cents, compare_at_cents, badge,
        image_url, preview_audio_url, description, variants_json,
        metadata_json, stock, active, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      title,
      category,
      priceCents,
      null,
      String(body.badge || 'New Drop').trim(),
      imgFile ? `/uploads/merch/${imgFile.filename}` : fallbackImgByCategory[category],
      audioFile ? `/media/${audioFile.filename}` : null,
      String(body.description || '').trim(),
      JSON.stringify(variants.length ? variants : ['Standard']),
      JSON.stringify({ spec: String(body.spec || '').trim() }),
      Number.isNaN(stock) ? -1 : stock,
      1,
      new Date().toISOString()
    );

    const created = getAllProducts(true).find((p) => p.id === id);
    res.status(201).json({ product: created });
  }
);

app.delete('/api/products/:id', requireCreator, (req, res) => {
  const info = db.prepare('DELETE FROM products WHERE id = ?').run(req.params.id);
  if (info.changes === 0) return res.status(404).json({ error: 'Product not found.' });
  res.json({ ok: true });
});

// Creator Settings (Checkout provider TBD selector + brand profile)
app.patch('/api/settings', requireCreator, (req, res) => {
  const { tagline, bio, checkoutProvider } = req.body || {};
  if (tagline !== undefined) setSetting('tagline', String(tagline).trim());
  if (bio !== undefined) setSetting('bio', String(bio).trim());
  if (checkoutProvider && CHECKOUT_PROVIDERS[checkoutProvider]) {
    setSetting('checkout_provider', checkoutProvider);
  }
  const activeId = getSetting('checkout_provider', 'tbd_reservation');
  res.json({
    ok: true,
    checkoutProvider: CHECKOUT_PROVIDERS[activeId],
    tagline: getSetting('tagline'),
    bio: getSetting('bio'),
  });
});

// Storefront Checkout ("Wired for Checkout TBD")
app.post('/api/checkout', (req, res) => {
  const {
    customerName,
    customerEmail,
    shippingAddress = '',
    notes = '',
    items = [],
    visitorId = 'anon',
    sessionId = 'anon-session',
    deviceOs = 'Other',
    launchMode = 'browser',
    referrer = 'Direct',
  } = req.body || {};

  if (!customerName || !customerEmail || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Customer name, email, and at least one cart item are required.' });
  }

  const verifiedItems = [];
  let subtotalCents = 0;

  for (const item of items) {
    const prod = db.prepare('SELECT * FROM products WHERE id = ? AND active = 1').get(item.productId);
    if (!prod) {
      return res.status(400).json({ error: `Product not available: ${item.productId}` });
    }
    const qty = Math.max(1, Math.min(20, parseInt(item.quantity || 1, 10) || 1));
    if (prod.stock > 0 && prod.stock < qty) {
      return res.status(409).json({ error: `Only ${prod.stock} remaining for ${prod.title}.` });
    }
    subtotalCents += prod.price_cents * qty;
    verifiedItems.push({
      productId: prod.id,
      title: prod.title,
      category: prod.category,
      variant: String(item.variant || 'Standard').slice(0, 64),
      quantity: qty,
      priceCents: prod.price_cents,
    });
  }

  const orderId = `FAB-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
  const providerId = getSetting('checkout_provider', 'tbd_reservation');
  const session = createCheckoutSession({
    providerId,
    orderId,
    items: verifiedItems,
    subtotalCents,
    customer: { name: String(customerName).trim(), email: String(customerEmail).trim() },
  });

  db.exec('BEGIN');
  try {
    db.prepare(`
      INSERT INTO orders (
        id, visitor_id, customer_name, customer_email, shipping_address,
        items_json, subtotal_cents, checkout_provider, status, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      orderId,
      String(visitorId).slice(0, 64),
      String(customerName).trim(),
      String(customerEmail).trim(),
      String(shippingAddress).trim(),
      JSON.stringify(verifiedItems),
      subtotalCents,
      providerId,
      session.status,
      String(notes).trim(),
      new Date().toISOString()
    );

    for (const item of verifiedItems) {
      db.prepare('UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ?').run(
        item.quantity,
        item.productId,
        item.quantity
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  recordAnalyticsEvent({
    visitorId,
    sessionId,
    eventType: 'order_reserved',
    targetId: orderId,
    category: verifiedItems[0]?.category || 'merch',
    deviceOs,
    launchMode,
    referrer,
  });

  res.status(201).json({
    ok: true,
    order: {
      id: orderId,
      subtotalCents,
      items: verifiedItems,
      status: session.status,
      createdAt: new Date().toISOString(),
    },
    session,
  });
});

// Serve frontend static files
app.use(express.static(PUBLIC_DIR, { extensions: ['html'] }));

// SPA fallback
app.get('/{*splat}', (req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

const PORT = parseInt(process.env.PORT || '3456', 10);
app.listen(PORT, () => {
  console.log(`Fab the Flippa streaming & merch app running at http://localhost:${PORT}`);
});
