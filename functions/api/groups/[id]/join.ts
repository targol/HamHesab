import { ensureD1Schema, jsonResponse, PagesFunction } from '../../_types';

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
      user: {
        userId: string;
        displayName: string;
        tag: string;
        avatarColor: string;
      };
      mode: 'claim_existing' | 'join_as_new';
      targetParticipantId?: string;
      newParticipantId?: string;
      joinedAt?: string;
      log: {
        id: string;
        actorMemberId: string;
        actorUserId: string;
        actorName: string;
        actorTag: string;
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

    const joinedAtIso = body.joinedAt || new Date().toISOString();

    const statements = [
      // Ensure the joining user exists in `users` table first
      env.DB.prepare(
        `INSERT INTO users (user_id, display_name, tag, avatar_color, muted_group_ids, browser_notifications_enabled, created_at)
         VALUES (?, ?, ?, ?, '[]', 0, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           display_name = excluded.display_name,
           tag = excluded.tag,
           avatar_color = excluded.avatar_color`
      ).bind(
        body.user.userId,
        body.user.displayName,
        body.user.tag,
        body.user.avatarColor || '#0d9488',
        joinedAtIso
      ),
    ];

    if (body.mode === 'claim_existing' && body.targetParticipantId) {
      statements.push(
        env.DB.prepare(
          `UPDATE participants
           SET name = ?, linked_user_id = ?, linked_user_tag = ?, avatar_color = ?, joined_at = ?
           WHERE id = ? AND group_id = ?`
        ).bind(
          body.user.displayName,
          body.user.userId,
          body.user.tag,
          body.user.avatarColor,
          joinedAtIso,
          body.targetParticipantId,
          groupId
        )
      );
    } else {
      const newId = body.newParticipantId || `m-${Date.now()}`;
      statements.push(
        env.DB.prepare(
          `INSERT OR REPLACE INTO participants (id, group_id, name, linked_user_id, linked_user_tag, avatar_color, is_admin, is_archived, default_percentage, default_shares, joined_at)
           VALUES (?, ?, ?, ?, ?, ?, 0, 0, 0, 1, ?)`
        ).bind(
          newId,
          groupId,
          body.user.displayName,
          body.user.userId,
          body.user.tag,
          body.user.avatarColor,
          joinedAtIso
        )
      );
    }

    const l = body.log;
    statements.push(
      env.DB.prepare(
        `INSERT OR REPLACE INTO activity_logs (id, group_id, actor_member_id, actor_user_id, actor_name, actor_tag, action_type, target_title, description, timestamp)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        l.id,
        groupId,
        l.actorMemberId,
        l.actorUserId,
        l.actorName,
        l.actorTag,
        l.actionType,
        l.targetTitle,
        l.description,
        l.timestamp
      )
    );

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
    return jsonResponse({ ok: true, joinedAt: joinedAtIso });
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        error: `خطا در پیوستن به گروه در D1: ${
          err instanceof Error ? err.message : String(err)
        }`,
      },
      500
    );
  }
};
