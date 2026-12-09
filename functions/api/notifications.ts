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

    const res = await env.DB.prepare(
      `SELECT * FROM notifications
       WHERE recipient_user_id = ?
       ORDER BY created_at DESC
       LIMIT 60`
    )
      .bind(userId)
      .all();

    const notifications = res.results.map((n) => ({
      id: String(n.id),
      recipientUserId: String(n.recipient_user_id),
      groupId: String(n.group_id),
      groupName: String(n.group_name),
      transactionId: n.transaction_id ? String(n.transaction_id) : undefined,
      actorUserId: String(n.actor_user_id),
      actorName: String(n.actor_name),
      actorTag: String(n.actor_tag),
      eventType: String(n.event_type),
      title: String(n.title),
      message: String(n.message),
      isRead: Boolean(n.is_read),
      createdAt: String(n.created_at),
    }));

    return jsonResponse({ notifications });
  } catch (err) {
    return jsonResponse(
      {
        error: `خطا در دریافت اعلان‌ها: ${
          err instanceof Error ? err.message : String(err)
        }`,
      },
      500
    );
  }
};

export const onRequestPut: PagesFunction = async ({ request, env }) => {
  try {
    if (!env.DB) {
      return jsonResponse({ error: 'اتصال پایگاه داده D1 تعریف نشده است.' }, 503);
    }
    await ensureD1Schema(env.DB);

    const body = (await request.json()) as {
      userId: string;
      notificationId?: string;
      markAll?: boolean;
    };

    if (!body.userId) {
      return jsonResponse({ error: 'شناسه کاربر الزامی است.' }, 400);
    }

    if (body.markAll) {
      await env.DB.prepare(
        `UPDATE notifications SET is_read = 1 WHERE recipient_user_id = ?`
      )
        .bind(body.userId)
        .run();
    } else if (body.notificationId) {
      await env.DB.prepare(
        `UPDATE notifications SET is_read = 1 WHERE id = ? AND recipient_user_id = ?`
      )
        .bind(body.notificationId, body.userId)
        .run();
    }

    return jsonResponse({ ok: true });
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        error: `خطا در بروزرسانی اعلان‌ها: ${
          err instanceof Error ? err.message : String(err)
        }`,
      },
      500
    );
  }
};
