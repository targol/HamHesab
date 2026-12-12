import {
  ensureD1Schema,
  jsonResponse,
  PagesFunction,
  resetD1SchemaCache,
  verifyAdminRequest,
} from '../_types';

export const onRequestPost: PagesFunction = async ({ request, env }) => {
  const authError = verifyAdminRequest(request, env);
  if (authError) {
    return authError;
  }

  if (!env.DB) {
    return jsonResponse({ error: 'دیتابیس D1 به سرور متصل نیست.' }, 503);
  }

  try {
    const body = (await request.json().catch(() => null)) as {
      confirm?: string;
    } | null;

    if (!body || body.confirm !== 'RESET_ALL_DATA') {
      return jsonResponse(
        { error: 'عبارت تأیید پاک‌سازی کامل دیتابیس معتبر نیست.' },
        400
      );
    }

    // Drop every application table cleanly with foreign keys temporarily disabled
    await env.DB.batch([
      env.DB.prepare(`PRAGMA foreign_keys = OFF`),
      env.DB.prepare(`DROP TABLE IF EXISTS expense_splits`),
      env.DB.prepare(`DROP TABLE IF EXISTS expenses`),
      env.DB.prepare(`DROP TABLE IF EXISTS recurring_expenses`),
      env.DB.prepare(`DROP TABLE IF EXISTS categories`),
      env.DB.prepare(`DROP TABLE IF EXISTS activity_logs`),
      env.DB.prepare(`DROP TABLE IF EXISTS notifications`),
      env.DB.prepare(`DROP TABLE IF EXISTS participants`),
      env.DB.prepare(`DROP TABLE IF EXISTS groups_new`),
      env.DB.prepare(`DROP TABLE IF EXISTS groups`),
      env.DB.prepare(`DROP TABLE IF EXISTS user_credentials`),
      env.DB.prepare(`DROP TABLE IF EXISTS device_link_codes`),
      env.DB.prepare(`DROP TABLE IF EXISTS users`),
      env.DB.prepare(`DROP TABLE IF EXISTS analytics_devices`),
      env.DB.prepare(`DROP TABLE IF EXISTS analytics_counters`),
      env.DB.prepare(`DROP TABLE IF EXISTS app_meta`),
      env.DB.prepare(`PRAGMA foreign_keys = ON`),
    ]);

    // Recreate all tables freshly with the latest clean schema
    resetD1SchemaCache();
    await ensureD1Schema(env.DB);

    const epoch = String(Date.now());
    const nowIso = new Date().toISOString();
    await env.DB.prepare(
      `INSERT OR REPLACE INTO app_meta (key, value, updated_at) VALUES (?, ?, ?)`
    )
      .bind('db_reset_epoch', epoch, nowIso)
      .run();

    return jsonResponse({
      ok: true,
      dbEpoch: epoch,
      resetAt: nowIso,
    });
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        error: `خطا در پاک‌سازی کامل دیتابیس: ${
          err instanceof Error ? err.message : String(err)
        }`,
      },
      500
    );
  }
};
