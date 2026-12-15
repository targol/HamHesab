import {
  assertGroupNotArchived,
  ensureD1Schema,
  jsonResponse,
  PagesFunction,
} from '../../_types';

const ALLOWED_SPLIT_METHODS = new Set([
  'equal',
  'exact',
  'percentage',
  'shares',
  'itemized',
]);

function sanitizePayers(
  rawPayers: unknown
): Array<{ memberId: string; amount: number }> | null {
  if (!Array.isArray(rawPayers) || rawPayers.length === 0) return null;
  const cleaned: Array<{ memberId: string; amount: number }> = [];
  for (const p of rawPayers) {
    if (!p || typeof p !== 'object') continue;
    const rec = p as Record<string, unknown>;
    const memberId = typeof rec.memberId === 'string' ? rec.memberId.trim() : '';
    const amount = Number(rec.amount);
    if (!memberId || !Number.isFinite(amount) || amount <= 0) continue;
    cleaned.push({ memberId, amount });
  }
  return cleaned.length > 0 ? cleaned : null;
}

function serializeItemizedData(
  raw: unknown
): { ok: true; value: string | null } | { ok: false } {
  if (raw === undefined || raw === null) {
    return { ok: true, value: null };
  }
  if (typeof raw !== 'object') {
    return { ok: false };
  }
  const serialized = JSON.stringify(raw);
  if (serialized.length > 65536) {
    return { ok: false };
  }
  return { ok: true, value: serialized };
}

function sanitizeSplits(
  rawSplits: unknown
): Array<{
  memberId: string;
  amount: number;
  percentage?: number;
  shares?: number;
}> | null {
  if (!Array.isArray(rawSplits) || rawSplits.length === 0) return null;
  const cleaned: Array<{
    memberId: string;
    amount: number;
    percentage?: number;
    shares?: number;
  }> = [];
  for (const s of rawSplits) {
    if (!s || typeof s !== 'object') return null;
    const rec = s as Record<string, unknown>;
    const memberId = typeof rec.memberId === 'string' ? rec.memberId.trim() : '';
    const amount = Number(rec.amount);
    if (!memberId || !Number.isFinite(amount) || amount < 0) return null;
    cleaned.push({
      memberId,
      amount,
      percentage:
        rec.percentage !== undefined && rec.percentage !== null && Number.isFinite(Number(rec.percentage))
          ? Number(rec.percentage)
          : undefined,
      shares:
        rec.shares !== undefined && rec.shares !== null && Number.isFinite(Number(rec.shares))
          ? Number(rec.shares)
          : undefined,
    });
  }
  return cleaned.length > 0 ? cleaned : null;
}

function sanitizeClientId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 128) return null;
  if (!/^[A-Za-z0-9._:-]+$/.test(trimmed)) return null;
  return trimmed;
}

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
    const body = (await request.json()) as {
      transaction?: {
        id: string;
        clientId?: string;
        type: string;
        title: string;
        category: string;
        amount: number;
        currency: string;
        exchangeRate: number;
        baseAmount: number;
        date: string;
        persianMonthKey?: string;
        payers: unknown[];
        splitMethod: string;
        splits: Array<{
          memberId: string;
          amount: number;
          percentage?: number;
          shares?: number;
        }>;
        itemizedData?: unknown;
        note?: string;
        createdByMemberId: string;
        createdByUserId?: string;
        createdAt: string;
        recurringTemplateId?: string;
      };
      recurringTemplate?: {
        id: string;
        title: string;
        category: string;
        amount: number;
        currency: string;
        payerMemberId: string;
        splitMethod: string;
        dayOfMonth: number;
        lastGeneratedMonthKey?: string;
      };
      log?: {
        id: string;
        actorMemberId: string;
        actorUserId?: string;
        actorName: string;
        actorTag?: string;
        actionType: string;
        targetTitle: string;
        oldAmountBase?: number;
        newAmountBase?: number;
        currency?: string;
        description: string;
        timestamp: string;
      };
      notifications?: Array<{
        id: string;
        recipientUserId: string;
        groupId: string;
        groupName: string;
        transactionId?: string;
        actorUserId: string;
        actorName: string;
        actorTag: string;
        eventType: string;
        title: string;
        message: string;
        createdAt: string;
      }>;
    };

    const safeClientId = body.transaction
      ? sanitizeClientId(body.transaction.clientId)
      : null;

    // Idempotency check: if a transaction with the same (group_id, client_id) already exists,
    // return it cleanly without inserting a duplicate record.
    if (safeClientId) {
      const existing = await env.DB.prepare(
        `SELECT id FROM expenses WHERE group_id = ? AND client_id = ? LIMIT 1`
      )
        .bind(groupId, safeClientId)
        .first<{ id?: string }>();
      if (existing && existing.id) {
        return jsonResponse({
          ok: true,
          deduplicated: true,
          transactionId: String(existing.id),
          clientId: safeClientId,
        });
      }
    }

    // Verify group exists before attempting write (gives clear 404 logical error to offline sync queue)
    const groupRow = await env.DB.prepare(
      `SELECT id FROM groups WHERE id = ? LIMIT 1`
    )
      .bind(groupId)
      .first<{ id?: string }>();
    if (!groupRow) {
      return jsonResponse(
        {
          ok: false,
          error: 'این گروه دیگر وجود ندارد یا حذف شده است.',
        },
        404
      );
    }

    const lockedResponse = await assertGroupNotArchived(env.DB, groupId);
    if (lockedResponse) return lockedResponse;

    const statements = [];

    if (body.transaction) {
      const tx = body.transaction;
      if (tx.type !== 'expense' && tx.type !== 'transfer') {
        return jsonResponse(
          { ok: false, error: 'نوع تراکنش نامعتبر است.' },
          400
        );
      }
      if (!tx.id || typeof tx.id !== 'string' || !tx.title || typeof tx.title !== 'string' || !tx.title.trim()) {
        return jsonResponse(
          { ok: false, error: 'شناسه و عنوان تراکنش الزامی است.' },
          400
        );
      }
      const amountNum = Number(tx.amount);
      const baseAmountNum = Number(tx.baseAmount);
      const exchangeRateNum = Number(tx.exchangeRate);
      if (
        !Number.isFinite(amountNum) ||
        amountNum <= 0 ||
        !Number.isFinite(baseAmountNum) ||
        baseAmountNum <= 0 ||
        !Number.isFinite(exchangeRateNum) ||
        exchangeRateNum <= 0
      ) {
        return jsonResponse(
          { ok: false, error: 'مبلغ تراکنش و نرخ تبدیل باید عددی مثبت باشد.' },
          400
        );
      }
      const safePayers = sanitizePayers(tx.payers);
      if (!safePayers) {
        return jsonResponse(
          { ok: false, error: 'اطلاعات پرداخت‌کنندگان نامعتبر است.' },
          400
        );
      }
      const safeSplits = sanitizeSplits(tx.splits);
      if (!safeSplits) {
        return jsonResponse(
          { ok: false, error: 'اطلاعات تقسیم هزینه بین اعضا نامعتبر است.' },
          400
        );
      }
      const safeSplitMethod = ALLOWED_SPLIT_METHODS.has(String(tx.splitMethod))
        ? String(tx.splitMethod)
        : 'equal';
      const serializedItems = serializeItemizedData(
        safeSplitMethod === 'itemized' ? tx.itemizedData : null
      );
      if (!serializedItems.ok) {
        return jsonResponse(
          { ok: false, error: 'ساختار آیتم‌های فاکتور نامعتبر است.' },
          400
        );
      }

      statements.push(
        env.DB.prepare(
          `INSERT OR REPLACE INTO expenses (id, group_id, type, title, category, amount, currency, exchange_rate, base_amount, date, persian_month_key, payers_json, split_method, items_json, note, created_by_member_id, created_by_user_id, created_at, is_deleted, recurring_template_id, client_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
        ).bind(
          tx.id,
          groupId,
          tx.type,
          tx.title.trim(),
          tx.category,
          amountNum,
          tx.currency,
          exchangeRateNum,
          baseAmountNum,
          tx.date,
          tx.persianMonthKey || null,
          JSON.stringify(safePayers),
          safeSplitMethod,
          serializedItems.value,
          tx.note || null,
          tx.createdByMemberId,
          tx.createdByUserId || null,
          tx.createdAt,
          tx.recurringTemplateId || null,
          safeClientId
        )
      );

      for (const s of safeSplits) {
        statements.push(
          env.DB.prepare(
            `INSERT OR REPLACE INTO expense_splits (expense_id, group_id, member_id, amount, percentage, shares)
             VALUES (?, ?, ?, ?, ?, ?)`
          ).bind(
            tx.id,
            groupId,
            s.memberId,
            s.amount,
            s.percentage ?? null,
            s.shares ?? null
          )
        );
      }
    }

    if (body.recurringTemplate) {
      const r = body.recurringTemplate;
      statements.push(
        env.DB.prepare(
          `INSERT INTO recurring_expenses (id, group_id, title, category, amount, currency, payer_member_id, split_method, day_of_month, last_generated_month_key)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET last_generated_month_key = excluded.last_generated_month_key`
        ).bind(
          r.id,
          groupId,
          r.title,
          r.category,
          r.amount,
          r.currency,
          r.payerMemberId,
          r.splitMethod,
          r.dayOfMonth,
          r.lastGeneratedMonthKey || null
        )
      );
    }

    if (body.log) {
      const l = body.log;
      statements.push(
        env.DB.prepare(
          `INSERT OR REPLACE INTO activity_logs (id, group_id, actor_member_id, actor_user_id, actor_name, actor_tag, action_type, target_title, old_amount_base, new_amount_base, currency, description, timestamp)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          l.id,
          groupId,
          l.actorMemberId,
          l.actorUserId || null,
          l.actorName,
          l.actorTag || null,
          l.actionType,
          l.targetTitle,
          l.oldAmountBase ?? null,
          l.newAmountBase ?? null,
          l.currency || null,
          l.description,
          l.timestamp
        )
      );
    }

    if (Array.isArray(body.notifications)) {
      for (const n of body.notifications) {
        statements.push(
          env.DB.prepare(
            `INSERT OR REPLACE INTO notifications (id, recipient_user_id, group_id, group_name, transaction_id, actor_user_id, actor_name, actor_tag, event_type, title, message, is_read, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
          ).bind(
            n.id,
            n.recipientUserId,
            n.groupId,
            n.groupName,
            n.transactionId || null,
            n.actorUserId,
            n.actorName,
            n.actorTag,
            n.eventType,
            n.title,
            n.message,
            n.createdAt
          )
        );
      }
    }

    if (statements.length > 0) {
      await env.DB.batch(statements);
    }
    return jsonResponse({
      ok: true,
      transactionId: body.transaction?.id,
      clientId: safeClientId || undefined,
    });
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        error: `خطا در ثبت تراکنش در D1: ${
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
    const groupRow = await env.DB.prepare(
      `SELECT id FROM groups WHERE id = ? LIMIT 1`
    )
      .bind(groupId)
      .first<{ id?: string }>();
    if (!groupRow) {
      return jsonResponse(
        { ok: false, error: 'این گروه دیگر وجود ندارد یا حذف شده است.' },
        404
      );
    }

    const lockedResponse = await assertGroupNotArchived(env.DB, groupId);
    if (lockedResponse) return lockedResponse;
    const body = (await request.json()) as {
      transaction: {
        id: string;
        type: string;
        title: string;
        category: string;
        amount: number;
        currency: string;
        exchangeRate: number;
        baseAmount: number;
        date: string;
        persianMonthKey?: string;
        payers: unknown[];
        splitMethod: string;
        splits: Array<{
          memberId: string;
          amount: number;
          percentage?: number;
          shares?: number;
        }>;
        itemizedData?: unknown;
        note?: string;
        updatedAt?: string;
        isDeleted?: boolean;
        deletedAt?: string;
        deletedByMemberId?: string;
      };
      log?: {
        id: string;
        actorMemberId: string;
        actorUserId?: string;
        actorName: string;
        actorTag?: string;
        actionType: string;
        targetTitle: string;
        oldAmountBase?: number;
        newAmountBase?: number;
        currency?: string;
        description: string;
        timestamp: string;
      };
      notifications?: Array<{
        id: string;
        recipientUserId: string;
        groupId: string;
        groupName: string;
        transactionId?: string;
        actorUserId: string;
        actorName: string;
        actorTag: string;
        eventType: string;
        title: string;
        message: string;
        createdAt: string;
      }>;
    };

    const tx = body.transaction;
    if (!tx || (tx.type !== 'expense' && tx.type !== 'transfer')) {
      return jsonResponse(
        { ok: false, error: 'نوع تراکنش نامعتبر است.' },
        400
      );
    }
    if (!tx.id || typeof tx.id !== 'string' || !tx.title || typeof tx.title !== 'string' || !tx.title.trim()) {
      return jsonResponse(
        { ok: false, error: 'شناسه و عنوان تراکنش الزامی است.' },
        400
      );
    }
    const amountNum = Number(tx.amount);
    const baseAmountNum = Number(tx.baseAmount);
    const exchangeRateNum = Number(tx.exchangeRate);
    if (
      !Number.isFinite(amountNum) ||
      amountNum <= 0 ||
      !Number.isFinite(baseAmountNum) ||
      baseAmountNum <= 0 ||
      !Number.isFinite(exchangeRateNum) ||
      exchangeRateNum <= 0
    ) {
      return jsonResponse(
        { ok: false, error: 'مبلغ تراکنش و نرخ تبدیل باید عددی مثبت باشد.' },
        400
      );
    }
    const safePayers = sanitizePayers(tx.payers);
    if (!safePayers) {
      return jsonResponse(
        { ok: false, error: 'اطلاعات پرداخت‌کنندگان نامعتبر است.' },
        400
      );
    }
    const safeSplits = sanitizeSplits(tx.splits);
    if (!safeSplits) {
      return jsonResponse(
        { ok: false, error: 'اطلاعات تقسیم هزینه بین اعضا نامعتبر است.' },
        400
      );
    }
    const safeSplitMethod = ALLOWED_SPLIT_METHODS.has(String(tx.splitMethod))
      ? String(tx.splitMethod)
      : 'equal';
    const serializedItems = serializeItemizedData(
      safeSplitMethod === 'itemized' ? tx.itemizedData : null
    );
    if (!serializedItems.ok) {
      return jsonResponse(
        { ok: false, error: 'ساختار آیتم‌های فاکتور نامعتبر است.' },
        400
      );
    }

    const statements = [
      env.DB.prepare(
        `UPDATE expenses
         SET type = ?, title = ?, category = ?, amount = ?, currency = ?, exchange_rate = ?, base_amount = ?, date = ?, persian_month_key = ?, payers_json = ?, split_method = ?, items_json = ?, note = ?, updated_at = ?, is_deleted = ?, deleted_at = ?, deleted_by_member_id = ?
         WHERE id = ? AND group_id = ?`
      ).bind(
        tx.type,
        tx.title.trim(),
        tx.category,
        amountNum,
        tx.currency,
        exchangeRateNum,
        baseAmountNum,
        tx.date,
        tx.persianMonthKey || null,
        JSON.stringify(safePayers),
        safeSplitMethod,
        serializedItems.value,
        tx.note || null,
        tx.updatedAt || new Date().toISOString(),
        tx.isDeleted ? 1 : 0,
        tx.deletedAt || null,
        tx.deletedByMemberId || null,
        tx.id,
        groupId
      ),
      env.DB.prepare(
        `DELETE FROM expense_splits WHERE expense_id = ? AND group_id = ?`
      ).bind(tx.id, groupId),
    ];

    for (const s of safeSplits) {
      statements.push(
        env.DB.prepare(
          `INSERT INTO expense_splits (expense_id, group_id, member_id, amount, percentage, shares)
           VALUES (?, ?, ?, ?, ?, ?)`
        ).bind(
          tx.id,
          groupId,
          s.memberId,
          s.amount,
          s.percentage ?? null,
          s.shares ?? null
        )
      );
    }

    if (body.log) {
      const l = body.log;
      statements.push(
        env.DB.prepare(
          `INSERT OR REPLACE INTO activity_logs (id, group_id, actor_member_id, actor_user_id, actor_name, actor_tag, action_type, target_title, old_amount_base, new_amount_base, currency, description, timestamp)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          l.id,
          groupId,
          l.actorMemberId,
          l.actorUserId || null,
          l.actorName,
          l.actorTag || null,
          l.actionType,
          l.targetTitle,
          l.oldAmountBase ?? null,
          l.newAmountBase ?? null,
          l.currency || null,
          l.description,
          l.timestamp
        )
      );
    }

    if (Array.isArray(body.notifications)) {
      for (const n of body.notifications) {
        statements.push(
          env.DB.prepare(
            `INSERT OR REPLACE INTO notifications (id, recipient_user_id, group_id, group_name, transaction_id, actor_user_id, actor_name, actor_tag, event_type, title, message, is_read, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
          ).bind(
            n.id,
            n.recipientUserId,
            n.groupId,
            n.groupName,
            n.transactionId || null,
            n.actorUserId,
            n.actorName,
            n.actorTag,
            n.eventType,
            n.title,
            n.message,
            n.createdAt
          )
        );
      }
    }

    await env.DB.batch(statements);
    return jsonResponse({ ok: true });
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        error: `خطا در ویرایش تراکنش در D1: ${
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
    const transactionId = url.searchParams.get('transactionId');
    const recurringId = url.searchParams.get('recurringId');

    if (transactionId) {
      await env.DB.batch([
        env.DB.prepare(
          `DELETE FROM expense_splits WHERE expense_id = ? AND group_id = ?`
        ).bind(transactionId, groupId),
        env.DB.prepare(
          `DELETE FROM expenses WHERE id = ? AND group_id = ?`
        ).bind(transactionId, groupId),
      ]);
      return jsonResponse({ ok: true });
    }

    if (recurringId) {
      await env.DB.prepare(
        `DELETE FROM recurring_expenses WHERE id = ? AND group_id = ?`
      )
        .bind(recurringId, groupId)
        .run();
      return jsonResponse({ ok: true });
    }

    return jsonResponse({ error: 'پارامتر حذف نامعتبر است.' }, 400);
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        error: `خطا در حذف مورد از D1: ${
          err instanceof Error ? err.message : String(err)
        }`,
      },
      500
    );
  }
};
