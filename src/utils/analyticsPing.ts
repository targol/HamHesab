import { generateUUID } from './formatters';

export type AnalyticsPlatform = 'twa_apk' | 'pwa' | 'web';

const ANON_DEVICE_ID_KEY = 'hamhesab_anon_device_id_v1';
const SESSION_PING_FLAG_KEY = 'hamhesab_analytics_ping_sent_v1';

export function getOrCreateAnonDeviceId(): string {
  try {
    const existing = localStorage.getItem(ANON_DEVICE_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
      return existing;
    }
    const created = generateUUID();
    localStorage.setItem(ANON_DEVICE_ID_KEY, created);
    return created;
  } catch {
    return generateUUID();
  }
}

export function detectAnalyticsPlatform(): AnalyticsPlatform {
  if (typeof document !== 'undefined' && document.referrer.startsWith('android-app://')) {
    return 'twa_apk';
  }

  if (typeof window !== 'undefined') {
    const isStandaloneMedia =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches;
    const isIOSStandalone = Boolean(
      (window.navigator as { standalone?: boolean }).standalone
    );
    if (isStandaloneMedia || isIOSStandalone) {
      return 'pwa';
    }
  }

  return 'web';
}

/**
 * Sends an anonymous active-device ping at most once per browser session.
 * Silently ignores offline/network errors with zero impact on app startup or UI.
 */
export function pingActiveDeviceOnce(): void {
  if (typeof window === 'undefined') return;

  try {
    if (sessionStorage.getItem(SESSION_PING_FLAG_KEY) === '1') {
      return;
    }
    sessionStorage.setItem(SESSION_PING_FLAG_KEY, '1');
  } catch {
    // If sessionStorage is unavailable, continue without blocking
  }

  const deviceId = getOrCreateAnonDeviceId();
  const platform = detectAnalyticsPlatform();

  try {
    void fetch('/api/analytics/ping', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId, platform }),
      keepalive: true,
    }).catch(() => {
      // Silently ignore offline / local dev errors
    });
  } catch {
    // Never throw from background analytics
  }
}

/**
 * Helper for future download buttons (e.g., 'direct', 'bazaar', 'google_play').
 */
export function trackDownloadClick(source: string): void {
  if (typeof window === 'undefined') return;
  try {
    void fetch('/api/analytics/download', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Never throw from background analytics
  }
}
