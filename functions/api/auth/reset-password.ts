import { ensureD1Schema, jsonResponse, PagesFunction } from '../_types';
import {
  constantTimeHexEqual,
  generateFormattedRecoveryCode,
  generateSaltHex,
  hashPasswordPBKDF2,
  normalizeLoginIdentifier,
  normalizeRecoveryCode,
  validateLoginIdentifier,
  validatePassword,
} from './_crypto';

const DUMMY_SALT = 'ffeeddccbbaa99887766554433221100';
const INVALID_RECOVERY_MSG = 'شناسه ورود یا کد بازیابی نادرست است.';

export const onRequestPost: PagesFunction = async ({ request, env }) => {
  try {
    if (!env.DB) {
      return jsonResponse(
        { ok: false, error: 'اتصال پایگاه داده D1 تعریف نشده است.' },
        503
      );
    }
    await ensureD1Schema(env.DB);

    const body = (await request.json()) as {
      identifier?: string;
      recoveryCode?: string;
      newPassword?: string;
    };

    const normalizedIdentifier = normalizeLoginIdentifier(
      typeof body.identifier === 'string' ? body.identifier : ''
    );
    const normalizedRecoveryCode = normalizeRecoveryCode(
      typeof body.recoveryCode === 'string' ? body.recoveryCode : ''
    );
    const newPassword =
      typeof body.newPassword === 'string' ? body.newPassword : '';

    const identifierError = validateLoginIdentifier(normalizedIdentifier);
    if (identifierError) {
      return jsonResponse({ ok: false, error: identifierError }, 400);
    }

    if (normalizedRecoveryCode.length !== 12) {
      return jsonResponse(
        { ok: false, error: 'کد بازیابی اضطراری باید ۱۲ کاراکتر باشد.' },
        400
      );
    }

    const passwordError = validatePassword(newPassword);
    if (passwordError) {
      return jsonResponse({ ok: false, error: passwordError }, 400);
    }

    const row = await env.DB.prepare(
      `SELECT
         c.user_id,
         c.identifier,
         c.recovery_code_hash,
         c.recovery_code_salt,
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
        recovery_code_hash: string | null;
        recovery_code_salt: string | null;
        display_name: string;
        tag: string;
        avatar_color: string;
        muted_group_ids: string;
        browser_notifications_enabled: number;
        created_at: string;
      }>();

    if (!row || !row.recovery_code_hash || !row.recovery_code_salt) {
      // Mitigate timing-based account / recovery-code enumeration
      await hashPasswordPBKDF2(normalizedRecoveryCode, DUMMY_SALT);
      return jsonResponse({ ok: false, error: INVALID_RECOVERY_MSG }, 401);
    }

    const candidateHash = await hashPasswordPBKDF2(
      normalizedRecoveryCode,
      String(row.recovery_code_salt)
    );
    if (!constantTimeHexEqual(candidateHash, String(row.recovery_code_hash))) {
      return jsonResponse({ ok: false, error: INVALID_RECOVERY_MSG }, 401);
    }

    const nowIso = new Date().toISOString();
    const newPasswordSalt = generateSaltHex();
    const newPasswordHash = await hashPasswordPBKDF2(newPassword, newPasswordSalt);

    // Rotate recovery code on use so each recovery code is strictly single-use
    const nextRecovery = generateFormattedRecoveryCode();
    const nextRecoverySalt = generateSaltHex();
    const nextRecoveryHash = await hashPasswordPBKDF2(
      nextRecovery.raw,
      nextRecoverySalt
    );

    await env.DB.prepare(
      `UPDATE user_credentials
       SET password_hash = ?,
           password_salt = ?,
           recovery_code_hash = ?,
           recovery_code_salt = ?,
           must_change_password = 0,
           updated_at = ?
       WHERE user_id = ?`
    )
      .bind(
        newPasswordHash,
        newPasswordSalt,
        nextRecoveryHash,
        nextRecoverySalt,
        nowIso,
        row.user_id
      )
      .run();

    let mutedGroupIds: string[] = [];
    try {
      const parsed = JSON.parse(String(row.muted_group_ids || '[]'));
      if (Array.isArray(parsed)) mutedGroupIds = parsed;
    } catch {
      mutedGroupIds = [];
    }

    return jsonResponse({
      ok: true,
      recoveryCode: nextRecovery.formatted,
      user: {
        userId: row.user_id,
        displayName: row.display_name,
        tag: row.tag,
        avatarColor: row.avatar_color || '#0d9488',
        mutedGroupIds,
        browserNotificationsEnabled: Boolean(row.browser_notifications_enabled),
        createdAt: row.created_at,
        loginIdentifier: row.identifier,
        mustChangePassword: false,
      },
    });
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        error: `خطا در بازیابی رمز عبور: ${
          err instanceof Error ? err.message : String(err)
        }`,
      },
      500
    );
  }
};
