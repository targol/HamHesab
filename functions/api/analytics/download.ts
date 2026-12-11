import {
  PagesFunction,
  ensureAnalyticsSchema,
  jsonResponse,
} from '../_types';

const COUNTER_KEY_REGEX = /^[a-z0-9_-]{1,32}$/;

export const onRequestPost: PagesFunction = async ({ request, env }) => {
  if (!env.DB) {
    return jsonResponse({ ok: false, error: 'D1 database binding is missing.' }, 503);
  }

  let rawSource = 'direct';
  try {
    const text = await request.text();
    if (text.trim().length > 0) {
      const parsed = JSON.parse(text) as { source?: unknown; key?: unknown };
      if (typeof parsed?.source === 'string' && parsed.source.trim()) {
        rawSource = parsed.source.trim().toLowerCase();
      } else if (typeof parsed?.key === 'string' && parsed.key.trim()) {
        rawSource = parsed.key.trim().toLowerCase();
      }
    }
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON payload.' }, 400);
  }

  if (!COUNTER_KEY_REGEX.test(rawSource)) {
    return jsonResponse({ ok: false, error: 'Invalid download counter key.' }, 400);
  }

  try {
    await ensureAnalyticsSchema(env.DB);
    const nowIso = new Date().toISOString();

    await env.DB.prepare(
      `INSERT INTO analytics_counters (key, value, updated_at)
       VALUES (?, 1, ?)
       ON CONFLICT(key) DO UPDATE SET
         value = analytics_counters.value + 1,
         updated_at = excluded.updated_at`
    )
      .bind(rawSource, nowIso)
      .run();

    return jsonResponse({ ok: true, key: rawSource });
  } catch {
    return jsonResponse({ ok: false, error: 'Failed to increment download counter.' }, 500);
  }
};
