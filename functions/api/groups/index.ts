import { jsonResponse, PagesFunction } from '../_types';

export const onRequestGet: PagesFunction = async ({ request, env }) => {
  const url = new URL(request.url);
  const userId = url.searchParams.get('userId');
  const inviteCode = url.searchParams.get('inviteCode');

  // Lookup single group by inviteCode for the "Join Group via Invite Code" modal
  if (inviteCode) {
    const groupRow = await env.DB.prepare(
      `SELECT * FROM groups WHERE UPPER(invite_code) = UPPER(?)`
    )
      .bind(inviteCode.trim())
      .first();

    if (!groupRow) {
      return jsonResponse({ group: null }, 404);
    }

    const membersRes = await env.DB.prepare(
      `SELECT * FROM participants WHERE group_id = ?`
    )
      .bind(groupRow.id)
      .all();

    return jsonResponse({
      group: {
        id: groupRow.id,
        inviteCode: groupRow.invite_code,
        name: groupRow.name,
        description: groupRow.description || undefined,
        type: groupRow.type,
        baseCurrency: groupRow.base_currency,
        permissionMode: groupRow.permission_mode,
        defaultSplitMethod: groupRow.default_split_method,
        creatorUserId: groupRow.creator_user_id,
        isArchived: Boolean(groupRow.is_archived),
        archivedAt: groupRow.archived_at || undefined,
        createdAt: groupRow.created_at,
        activeMemberId: String(membersRes.results[0]?.id || ''),
        members: membersRes.results.map((m) => ({
          id: m.id,
          name: m.name,
          linkedUserId: m.linked_user_id || undefined,
          linkedUserTag: m.linked_user_tag || undefined,
          avatarColor: m.avatar_color || undefined,
          isAdmin: Boolean(m.is_admin),
          isArchived: Boolean(m.is_archived),
          defaultPercentage: Number(m.default_percentage || 0),
          defaultShares: Number(m.default_shares || 1),
        })),
      },
    });
  }

  if (!userId) {
    return jsonResponse({ error: 'شناسه کاربر الزامی است.' }, 400);
  }

  // Strict Group Isolation: Only select groups where userId is a linked participant
  const groupsRes = await env.DB.prepare(
    `SELECT DISTINCT g.*
     FROM groups g
     INNER JOIN participants p ON p.group_id = g.id
     WHERE p.linked_user_id = ?
     ORDER BY g.created_at DESC`
  )
    .bind(userId)
    .all();

  const groups = [];
  const allTransactions = [];
  const allRecurring = [];
  const allLogs = [];

  for (const gRow of groupsRes.results) {
    const groupId = String(gRow.id);

    const [membersRes, expensesRes, splitsRes, recRes, logsRes] = await Promise.all([
      env.DB.prepare(`SELECT * FROM participants WHERE group_id = ?`).bind(groupId).all(),
      env.DB.prepare(`SELECT * FROM expenses WHERE group_id = ? ORDER BY created_at DESC`)
        .bind(groupId)
        .all(),
      env.DB.prepare(`SELECT * FROM expense_splits WHERE group_id = ?`).bind(groupId).all(),
      env.DB.prepare(`SELECT * FROM recurring_expenses WHERE group_id = ?`).bind(groupId).all(),
      env.DB.prepare(
        `SELECT * FROM activity_logs WHERE group_id = ? ORDER BY timestamp DESC LIMIT 100`
      )
        .bind(groupId)
        .all(),
    ]);

    const members = membersRes.results.map((m) => ({
      id: String(m.id),
      name: String(m.name),
      linkedUserId: m.linked_user_id ? String(m.linked_user_id) : undefined,
      linkedUserTag: m.linked_user_tag ? String(m.linked_user_tag) : undefined,
      avatarColor: m.avatar_color ? String(m.avatar_color) : undefined,
      isAdmin: Boolean(m.is_admin),
      isArchived: Boolean(m.is_archived),
      defaultPercentage: Number(m.default_percentage || 0),
      defaultShares: Number(m.default_shares || 1),
    }));

    const mySlot = members.find((m) => m.linkedUserId === userId) || members[0];

    groups.push({
      id: groupId,
      inviteCode: String(gRow.invite_code),
      name: String(gRow.name),
      description: gRow.description ? String(gRow.description) : undefined,
      type: String(gRow.type),
      baseCurrency: String(gRow.base_currency),
      permissionMode: String(gRow.permission_mode),
      defaultSplitMethod: String(gRow.default_split_method),
      creatorUserId: String(gRow.creator_user_id),
      isArchived: Boolean(gRow.is_archived),
      archivedAt: gRow.archived_at ? String(gRow.archived_at) : undefined,
      createdAt: String(gRow.created_at),
      activeMemberId: mySlot ? mySlot.id : '',
      members,
    });

    const splitsByExpense = new Map<string, unknown[]>();
    for (const s of splitsRes.results) {
      const expId = String(s.expense_id);
      const list = splitsByExpense.get(expId) || [];
      list.push({
        memberId: String(s.member_id),
        amount: Number(s.amount),
        percentage: s.percentage !== null ? Number(s.percentage) : undefined,
        shares: s.shares !== null ? Number(s.shares) : undefined,
      });
      splitsByExpense.set(expId, list);
    }

    for (const e of expensesRes.results) {
      const expId = String(e.id);
      allTransactions.push({
        id: expId,
        groupId,
        type: String(e.type),
        title: String(e.title),
        category: String(e.category),
        amount: Number(e.amount),
        currency: String(e.currency),
        exchangeRate: Number(e.exchange_rate || 1),
        baseAmount: Number(e.base_amount),
        date: String(e.date),
        persianMonthKey: e.persian_month_key ? String(e.persian_month_key) : undefined,
        payers: JSON.parse(String(e.payers_json || '[]')),
        splitMethod: String(e.split_method),
        splits: splitsByExpense.get(expId) || [],
        note: e.note ? String(e.note) : undefined,
        createdByMemberId: String(e.created_by_member_id),
        createdByUserId: e.created_by_user_id ? String(e.created_by_user_id) : undefined,
        createdAt: String(e.created_at),
        updatedAt: e.updated_at ? String(e.updated_at) : undefined,
        isDeleted: Boolean(e.is_deleted),
        deletedAt: e.deleted_at ? String(e.deleted_at) : undefined,
        deletedByMemberId: e.deleted_by_member_id ? String(e.deleted_by_member_id) : undefined,
        recurringTemplateId: e.recurring_template_id
          ? String(e.recurring_template_id)
          : undefined,
      });
    }

    for (const r of recRes.results) {
      allRecurring.push({
        id: String(r.id),
        groupId,
        title: String(r.title),
        category: String(r.category),
        amount: Number(r.amount),
        currency: String(r.currency),
        payerMemberId: String(r.payer_member_id),
        splitMethod: String(r.split_method),
        dayOfMonth: Number(r.day_of_month || 1),
        lastGeneratedMonthKey: r.last_generated_month_key
          ? String(r.last_generated_month_key)
          : undefined,
      });
    }

    for (const l of logsRes.results) {
      allLogs.push({
        id: String(l.id),
        groupId,
        actorMemberId: String(l.actor_member_id),
        actorUserId: l.actor_user_id ? String(l.actor_user_id) : undefined,
        actorName: String(l.actor_name),
        actorTag: l.actor_tag ? String(l.actor_tag) : undefined,
        actionType: String(l.action_type),
        targetTitle: String(l.target_title),
        oldAmountBase: l.old_amount_base !== null ? Number(l.old_amount_base) : undefined,
        newAmountBase: l.new_amount_base !== null ? Number(l.new_amount_base) : undefined,
        currency: l.currency ? String(l.currency) : undefined,
        description: String(l.description),
        timestamp: String(l.timestamp),
      });
    }
  }

  return jsonResponse({
    groups,
    transactions: allTransactions,
    recurringTemplates: allRecurring,
    activityLogs: allLogs,
  });
};

export const onRequestPost: PagesFunction = async ({ request, env }) => {
  const body = (await request.json()) as {
    group: {
      id: string;
      inviteCode: string;
      name: string;
      description?: string;
      type: string;
      baseCurrency: string;
      permissionMode: string;
      defaultSplitMethod: string;
      creatorUserId: string;
      isArchived?: boolean;
      createdAt: string;
      members: Array<{
        id: string;
        name: string;
        linkedUserId?: string;
        linkedUserTag?: string;
        avatarColor?: string;
        isAdmin?: boolean;
        isArchived?: boolean;
        defaultPercentage?: number;
        defaultShares?: number;
      }>;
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

  const g = body.group;
  const statements = [
    env.DB.prepare(
      `INSERT INTO groups (id, invite_code, name, description, type, base_currency, permission_mode, default_split_method, creator_user_id, is_archived, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      g.id,
      g.inviteCode,
      g.name,
      g.description || null,
      g.type,
      g.baseCurrency,
      g.permissionMode,
      g.defaultSplitMethod,
      g.creatorUserId,
      g.isArchived ? 1 : 0,
      g.createdAt
    ),
  ];

  for (const m of g.members) {
    statements.push(
      env.DB.prepare(
        `INSERT INTO participants (id, group_id, name, linked_user_id, linked_user_tag, avatar_color, is_admin, is_archived, default_percentage, default_shares)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        m.id,
        g.id,
        m.name,
        m.linkedUserId || null,
        m.linkedUserTag || null,
        m.avatarColor || null,
        m.isAdmin ? 1 : 0,
        m.isArchived ? 1 : 0,
        m.defaultPercentage ?? 0,
        m.defaultShares ?? 1
      )
    );
  }

  if (body.log) {
    const l = body.log;
    statements.push(
      env.DB.prepare(
        `INSERT INTO activity_logs (id, group_id, actor_member_id, actor_user_id, actor_name, actor_tag, action_type, target_title, description, timestamp)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        l.id,
        g.id,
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
};

export const onRequestPut: PagesFunction = async ({ request, env }) => {
  const body = (await request.json()) as {
    group: {
      id: string;
      inviteCode: string;
      name: string;
      description?: string;
      baseCurrency: string;
      permissionMode: string;
      isArchived?: boolean;
      archivedAt?: string;
      members: Array<{
        id: string;
        name: string;
        linkedUserId?: string;
        linkedUserTag?: string;
        avatarColor?: string;
        isAdmin?: boolean;
        isArchived?: boolean;
        defaultPercentage?: number;
        defaultShares?: number;
      }>;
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
    notifications?: Array<{
      id: string;
      recipientUserId: string;
      groupId: string;
      groupName: string;
      actorUserId: string;
      actorName: string;
      actorTag: string;
      eventType: string;
      title: string;
      message: string;
      createdAt: string;
    }>;
  };

  const g = body.group;
  const statements = [
    env.DB.prepare(
      `UPDATE groups
       SET invite_code = ?, name = ?, description = ?, base_currency = ?, permission_mode = ?, is_archived = ?, archived_at = ?
       WHERE id = ?`
    ).bind(
      g.inviteCode,
      g.name,
      g.description || null,
      g.baseCurrency,
      g.permissionMode,
      g.isArchived ? 1 : 0,
      g.archivedAt || null,
      g.id
    ),
    env.DB.prepare(`DELETE FROM participants WHERE group_id = ?`).bind(g.id),
  ];

  for (const m of g.members) {
    statements.push(
      env.DB.prepare(
        `INSERT INTO participants (id, group_id, name, linked_user_id, linked_user_tag, avatar_color, is_admin, is_archived, default_percentage, default_shares)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        m.id,
        g.id,
        m.name,
        m.linkedUserId || null,
        m.linkedUserTag || null,
        m.avatarColor || null,
        m.isAdmin ? 1 : 0,
        m.isArchived ? 1 : 0,
        m.defaultPercentage ?? 0,
        m.defaultShares ?? 1
      )
    );
  }

  if (body.log) {
    const l = body.log;
    statements.push(
      env.DB.prepare(
        `INSERT INTO activity_logs (id, group_id, actor_member_id, actor_user_id, actor_name, actor_tag, action_type, target_title, description, timestamp)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        l.id,
        g.id,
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

  if (Array.isArray(body.notifications)) {
    for (const n of body.notifications) {
      statements.push(
        env.DB.prepare(
          `INSERT INTO notifications (id, recipient_user_id, group_id, group_name, actor_user_id, actor_name, actor_tag, event_type, title, message, is_read, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
        ).bind(
          n.id,
          n.recipientUserId,
          n.groupId,
          n.groupName,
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
};

export const onRequestDelete: PagesFunction = async ({ request, env }) => {
  const url = new URL(request.url);
  const groupId = url.searchParams.get('groupId');
  const userId = url.searchParams.get('userId');

  if (!groupId || !userId) {
    return jsonResponse({ error: 'شناسه گروه و کاربر الزامی است.' }, 400);
  }

  const groupRow = await env.DB.prepare(
    `SELECT creator_user_id FROM groups WHERE id = ?`
  )
    .bind(groupId)
    .first();

  if (!groupRow) {
    return jsonResponse({ error: 'گروه یافت نشد.' }, 404);
  }

  if (String(groupRow.creator_user_id) !== userId) {
    return jsonResponse(
      { error: 'فقط سازنده گروه اجازه حذف دائمی گروه را دارد.' },
      403
    );
  }

  // Cascade delete all records for this group in D1
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM expense_splits WHERE group_id = ?`).bind(groupId),
    env.DB.prepare(`DELETE FROM expenses WHERE group_id = ?`).bind(groupId),
    env.DB.prepare(`DELETE FROM recurring_expenses WHERE group_id = ?`).bind(groupId),
    env.DB.prepare(`DELETE FROM activity_logs WHERE group_id = ?`).bind(groupId),
    env.DB.prepare(`DELETE FROM notifications WHERE group_id = ?`).bind(groupId),
    env.DB.prepare(`DELETE FROM participants WHERE group_id = ?`).bind(groupId),
    env.DB.prepare(`DELETE FROM groups WHERE id = ?`).bind(groupId),
  ]);

  return jsonResponse({ ok: true });
};
