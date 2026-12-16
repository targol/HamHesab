import { ensureD1Schema, jsonResponse, PagesFunction } from '../_types';
import {
  constantTimeHexEqual,
  hashPasswordPBKDF2,
  normalizeLoginIdentifier,
  validateLoginIdentifier,
  validatePassword,
} from './_crypto';

const DUMMY_SALT = '00112233445566778899aabbccddeeff';
const INVALID_CREDENTIAL_MSG = 'شناسه ورود یا رمز عبور نادرست است.';

export const onRequestPost: PagesFunction = async ({ request, env }) => {
  try {
    if (!env.DB) {
      return jsonResponse({ ok: false, error: 'اتصال پایگاه داده D1 تعریف نشده است.' }, 503);
    }
    await ensureD1Schema(env.DB);

    const body = (await request.json()) as {
      identifier?: string;
      password?: string;
    };

    const normalizedIdentifier = normalizeLoginIdentifier(
      typeof body.identifier === 'string' ? body.identifier : ''
    );
    const password = typeof body.password === 'string' ? body.password : '';

    if (
      validateLoginIdentifier(normalizedIdentifier) ||
      validatePassword(password)
    ) {
      return jsonResponse({ ok: false, error: INVALID_CREDENTIAL_MSG }, 401);
    }

    const row = await env.DB.prepare(
      `SELECT
         c.user_id,
         c.identifier,
         c.password_hash,
         c.password_salt,
         c.must_change_password,
         u.display_name,
         u.tag,
         u.avatar_color,
         u.muted_group_ids,
         u.browser_notifications_enabled,
         u.created_at
       FROM user_credentials c
       INNER JOIN users u ON u.user_id = c.user_id
       WHERE c.identifier = ?`
    )
      .bind(normalizedIdentifier)
      .first<{
        user_id: string;
        identifier: string;
        password_hash: string;
        password_salt: string;
        must_change_password?: number | null;
        display_name: string;
        tag: string;
        avatar_color: string;
        muted_group_ids: string;
        browser_notifications_enabled: number;
        created_at: string;
      }>();

    if (!row) {
      // Mitigate user enumeration timing leak
      await hashPasswordPBKDF2(password, DUMMY_SALT);
      return jsonResponse({ ok: false, error: INVALID_CREDENTIAL_MSG }, 401);
    }

    const candidateHash = await hashPasswordPBKDF2(
      password,
      String(row.password_salt)
    );
    if (!constantTimeHexEqual(candidateHash, String(row.password_hash))) {
      return jsonResponse({ ok: false, error: INVALID_CREDENTIAL_MSG }, 401);
    }

    let mutedGroupIds: string[] = [];
    try {
      const parsed = JSON.parse(String(row.muted_group_ids || '[]'));
      if (Array.isArray(parsed)) mutedGroupIds = parsed;
    } catch {
      mutedGroupIds = [];
    }

    return jsonResponse({
      ok: true,
      user: {
        userId: row.user_id,
        displayName: row.display_name,
        tag: row.tag,
        avatarColor: row.avatar_color || '#0d9488',
        mutedGroupIds,
        browserNotificationsEnabled: Boolean(row.browser_notifications_enabled),
        createdAt: row.created_at,
        loginIdentifier: row.identifier,
        mustChangePassword: Boolean(row.must_change_password),
      },
    });
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        error: `خطا در ورود به حساب: ${
          err instanceof Error ? err.message : String(err)
        }`,
      },
      500
    );
  }
};
