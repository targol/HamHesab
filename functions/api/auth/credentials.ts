import { ensureD1Schema, jsonResponse, PagesFunction } from '../_types';
import {
  constantTimeHexEqual,
  generateFormattedRecoveryCode,
  generateSaltHex,
  hashPasswordPBKDF2,
  normalizeLoginIdentifier,
  validateLoginIdentifier,
  validatePassword,
} from './_crypto';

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
      identifier?: string;
      password?: string;
      currentPassword?: string;
    };

    const userId = typeof body.user?.userId === 'string' ? body.user.userId.trim() : '';
    const userTag = typeof body.user?.tag === 'string' ? body.user.tag.trim() : '';
    const displayName =
      typeof body.user?.displayName === 'string' ? body.user.displayName.trim() : '';

    if (!userId || !userTag || !displayName) {
      return jsonResponse({ ok: false, error: 'اطلاعات پروفایل ناقص است.' }, 400);
    }

    const normalizedIdentifier = normalizeLoginIdentifier(
      typeof body.identifier === 'string' ? body.identifier : ''
    );
    const identifierError = validateLoginIdentifier(normalizedIdentifier);
    if (identifierError) {
      return jsonResponse({ ok: false, error: identifierError }, 400);
    }

    const password = typeof body.password === 'string' ? body.password : '';
    const passwordError = validatePassword(password);
    if (passwordError) {
      return jsonResponse({ ok: false, error: passwordError }, 400);
    }

    const nowIso = new Date().toISOString();

    // Ensure the user exists in D1 and verify tag ownership if already registered
    const existingUser = await env.DB.prepare(
      `SELECT user_id, tag FROM users WHERE user_id = ?`
    )
      .bind(userId)
      .first<{ user_id: string; tag: string }>();

    if (existingUser && String(existingUser.tag) !== userTag) {
      return jsonResponse({ ok: false, error: 'دسترسی به این پروفایل تایید نشد.' }, 403);
    }

    if (!existingUser) {
      await env.DB.prepare(
        `INSERT INTO users (user_id, display_name, tag, avatar_color, muted_group_ids, browser_notifications_enabled, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(
          userId,
          displayName,
          userTag,
          body.user?.avatarColor || '#0d9488',
          JSON.stringify(body.user?.mutedGroupIds || []),
          body.user?.browserNotificationsEnabled ? 1 : 0,
          body.user?.createdAt || nowIso
        )
        .run();
    }

    // If credentials already exist for this user, require current password verification
    const existingCred = await env.DB.prepare(
      `SELECT user_id, identifier, password_hash, password_salt, must_change_password
       FROM user_credentials WHERE user_id = ?`
    )
      .bind(userId)
      .first<{
        user_id: string;
        identifier: string;
        password_hash: string;
        password_salt: string;
        must_change_password?: number | null;
      }>();

    if (existingCred) {
      const currentPassword =
        typeof body.currentPassword === 'string' ? body.currentPassword : '';
      if (!currentPassword) {
        return jsonResponse(
          { ok: false, error: 'برای تغییر شناسه یا رمز ورود، رمز فعلی را وارد کنید.' },
          401
        );
      }
      const checkHash = await hashPasswordPBKDF2(
        currentPassword,
        String(existingCred.password_salt)
      );
      if (!constantTimeHexEqual(checkHash, String(existingCred.password_hash))) {
        return jsonResponse({ ok: false, error: 'رمز عبور فعلی نادرست است.' }, 401);
      }
      if (
        Number(existingCred.must_change_password || 0) === 1 &&
        password === currentPassword
      ) {
        return jsonResponse(
          { ok: false, error: 'رمز عبور جدید باید با رمز موقت فعلی متفاوت باشد.' },
          400
        );
      }
    }

    // Check if the requested identifier belongs to another user
    const conflicting = await env.DB.prepare(
      `SELECT user_id FROM user_credentials WHERE identifier = ? AND user_id != ?`
    )
      .bind(normalizedIdentifier, userId)
      .first<{ user_id: string }>();

    if (conflicting) {
      return jsonResponse(
        { ok: false, error: 'این شناسه ورود قبلاً توسط حساب دیگری ثبت شده است.' },
        409
      );
    }

    const newSalt = generateSaltHex();
    const newHash = await hashPasswordPBKDF2(password, newSalt);

    const recovery = generateFormattedRecoveryCode();
    const recoverySalt = generateSaltHex();
    const recoveryHash = await hashPasswordPBKDF2(recovery.raw, recoverySalt);

    await env.DB.prepare(
      `INSERT INTO user_credentials (
         user_id, identifier, password_hash, password_salt,
         recovery_code_hash, recovery_code_salt, must_change_password, updated_at
       )
       VALUES (?, ?, ?, ?, ?, ?, 0, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         identifier = excluded.identifier,
         password_hash = excluded.password_hash,
         password_salt = excluded.password_salt,
         recovery_code_hash = excluded.recovery_code_hash,
         recovery_code_salt = excluded.recovery_code_salt,
         must_change_password = 0,
         updated_at = excluded.updated_at`
    )
      .bind(
        userId,
        normalizedIdentifier,
        newHash,
        newSalt,
        recoveryHash,
        recoverySalt,
        nowIso
      )
      .run();

    return jsonResponse({
      ok: true,
      loginIdentifier: normalizedIdentifier,
      recoveryCode: recovery.formatted,
      mustChangePassword: false,
    });
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        error: `خطا در ثبت اطلاعات ورود: ${
          err instanceof Error ? err.message : String(err)
        }`,
      },
      500
    );
  }
};
