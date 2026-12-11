import {
  assertGroupNotArchived,
  ensureD1Schema,
  jsonResponse,
  PagesFunction,
} from '../../_types';

export const onRequestGet: PagesFunction<{ id: string }> = async ({
  env,
  params,
}) => {
  try {
    if (!env.DB) {
      return jsonResponse({ error: 'اتصال پایگاه داده D1 تعریف نشده است.' }, 503);
    }
    await ensureD1Schema(env.DB);

    const groupId = params.id;
    const res = await env.DB.prepare(
      `SELECT * FROM categories WHERE group_id = ? ORDER BY created_at ASC`
    )
      .bind(groupId)
      .all();

    const categories = res.results.map((c) => ({
      id: String(c.id),
      groupId: String(c.group_id),
      nameFa: String(c.name_fa),
      colorHex: String(c.color_hex || '#0d9488'),
      iconName: String(c.icon_name || 'receipt'),
      isDefault: Boolean(c.is_default),
      createdAt: String(c.created_at),
    }));

    return jsonResponse({ categories });
  } catch (err) {
    return jsonResponse(
      {
        error: `خطا در دریافت دسته‌بندی‌ها: ${
          err instanceof Error ? err.message : String(err)
        }`,
      },
      500
    );
  }
};

export const onRequestPost: PagesFunction<{ id: string }> = async ({
  request,
  env,
  params,
}) => {
  try {
    if (!env.DB) {
      return jsonResponse({ error: 'اتصال پایگاه داده D1 تعریف نشده است.' }, 503);
    }
    await ensureD1Schema(env.DB);

    const groupId = params.id;
    const lockedResponse = await assertGroupNotArchived(env.DB, groupId);
    if (lockedResponse) return lockedResponse;
    const body = (await request.json()) as {
      category: {
        id: string;
        nameFa: string;
        colorHex: string;
        iconName: string;
        isDefault?: boolean;
        createdAt?: string;
      };
      log?: {
        id: string;
        actorMemberId: string;
        actorUserId?: string;
        actorName: string;
        actorTag?: string;
        actionType: string;
        targetTitle: string;
        description: string;
        timestamp: string;
      };
    };

    const cat = body.category;
    if (!cat || !cat.id || !cat.nameFa?.trim()) {
      return jsonResponse({ error: 'نام دسته‌بندی الزامی است.' }, 400);
    }

    const statements = [
      env.DB.prepare(
        `INSERT INTO categories (id, group_id, name_fa, color_hex, icon_name, is_default, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id, group_id) DO UPDATE SET
           name_fa = excluded.name_fa,
           color_hex = excluded.color_hex,
           icon_name = excluded.icon_name`
      ).bind(
        cat.id,
        groupId,
        cat.nameFa.trim(),
        cat.colorHex || '#0d9488',
        cat.iconName || 'receipt',
        cat.isDefault ? 1 : 0,
        cat.createdAt || new Date().toISOString()
      ),
    ];

    if (body.log) {
      const l = body.log;
      statements.push(
        env.DB.prepare(
          `INSERT OR REPLACE INTO activity_logs (id, group_id, actor_member_id, actor_user_id, actor_name, actor_tag, action_type, target_title, description, timestamp)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          l.id,
          groupId,
          l.actorMemberId,
          l.actorUserId || null,
          l.actorName,
          l.actorTag || null,
          l.actionType,
          l.targetTitle,
          l.description,
          l.timestamp
        )
      );
    }

    await env.DB.batch(statements);
    return jsonResponse({ ok: true });
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        error: `خطا در افزودن دسته‌بندی در D1: ${
          err instanceof Error ? err.message : String(err)
        }`,
      },
      500
    );
  }
};

export const onRequestPut: PagesFunction<{ id: string }> = async ({
  request,
  env,
  params,
}) => {
  try {
    if (!env.DB) {
      return jsonResponse({ error: 'اتصال پایگاه داده D1 تعریف نشده است.' }, 503);
    }
    await ensureD1Schema(env.DB);

    const groupId = params.id;
    const lockedResponse = await assertGroupNotArchived(env.DB, groupId);
    if (lockedResponse) return lockedResponse;
    const body = (await request.json()) as {
      category: {
        id: string;
        nameFa: string;
        colorHex: string;
        iconName: string;
        isDefault?: boolean;
        createdAt?: string;
      };
      previousNameFa?: string;
      log?: {
        id: string;
        actorMemberId: string;
        actorUserId?: string;
        actorName: string;
        actorTag?: string;
        actionType: string;
        targetTitle: string;
        description: string;
        timestamp: string;
      };
    };

    const cat = body.category;
    if (!cat || !cat.id || !cat.nameFa?.trim()) {
      return jsonResponse({ error: 'اطلاعات دسته‌بندی نامعتبر است.' }, 400);
    }

    // Single transaction batch: Update `categories` AND propagate any legacy name references in `expenses` and `recurring_expenses` to the canonical category ID
    const statements = [
      env.DB.prepare(
        `INSERT INTO categories (id, group_id, name_fa, color_hex, icon_name, is_default, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id, group_id) DO UPDATE SET
           name_fa = excluded.name_fa,
           color_hex = excluded.color_hex,
           icon_name = excluded.icon_name`
      ).bind(
        cat.id,
        groupId,
        cat.nameFa.trim(),
        cat.colorHex || '#0d9488',
        cat.iconName || 'receipt',
        cat.isDefault ? 1 : 0,
        cat.createdAt || new Date().toISOString()
      ),
    ];

    if (body.previousNameFa && body.previousNameFa !== cat.id) {
      statements.push(
        env.DB.prepare(
          `UPDATE expenses SET category = ? WHERE group_id = ? AND (category = ? OR category = ?)`
        ).bind(cat.id, groupId, cat.id, body.previousNameFa),
        env.DB.prepare(
          `UPDATE recurring_expenses SET category = ? WHERE group_id = ? AND (category = ? OR category = ?)`
        ).bind(cat.id, groupId, cat.id, body.previousNameFa)
      );
    }

    if (body.log) {
      const l = body.log;
      statements.push(
        env.DB.prepare(
          `INSERT OR REPLACE INTO activity_logs (id, group_id, actor_member_id, actor_user_id, actor_name, actor_tag, action_type, target_title, description, timestamp)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          l.id,
          groupId,
          l.actorMemberId,
          l.actorUserId || null,
          l.actorName,
          l.actorTag || null,
          l.actionType,
          l.targetTitle,
          l.description,
          l.timestamp
        )
      );
    }

    await env.DB.batch(statements);
    return jsonResponse({ ok: true });
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        error: `خطا در ویرایش دسته‌بندی در D1: ${
          err instanceof Error ? err.message : String(err)
        }`,
      },
      500
    );
  }
};

export const onRequestDelete: PagesFunction<{ id: string }> = async ({
  request,
  env,
  params,
}) => {
  try {
    if (!env.DB) {
      return jsonResponse({ error: 'اتصال پایگاه داده D1 تعریف نشده است.' }, 503);
    }
    await ensureD1Schema(env.DB);

    const groupId = params.id;
    const lockedResponse = await assertGroupNotArchived(env.DB, groupId);
    if (lockedResponse) return lockedResponse;
    const url = new URL(request.url);
    const categoryId = url.searchParams.get('categoryId');

    if (!categoryId) {
      return jsonResponse({ error: 'شناسه دسته‌بندی الزامی است.' }, 400);
    }

    // Strict Deletion Guard: Check both `expenses` (including soft-deleted/trash items) and `recurring_expenses`
    const [expUseRow, recUseRow] = await Promise.all([
      env.DB.prepare(
        `SELECT COUNT(*) as cnt FROM expenses WHERE group_id = ? AND category = ?`
      )
        .bind(groupId, categoryId)
        .first<{ cnt: number }>(),
      env.DB.prepare(
        `SELECT COUNT(*) as cnt FROM recurring_expenses WHERE group_id = ? AND category = ?`
      )
        .bind(groupId, categoryId)
        .first<{ cnt: number }>(),
    ]);

    const totalUsed = Number(expUseRow?.cnt || 0) + Number(recUseRow?.cnt || 0);
    if (totalUsed > 0) {
      return jsonResponse(
        {
          ok: false,
          error:
            'این دسته‌بندی دارای تراکنش ثبت‌شده است و قابل حذف نیست؛ می‌توانید آن را ویرایش کنید',
        },
        400
      );
    }

    await env.DB.prepare(
      `DELETE FROM categories WHERE id = ? AND group_id = ?`
    )
      .bind(categoryId, groupId)
      .run();

    return jsonResponse({ ok: true });
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        error: `خطا در حذف دسته‌بندی از D1: ${
          err instanceof Error ? err.message : String(err)
        }`,
      },
      500
    );
  }
};
