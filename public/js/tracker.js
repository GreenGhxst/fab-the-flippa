const VISITOR_KEY = 'fab_flippa_visitor_id';
const SESSION_KEY = 'fab_flippa_session_id';
const SESSION_LAST_KEY = 'fab_flippa_session_ts';
const SESSION_TTL_MS = 30 * 60 * 1000;

function makeId(prefix) {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `${prefix}-${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 14)}`;
}

export function getVisitorId() {
  let id = localStorage.getItem(VISITOR_KEY);
  if (!id) {
    id = makeId('fan');
    localStorage.setItem(VISITOR_KEY, id);
  }
  document.cookie = `fab_vid=${encodeURIComponent(id)}; path=/; max-age=31536000; SameSite=Lax`;
  return id;
}

export function getSessionId() {
  const now = Date.now();
  const last = parseInt(localStorage.getItem(SESSION_LAST_KEY) || '0', 10);
  let sid = localStorage.getItem(SESSION_KEY);
  if (!sid || now - last > SESSION_TTL_MS) {
    sid = makeId('sess');
    localStorage.setItem(SESSION_KEY, sid);
  }
  localStorage.setItem(SESSION_LAST_KEY, String(now));
  return sid;
}

export function detectDeviceOs() {
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
    return 'iOS';
  }
  if (/Android/i.test(ua)) return 'Android';
  if (/Mac OS X/i.test(ua)) return 'macOS';
  if (/Windows/i.test(ua)) return 'Windows';
  if (/Linux/i.test(ua)) return 'Linux';
  return 'Other';
}

export function detectLaunchMode() {
  const params = new URLSearchParams(window.location.search);
  const isStandaloneDisplay =
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true ||
    params.get('source') === 'pwa_shortcut';
  return isStandaloneDisplay ? 'standalone_pwa' : 'browser';
}

export function detectReferrer() {
  if (detectLaunchMode() === 'standalone_pwa') return 'Direct / Shortcut';
  const ref = (document.referrer || '').toLowerCase();
  if (!ref) return 'Direct / Shortcut';
  if (ref.includes('instagram')) return 'Instagram';
  if (ref.includes('tiktok')) return 'TikTok';
  if (ref.includes('youtube') || ref.includes('youtu.be')) return 'YouTube';
  if (ref.includes('google') || ref.includes('bing') || ref.includes('duckduckgo')) return 'Search';
  if (ref.includes(window.location.host.toLowerCase())) return 'Direct / Shortcut';
  return 'Other';
}

export function getTelemetryContext() {
  return {
    visitorId: getVisitorId(),
    sessionId: getSessionId(),
    deviceOs: detectDeviceOs(),
    launchMode: detectLaunchMode(),
    referrer: detectReferrer(),
  };
}

export function buildDownloadUrl(releaseId) {
  const ctx = getTelemetryContext();
  const q = new URLSearchParams({
    vid: ctx.visitorId,
    sid: ctx.sessionId,
    os: ctx.deviceOs,
    mode: ctx.launchMode,
    ref: ctx.referrer,
  });
  return `/api/releases/${encodeURIComponent(releaseId)}/download?${q.toString()}`;
}

export async function trackEvent(eventType, { targetId = null, category = null } = {}) {
  try {
    const ctx = getTelemetryContext();
    await fetch('/api/analytics/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        ...ctx,
        eventType,
        targetId,
        category,
      }),
    });
  } catch {
    // Non-blocking telemetry
  }
}
