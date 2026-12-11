import { ensureD1Schema, jsonResponse, PagesFunction } from '../_types';
import { generateFormattedLinkCode, sha256Hex } from './_crypto';

const LINK_CODE_TTL_MS = 10 * 60 * 1000; // 10 minutes

export const onRequestPost: PagesFunction = async ({ request, env }) => {
  try {
    if (!env.DB) {
      return jsonResponse({ ok: false, error: 'اتصال پایگاه داده D1 تعریف نشده است.' }, 503);
    }
    await ensureD1Schema(env.DB);

    const body = (await request.json()) as {
      user?: {
        userId?: string;
        displayName?: string;
        tag?: string;
        avatarColor?: string;
        mutedGroupIds?: string[];
        browserNotificationsEnabled?: boolean;
        createdAt?: string;
      };
    };

    const userId = typeof body.user?.userId === 'string' ? body.user.userId.trim() : '';
    const userTag = typeof body.user?.tag === 'string' ? body.user.tag.trim() : '';
    const displayName =
      typeof body.user?.displayName === 'string' ? body.user.displayName.trim() : '';

    if (!userId || !userTag || !displayName) {
      return jsonResponse({ ok: false, error: 'اطلاعات پروفایل ناقص است.' }, 400);
    }

    const existingUser = await env.DB.prepare(
      `SELECT user_id, tag FROM users WHERE user_id = ?`
    )
      .bind(userId)
      .first<{ user_id: string; tag: string }>();

    if (existingUser && String(existingUser.tag) !== userTag) {
      return jsonResponse({ ok: false, error: 'دسترسی به این پروفایل تایید نشد.' }, 403);
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const expiresAtIso = new Date(nowMs + LINK_CODE_TTL_MS).toISOString();
    const { raw, formatted } = generateFormattedLinkCode();
    const codeHash = await sha256Hex(raw);

    const statements = [];

    if (!existingUser) {
      statements.push(
        env.DB.prepare(
          `INSERT INTO users (user_id, display_name, tag, avatar_color, muted_group_ids, browser_notifications_enabled, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          userId,
          displayName,
          userTag,
          body.user?.avatarColor || '#0d9488',
          JSON.stringify(body.user?.mutedGroupIds || []),
          body.user?.browserNotificationsEnabled ? 1 : 0,
          body.user?.createdAt || nowIso
        )
      );
    }

    // Prune expired codes and any previous active code for this user, then insert fresh hashed code
    statements.push(
      env.DB.prepare(
        `DELETE FROM device_link_codes WHERE expires_at <= ? OR user_id = ?`
      ).bind(nowIso, userId),
      env.DB.prepare(
        `INSERT INTO device_link_codes (code_hash, user_id, expires_at, created_at)
         VALUES (?, ?, ?, ?)`
      ).bind(codeHash, userId, expiresAtIso, nowIso)
    );

    await env.DB.batch(statements);

    return jsonResponse({
      ok: true,
      code: formatted,
      expiresAt: expiresAtIso,
    });
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        error: `خطا در ساخت کد اتصال دستگاه: ${
          err instanceof Error ? err.message : String(err)
        }`,
      },
      500
    );
  }
};
