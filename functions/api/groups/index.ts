import { ensureD1Schema, jsonResponse, PagesFunction } from '../_types';

export const onRequestGet: PagesFunction = async ({ request, env }) => {
  try {
    if (!env.DB) {
      return jsonResponse(
        { error: 'اتصال پایگاه داده D1 (متغیر DB) در تنظیمات کلودفلر تعریف نشده است.' },
        503
      );
    }
    await ensureD1Schema(env.DB);

    const url = new URL(request.url);
    const userId = url.searchParams.get('userId');
    const inviteCode = url.searchParams.get('inviteCode');
    const metaQuery = url.searchParams.get('meta');

    const epochRow = await env.DB.prepare(
      `SELECT value FROM app_meta WHERE key = ? LIMIT 1`
    )
      .bind('db_reset_epoch')
      .first<{ value?: string }>()
      .catch(() => null);
    const dbEpoch = epochRow?.value ? String(epochRow.value) : '';

    if (metaQuery === 'epoch') {
      return jsonResponse({ ok: true, dbEpoch });
    }

    // Lookup single group by inviteCode for the "Join Group via Invite Code" modal
    if (inviteCode) {
      const cleanedInvite = inviteCode.trim();
      const groupRow = await env.DB.prepare(
        `SELECT * FROM groups WHERE REPLACE(UPPER(invite_code), '-', '') = REPLACE(UPPER(?), '-', '')`
      )
        .bind(cleanedInvite)
        .first();

      if (!groupRow) {
        return jsonResponse({ group: null }, 404);
      }

      const [membersRes, catsRes] = await Promise.all([
        env.DB.prepare(`SELECT * FROM participants WHERE group_id = ?`)
          .bind(groupRow.id)
          .all(),
        env.DB.prepare(`SELECT * FROM categories WHERE group_id = ? ORDER BY created_at ASC`)
          .bind(groupRow.id)
          .all(),
      ]);

      return jsonResponse({
        group: {
          id: groupRow.id,
          inviteCode: String(groupRow.invite_code || ''),
          name: groupRow.name,
          description: groupRow.description || undefined,
          baseCurrency: groupRow.base_currency,
          permissionMode: groupRow.permission_mode,
          defaultSplitMethod: groupRow.default_split_method,
          creatorUserId: groupRow.creator_user_id,
          isArchived: Boolean(groupRow.is_archived),
          archivedAt: groupRow.archived_at || undefined,
          createdAt: groupRow.created_at,
          activeMemberId: String(membersRes.results[0]?.id || ''),
          customCategories: catsRes.results.map((c) => ({
            id: String(c.id),
            groupId: String(c.group_id),
            nameFa: String(c.name_fa),
            colorHex: String(c.color_hex || '#0d9488'),
            iconName: String(c.icon_name || 'receipt'),
            isDefault: Boolean(c.is_default),
            createdAt: String(c.created_at),
          })),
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
            joinedAt: m.joined_at ? String(m.joined_at) : undefined,
          })),
        },
      });
    }

    if (!userId) {
      return jsonResponse({ error: 'شناسه کاربر الزامی است.' }, 400);
    }

    // Strict Group Isolation: Select groups where userId is creator OR linked participant
    const groupsRes = await env.DB.prepare(
      `SELECT DISTINCT g.*
       FROM groups g
       LEFT JOIN participants p ON p.group_id = g.id
       WHERE p.linked_user_id = ? OR g.creator_user_id = ?
       ORDER BY g.created_at DESC`
    )
      .bind(userId, userId)
      .all();

    const groups = [];
    const allTransactions = [];
    const allRecurring = [];
    const allLogs = [];

    for (const gRow of groupsRes.results) {
      const groupId = String(gRow.id);

      const [membersRes, catsRes, expensesRes, splitsRes, recRes, logsRes] =
        await Promise.all([
          env.DB.prepare(`SELECT * FROM participants WHERE group_id = ?`).bind(groupId).all(),
          env.DB.prepare(`SELECT * FROM categories WHERE group_id = ? ORDER BY created_at ASC`)
            .bind(groupId)
            .all(),
          env.DB.prepare(
            `SELECT * FROM expenses WHERE group_id = ? AND type IN ('expense', 'transfer') ORDER BY created_at DESC`
          )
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
        joinedAt: m.joined_at ? String(m.joined_at) : undefined,
      }));

      // If user left the group (not linked and not creator), skip
      const isMemberLinked = members.some((m) => m.linkedUserId === userId);
      if (!isMemberLinked && String(gRow.creator_user_id) !== userId) {
        continue;
      }

      const mySlot = members.find((m) => m.linkedUserId === userId) || members[0];
      const ensuredInviteCode =
        gRow.invite_code && String(gRow.invite_code).trim()
          ? String(gRow.invite_code).trim()
          : `HAM-${groupId.slice(-4).toUpperCase()}`;

      groups.push({
        id: groupId,
        inviteCode: ensuredInviteCode,
        name: String(gRow.name),
        description: gRow.description ? String(gRow.description) : undefined,
        baseCurrency: String(gRow.base_currency),
        permissionMode: String(gRow.permission_mode),
        defaultSplitMethod: String(gRow.default_split_method),
        creatorUserId: String(gRow.creator_user_id),
        isArchived: Boolean(gRow.is_archived),
        archivedAt: gRow.archived_at ? String(gRow.archived_at) : undefined,
        createdAt: String(gRow.created_at),
        activeMemberId: mySlot ? mySlot.id : '',
        customCategories:
          catsRes.results.length > 0
            ? catsRes.results.map((c) => ({
                id: String(c.id),
                groupId: String(c.group_id),
                nameFa: String(c.name_fa),
                colorHex: String(c.color_hex || '#0d9488'),
                iconName: String(c.icon_name || 'receipt'),
                isDefault: Boolean(c.is_default),
                createdAt: String(c.created_at),
              }))
            : undefined,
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
        let parsedPayers: Array<{ memberId: string; amount: number }> = [];
        try {
          const rawPayers = e.payers_json
            ? JSON.parse(String(e.payers_json))
            : [];
          if (Array.isArray(rawPayers)) {
            parsedPayers = rawPayers.filter(
              (p): p is { memberId: string; amount: number } =>
                Boolean(p) &&
                typeof p === 'object' &&
                typeof p.memberId === 'string' &&
                Number.isFinite(Number(p.amount))
            ).map((p) => ({
              memberId: p.memberId,
              amount: Number(p.amount),
            }));
          }
        } catch {
          parsedPayers = [];
        }
        // Backward compatibility if a legacy row has paid_by without payers_json
        if (parsedPayers.length === 0 && e.paid_by) {
          parsedPayers = [
            { memberId: String(e.paid_by), amount: Number(e.amount || 0) },
          ];
        }

        let parsedItemizedData: unknown = undefined;
        if (e.items_json) {
          try {
            const parsed = JSON.parse(String(e.items_json));
            if (parsed && typeof parsed === 'object') {
              parsedItemizedData = parsed;
            }
          } catch {
            parsedItemizedData = undefined;
          }
        }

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
          payers: parsedPayers,
          splitMethod: String(e.split_method),
          splits: splitsByExpense.get(expId) || [],
          itemizedData: parsedItemizedData,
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
          clientId: e.client_id ? String(e.client_id) : undefined,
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
      dbEpoch,
      groups,
      transactions: allTransactions,
      recurringTemplates: allRecurring,
      activityLogs: allLogs,
    });
  } catch (err) {
    return jsonResponse(
      {
        error: `خطا در دریافت اطلاعات گروه‌ها از D1: ${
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
      return jsonResponse(
        { error: 'اتصال پایگاه داده D1 (متغیر DB) در تنظیمات کلودفلر تعریف نشده است.' },
        503
      );
    }
    await ensureD1Schema(env.DB);

    const body = (await request.json()) as {
      creator?: {
        userId: string;
        displayName: string;
        tag: string;
        avatarColor?: string;
        mutedGroupIds?: string[];
        browserNotificationsEnabled?: boolean;
        createdAt?: string;
      };
      group: {
        id: string;
        inviteCode: string;
        name: string;
        description?: string;
        baseCurrency: string;
        permissionMode: string;
        defaultSplitMethod: string;
        creatorUserId: string;
        isArchived?: boolean;
        createdAt: string;
        customCategories?: Array<{
          id: string;
          nameFa: string;
          colorHex: string;
          iconName: string;
          isDefault?: boolean;
          createdAt?: string;
        }>;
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
          joinedAt?: string;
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

    const g = body?.group;
    if (!g || !g.id || !g.name) {
      return jsonResponse({ error: 'اطلاعات گروه نامعتبر یا ناقص است.' }, 400);
    }

    const creatorMember =
      g.members.find((m) => m.linkedUserId === g.creatorUserId) || g.members[0];
    const creatorUserId = body.creator?.userId || g.creatorUserId;
    const creatorDisplayName =
      body.creator?.displayName || creatorMember?.name || 'کاربر';
    const creatorTag =
      body.creator?.tag || creatorMember?.linkedUserTag || '1000';
    const creatorAvatarColor =
      body.creator?.avatarColor || creatorMember?.avatarColor || '#0d9488';
    const creatorCreatedAt =
      body.creator?.createdAt || g.createdAt || new Date().toISOString();
    const groupCreatedAt = g.createdAt || new Date().toISOString();

    const statements = [];

    // 1. Upsert creator's user record into `users` table FIRST
    if (creatorUserId) {
      statements.push(
        env.DB.prepare(
          `INSERT INTO users (user_id, display_name, tag, avatar_color, muted_group_ids, browser_notifications_enabled, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(user_id) DO UPDATE SET
             display_name = excluded.display_name,
             tag = excluded.tag,
             avatar_color = excluded.avatar_color`
        ).bind(
          creatorUserId,
          creatorDisplayName,
          creatorTag,
          creatorAvatarColor,
          JSON.stringify(body.creator?.mutedGroupIds || []),
          body.creator?.browserNotificationsEnabled ? 1 : 0,
          creatorCreatedAt
        )
      );
    }

    const safeBaseCurrency = (g.baseCurrency || 'IRT').trim().toUpperCase();
    const allowedSplitMethods = new Set(['equal', 'exact', 'percentage', 'shares']);
    const safeSplitMethod = allowedSplitMethods.has(String(g.defaultSplitMethod))
      ? String(g.defaultSplitMethod)
      : 'shares';

    statements.push(
      env.DB.prepare(
        `INSERT INTO groups (id, invite_code, name, description, base_currency, permission_mode, default_split_method, creator_user_id, is_archived, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           invite_code = excluded.invite_code,
           name = excluded.name,
           description = excluded.description,
           base_currency = excluded.base_currency,
           permission_mode = excluded.permission_mode,
           default_split_method = excluded.default_split_method`
      ).bind(
        g.id,
        g.inviteCode,
        g.name,
        g.description || null,
        safeBaseCurrency,
        g.permissionMode || 'open',
        safeSplitMethod,
        creatorUserId,
        g.isArchived ? 1 : 0,
        groupCreatedAt
      )
    );

    // 3. Insert all initial participants (recording `joined_at` for linked creator)
    for (let i = 0; i < g.members.length; i++) {
      const m = g.members[i];
      const isCreatorSlot =
        m.linkedUserId === creatorUserId || (i === 0 && !m.linkedUserId);
      statements.push(
        env.DB.prepare(
          `INSERT OR REPLACE INTO participants (id, group_id, name, linked_user_id, linked_user_tag, avatar_color, is_admin, is_archived, default_percentage, default_shares, joined_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          m.id,
          g.id,
          m.name,
          isCreatorSlot ? creatorUserId : m.linkedUserId || null,
          isCreatorSlot ? creatorTag : m.linkedUserTag || null,
          isCreatorSlot ? creatorAvatarColor : m.avatarColor || null,
          isCreatorSlot || m.isAdmin ? 1 : 0,
          m.isArchived ? 1 : 0,
          m.defaultPercentage ?? 0,
          m.defaultShares ?? 1,
          isCreatorSlot ? m.joinedAt || groupCreatedAt : m.joinedAt || null
        )
      );
    }

    // 4. Insert initial group categories
    if (Array.isArray(g.customCategories)) {
      for (const cat of g.customCategories) {
        statements.push(
          env.DB.prepare(
            `INSERT INTO categories (id, group_id, name_fa, color_hex, icon_name, is_default, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(id, group_id) DO UPDATE SET
               name_fa = excluded.name_fa,
               color_hex = excluded.color_hex,
               icon_name = excluded.icon_name`
          ).bind(
            cat.id,
            g.id,
            cat.nameFa,
            cat.colorHex || '#0d9488',
            cat.iconName || 'receipt',
            cat.isDefault ? 1 : 0,
            cat.createdAt || groupCreatedAt
          )
        );
      }
    }

    // 5. Insert initial activity log
    if (body.log) {
      const l = body.log;
      statements.push(
        env.DB.prepare(
          `INSERT OR REPLACE INTO activity_logs (id, group_id, actor_member_id, actor_user_id, actor_name, actor_tag, action_type, target_title, description, timestamp)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          l.id,
          g.id,
          l.actorMemberId,
          l.actorUserId || creatorUserId || null,
          l.actorName,
          l.actorTag || creatorTag || null,
          l.actionType,
          l.targetTitle,
          l.description,
          l.timestamp
        )
      );
    }

    await env.DB.batch(statements);
    return jsonResponse({ ok: true, groupId: g.id, inviteCode: g.inviteCode });
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        error: `خطا در ثبت گروه در پایگاه داده D1: ${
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
      return jsonResponse(
        { error: 'اتصال پایگاه داده D1 تعریف نشده است.' },
        503
      );
    }
    await ensureD1Schema(env.DB);

    const body = (await request.json()) as {
      group: {
        id: string;
        inviteCode: string;
        name: string;
        description?: string;
        baseCurrency: string;
        permissionMode: string;
        defaultSplitMethod?: string;
        isArchived?: boolean;
        archivedAt?: string;
        customCategories?: Array<{
          id: string;
          nameFa: string;
          colorHex: string;
          iconName: string;
          isDefault?: boolean;
          createdAt?: string;
        }>;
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
          joinedAt?: string;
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

    // Enforce server-side read-only lock: block mutations to archived groups unless explicitly unlocking (`isArchived === false`)
    const existingGroupRow = await env.DB.prepare(
      `SELECT is_archived FROM groups WHERE id = ?`
    )
      .bind(g.id)
      .first<{ is_archived?: number | null }>();
    const currentlyArchived = Number(existingGroupRow?.is_archived || 0) === 1;
    const wantsArchived = Boolean(g.isArchived);
    if (currentlyArchived && wantsArchived) {
      return jsonResponse(
        {
          ok: false,
          error:
            'این گروه آرشیو و قفل شده است؛ برای ویرایش ابتدا قفل گروه را باز کنید.',
        },
        403
      );
    }

    const allowedSplitMethods = new Set(['equal', 'exact', 'percentage', 'shares']);
    const safeSplitMethod = allowedSplitMethods.has(String(g.defaultSplitMethod))
      ? String(g.defaultSplitMethod)
      : 'shares';
    const statements = [
      env.DB.prepare(
        `UPDATE groups
         SET invite_code = ?, name = ?, description = ?, base_currency = ?, permission_mode = ?, default_split_method = ?, is_archived = ?, archived_at = ?
         WHERE id = ?`
      ).bind(
        g.inviteCode,
        g.name,
        g.description || null,
        g.baseCurrency,
        g.permissionMode,
        safeSplitMethod,
        g.isArchived ? 1 : 0,
        g.archivedAt || null,
        g.id
      ),
      env.DB.prepare(`DELETE FROM participants WHERE group_id = ?`).bind(g.id),
    ];

    for (const m of g.members) {
      statements.push(
        env.DB.prepare(
          `INSERT INTO participants (id, group_id, name, linked_user_id, linked_user_tag, avatar_color, is_admin, is_archived, default_percentage, default_shares, joined_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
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
          m.defaultShares ?? 1,
          m.joinedAt || null
        )
      );
    }

    if (Array.isArray(g.customCategories)) {
      for (const cat of g.customCategories) {
        statements.push(
          env.DB.prepare(
            `INSERT INTO categories (id, group_id, name_fa, color_hex, icon_name, is_default, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(id, group_id) DO UPDATE SET
               name_fa = excluded.name_fa,
               color_hex = excluded.color_hex,
               icon_name = excluded.icon_name`
          ).bind(
            cat.id,
            g.id,
            cat.nameFa,
            cat.colorHex || '#0d9488',
            cat.iconName || 'receipt',
            cat.isDefault ? 1 : 0,
            cat.createdAt || new Date().toISOString()
          )
        );
      }
    }

    if (body.log) {
      const l = body.log;
      statements.push(
        env.DB.prepare(
          `INSERT OR REPLACE INTO activity_logs (id, group_id, actor_member_id, actor_user_id, actor_name, actor_tag, action_type, target_title, description, timestamp)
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
            `INSERT OR REPLACE INTO notifications (id, recipient_user_id, group_id, group_name, actor_user_id, actor_name, actor_tag, event_type, title, message, is_read, created_at)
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
    return jsonResponse({ ok: true, inviteCode: g.inviteCode });
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        error: `خطا در بروزرسانی گروه: ${
          err instanceof Error ? err.message : String(err)
        }`,
      },
      500
    );
  }
};

export const onRequestDelete: PagesFunction = async ({ request, env }) => {
  try {
    if (!env.DB) {
      return jsonResponse(
        { error: 'اتصال پایگاه داده D1 تعریف نشده است.' },
        503
      );
    }
    await ensureD1Schema(env.DB);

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
      env.DB.prepare(`DELETE FROM categories WHERE group_id = ?`).bind(groupId),
      env.DB.prepare(`DELETE FROM activity_logs WHERE group_id = ?`).bind(groupId),
      env.DB.prepare(`DELETE FROM notifications WHERE group_id = ?`).bind(groupId),
      env.DB.prepare(`DELETE FROM participants WHERE group_id = ?`).bind(groupId),
      env.DB.prepare(`DELETE FROM groups WHERE id = ?`).bind(groupId),
    ]);

    return jsonResponse({ ok: true });
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        error: `خطا در حذف گروه: ${
          err instanceof Error ? err.message : String(err)
        }`,
      },
      500
    );
  }
};
