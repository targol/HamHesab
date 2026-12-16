import { ensureD1Schema, jsonResponse, PagesFunction } from '../_types';
import { normalizeDeviceLinkCode, sha256Hex } from './_crypto';

export const onRequestPost: PagesFunction = async ({ request, env }) => {
  try {
    if (!env.DB) {
      return jsonResponse({ ok: false, error: 'اتصال پایگاه داده D1 تعریف نشده است.' }, 503);
    }
    await ensureD1Schema(env.DB);

    const body = (await request.json()) as { code?: string };
    const normalized = normalizeDeviceLinkCode(
      typeof body.code === 'string' ? body.code : ''
    );

    if (normalized.length !== 8) {
      return jsonResponse(
        { ok: false, error: 'کد اتصال نامعتبر یا منقضی شده است.' },
        400
      );
    }

    const nowIso = new Date().toISOString();
    const codeHash = await sha256Hex(normalized);

    // Atomically consume single-use code (prevents concurrent replay)
    const consumedRow = await env.DB.prepare(
      `DELETE FROM device_link_codes
       WHERE code_hash = ? AND expires_at > ?
       RETURNING user_id`
    )
      .bind(codeHash, nowIso)
      .first<{ user_id: string }>();

    // Best-effort cleanup of expired codes
    await env.DB.prepare(
      `DELETE FROM device_link_codes WHERE expires_at <= ?`
    )
      .bind(nowIso)
      .run();

    if (!consumedRow?.user_id) {
      return jsonResponse(
        { ok: false, error: 'کد اتصال نامعتبر یا منقضی شده است.' },
        401
      );
    }

    const linkRow = consumedRow;

    const userRow = await env.DB.prepare(
      `SELECT
         u.user_id,
         u.display_name,
         u.tag,
         u.avatar_color,
         u.muted_group_ids,
         u.browser_notifications_enabled,
         u.created_at,
         c.identifier AS login_identifier,
         c.must_change_password AS must_change_password
       FROM users u
       LEFT JOIN user_credentials c ON c.user_id = u.user_id
       WHERE u.user_id = ?`
    )
      .bind(linkRow.user_id)
      .first<{
        user_id: string;
        display_name: string;
        tag: string;
        avatar_color: string;
        muted_group_ids: string;
        browser_notifications_enabled: number;
        created_at: string;
        login_identifier?: string | null;
        must_change_password?: number | null;
      }>();

    if (!userRow) {
      return jsonResponse({ ok: false, error: 'پروفایل مرتبط یافت نشد.' }, 404);
    }

    let mutedGroupIds: string[] = [];
    try {
      const parsed = JSON.parse(String(userRow.muted_group_ids || '[]'));
      if (Array.isArray(parsed)) mutedGroupIds = parsed;
    } catch {
      mutedGroupIds = [];
    }

    return jsonResponse({
      ok: true,
      user: {
        userId: userRow.user_id,
        displayName: userRow.display_name,
        tag: userRow.tag,
        avatarColor: userRow.avatar_color || '#0d9488',
        mutedGroupIds,
        browserNotificationsEnabled: Boolean(userRow.browser_notifications_enabled),
        createdAt: userRow.created_at,
        loginIdentifier: userRow.login_identifier || undefined,
        mustChangePassword: Boolean(userRow.must_change_password),
      },
    });
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        error: `خطا در تایید کد اتصال: ${
          err instanceof Error ? err.message : String(err)
        }`,
      },
      500
    );
  }
};
