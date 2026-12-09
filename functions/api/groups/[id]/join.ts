import { jsonResponse, PagesFunction } from '../../_types';

export const onRequestPost: PagesFunction<{ id: string }> = async ({
  request,
  env,
  params,
}) => {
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

  const statements = [];

  if (body.mode === 'claim_existing' && body.targetParticipantId) {
    statements.push(
      env.DB.prepare(
        `UPDATE participants
         SET name = ?, linked_user_id = ?, linked_user_tag = ?, avatar_color = ?
         WHERE id = ? AND group_id = ?`
      ).bind(
        body.user.displayName,
        body.user.userId,
        body.user.tag,
        body.user.avatarColor,
        body.targetParticipantId,
        groupId
      )
    );
  } else {
    const newId = body.newParticipantId || `m-${Date.now()}`;
    statements.push(
      env.DB.prepare(
        `INSERT INTO participants (id, group_id, name, linked_user_id, linked_user_tag, avatar_color, is_admin, is_archived, default_percentage, default_shares)
         VALUES (?, ?, ?, ?, ?, ?, 0, 0, 0, 1)`
      ).bind(
        newId,
        groupId,
        body.user.displayName,
        body.user.userId,
        body.user.tag,
        body.user.avatarColor
      )
    );
  }

  const l = body.log;
  statements.push(
    env.DB.prepare(
      `INSERT INTO activity_logs (id, group_id, actor_member_id, actor_user_id, actor_name, actor_tag, action_type, target_title, description, timestamp)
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
