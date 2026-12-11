import {
  PagesFunction,
  ensureAnalyticsSchema,
  jsonResponse,
} from '../_types';

const ALLOWED_PLATFORMS = new Set(['twa_apk', 'pwa', 'web']);
const DEVICE_ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;

export const onRequestPost: PagesFunction = async ({ request, env }) => {
  if (!env.DB) {
    return jsonResponse({ ok: false, error: 'D1 database binding is missing.' }, 503);
  }

  let body: { deviceId?: unknown; device_id?: unknown; platform?: unknown };
  try {
    body = (await request.json()) as {
      deviceId?: unknown;
      device_id?: unknown;
      platform?: unknown;
    };
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON payload.' }, 400);
  }

  const rawDeviceId =
    typeof body?.deviceId === 'string'
      ? body.deviceId.trim()
      : typeof body?.device_id === 'string'
      ? body.device_id.trim()
      : '';
  const rawPlatform = typeof body?.platform === 'string' ? body.platform.trim() : '';

  if (!DEVICE_ID_REGEX.test(rawDeviceId) || !ALLOWED_PLATFORMS.has(rawPlatform)) {
    return jsonResponse({ ok: false, error: 'Invalid analytics ping parameters.' }, 400);
  }

  try {
    await ensureAnalyticsSchema(env.DB);
    const nowIso = new Date().toISOString();

    await env.DB.prepare(
      `INSERT INTO analytics_devices (device_id, platform, first_seen_at, last_seen_at, visits)
       VALUES (?, ?, ?, ?, 1)
       ON CONFLICT(device_id) DO UPDATE SET
         platform = excluded.platform,
         last_seen_at = excluded.last_seen_at,
         visits = analytics_devices.visits + 1`
    )
      .bind(rawDeviceId, rawPlatform, nowIso, nowIso)
      .run();

    return jsonResponse({ ok: true });
  } catch {
    return jsonResponse({ ok: false, error: 'Failed to record analytics ping.' }, 500);
  }
};
