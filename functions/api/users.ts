import { ensureD1Schema, jsonResponse, PagesFunction } from './_types';

export const onRequestGet: PagesFunction = async ({ request, env }) => {
  try {
    if (!env.DB) {
      return jsonResponse({ error: 'اتصال پایگاه داده D1 تعریف نشده است.' }, 503);
    }
    await ensureD1Schema(env.DB);

    const url = new URL(request.url);
    const userId = url.searchParams.get('userId');
    if (!userId) {
      return jsonResponse({ error: 'شناسه کاربر الزامی است.' }, 400);
    }

    const row = await env.DB.prepare(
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
      .bind(userId)
      .first();

    if (!row) {
      return jsonResponse({ user: null }, 404);
    }

    return jsonResponse({
      user: {
        userId: row.user_id,
        displayName: row.display_name,
        tag: row.tag,
        avatarColor: row.avatar_color,
        mutedGroupIds: JSON.parse(String(row.muted_group_ids || '[]')),
        browserNotificationsEnabled: Boolean(row.browser_notifications_enabled),
        createdAt: row.created_at,
        loginIdentifier: row.login_identifier || undefined,
        mustChangePassword: Boolean(row.must_change_password),
      },
    });
  } catch (err) {
    return jsonResponse(
      {
        error: `خطا در خواندن پروفایل کاربر: ${
          err instanceof Error ? err.message : String(err)
        }`,
      },
      500
    );
  }
};

export const onRequestPost: PagesFunction = async ({ request, env }) => {
  try {
    if (!env.DB) {
      return jsonResponse({ error: 'اتصال پایگاه داده D1 تعریف نشده است.' }, 503);
    }
    await ensureD1Schema(env.DB);

    const body = (await request.json()) as {
      userId: string;
      displayName: string;
      tag: string;
      avatarColor: string;
      mutedGroupIds?: string[];
      browserNotificationsEnabled?: boolean;
      createdAt?: string;
    };

    if (!body.userId || !body.displayName || !body.tag) {
      return jsonResponse({ error: 'اطلاعات پروفایل ناقص است.' }, 400);
    }

    const now = body.createdAt || new Date().toISOString();
    const mutedJson = JSON.stringify(body.mutedGroupIds || []);
    const browserNotif = body.browserNotificationsEnabled ? 1 : 0;

    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO users (user_id, display_name, tag, avatar_color, muted_group_ids, browser_notifications_enabled, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           display_name = excluded.display_name,
           tag = excluded.tag,
           avatar_color = excluded.avatar_color,
           muted_group_ids = excluded.muted_group_ids,
           browser_notifications_enabled = excluded.browser_notifications_enabled`
      ).bind(
        body.userId,
        body.displayName,
        body.tag,
        body.avatarColor || '#0d9488',
        mutedJson,
        browserNotif,
        now
      ),
      env.DB.prepare(
        `UPDATE participants
         SET name = ?, avatar_color = ?, linked_user_tag = ?
         WHERE linked_user_id = ?`
      ).bind(body.displayName, body.avatarColor || '#0d9488', body.tag, body.userId),
    ]);

    return jsonResponse({
      ok: true,
      user: {
        userId: body.userId,
        displayName: body.displayName,
        tag: body.tag,
        avatarColor: body.avatarColor || '#0d9488',
        mutedGroupIds: body.mutedGroupIds || [],
        browserNotificationsEnabled: Boolean(body.browserNotificationsEnabled),
        createdAt: now,
      },
    });
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        error: `خطا در ذخیره پروفایل در D1: ${
          err instanceof Error ? err.message : String(err)
        }`,
      },
      500
    );
  }
};
