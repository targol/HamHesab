import {
  ensureD1Schema,
  jsonResponse,
  PagesFunction,
  verifyAdminRequest,
} from '../_types';
import {
  generateSaltHex,
  generateTemporaryPassword,
  hashPasswordPBKDF2,
  normalizeLoginIdentifier,
  validateLoginIdentifier,
} from '../auth/_crypto';

export const onRequestPost: PagesFunction = async ({ request, env }) => {
  const authError = verifyAdminRequest(request, env);
  if (authError) return authError;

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
    };

    const normalizedIdentifier = normalizeLoginIdentifier(
      typeof body.identifier === 'string' ? body.identifier : ''
    );
    const identifierError = validateLoginIdentifier(normalizedIdentifier);
    if (identifierError) {
      return jsonResponse({ ok: false, error: identifierError }, 400);
    }

    const row = await env.DB.prepare(
      `SELECT user_id, identifier FROM user_credentials WHERE identifier = ?`
    )
      .bind(normalizedIdentifier)
      .first<{ user_id: string; identifier: string }>();

    if (!row) {
      return jsonResponse(
        {
          ok: false,
          error: 'حساب رمزگذاری‌شده‌ای با این شناسه ورود در سامانه یافت نشد.',
        },
        404
      );
    }

    const temporaryPassword = generateTemporaryPassword();
    const newSalt = generateSaltHex();
    const newHash = await hashPasswordPBKDF2(temporaryPassword, newSalt);
    const nowIso = new Date().toISOString();

    await env.DB.prepare(
      `UPDATE user_credentials
       SET password_hash = ?,
           password_salt = ?,
           must_change_password = 1,
           updated_at = ?
       WHERE user_id = ?`
    )
      .bind(newHash, newSalt, nowIso, row.user_id)
      .run();

    return jsonResponse({
      ok: true,
      identifier: row.identifier,
      temporaryPassword,
    });
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        error: `خطا در صدور رمز عبور موقت: ${
          err instanceof Error ? err.message : String(err)
        }`,
      },
      500
    );
  }
};
