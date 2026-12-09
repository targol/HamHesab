import {
  AppNotification,
  Group,
  NotificationEventType,
  UserProfile,
} from '../types';

export interface CreateGroupEventInput {
  group: Group;
  allUsers: UserProfile[];
  actor: UserProfile;
  eventType: NotificationEventType;
  title: string;
  message: string;
  transactionId?: string;
}

/**
 * Notification Service Interface
 * Abstracted with async methods so it can be replaced with Firebase Cloud Messaging (FCM)
 * or Supabase Realtime + Web Push without changing application components.
 */
export interface INotificationService {
  createNotificationsForGroupEvent(
    input: CreateGroupEventInput
  ): Promise<AppNotification[]>;
  requestBrowserPermission(): Promise<NotificationPermission | 'unsupported'>;
  sendBrowserNotificationIfAllowed(
    user: UserProfile,
    title: string,
    body: string
  ): Promise<void>;
}

class LocalNotificationService implements INotificationService {
  async createNotificationsForGroupEvent(
    input: CreateGroupEventInput
  ): Promise<AppNotification[]> {
    const { group, allUsers, actor, eventType, title, message, transactionId } =
      input;

    // Find all unique linkedUserIds in this group except the actor
    const recipientUserIds = new Set<string>();
    for (const member of group.members) {
      if (
        member.linkedUserId &&
        member.linkedUserId !== actor.userId &&
        !member.isArchived
      ) {
        recipientUserIds.add(member.linkedUserId);
      }
    }

    const created: AppNotification[] = [];
    const nowIso = new Date().toISOString();

    for (const recipientId of recipientUserIds) {
      const recipientProfile = allUsers.find((u) => u.userId === recipientId);
      // Respect per-group mute setting
      if (
        recipientProfile &&
        recipientProfile.mutedGroupIds?.includes(group.id)
      ) {
        continue;
      }

      const notif: AppNotification = {
        id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        recipientUserId: recipientId,
        groupId: group.id,
        groupName: group.name,
        transactionId,
        actorUserId: actor.userId,
        actorName: actor.displayName,
        actorTag: actor.tag,
        eventType,
        title,
        message,
        isRead: false,
        createdAt: nowIso,
      };
      created.push(notif);
    }

    // Trigger browser notification if enabled on this device
    if (created.length > 0 && actor.browserNotificationsEnabled) {
      await this.sendBrowserNotificationIfAllowed(
        actor,
        `${group.name}: ${title}`,
        message
      );
    }

    return created;
  }

  async requestBrowserPermission(): Promise<
    NotificationPermission | 'unsupported'
  > {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    if (window.Notification.permission === 'granted') {
      return 'granted';
    }
    try {
      const permission = await window.Notification.requestPermission();
      return permission;
    } catch {
      return 'denied';
    }
  }

  async sendBrowserNotificationIfAllowed(
    user: UserProfile,
    title: string,
    body: string
  ): Promise<void> {
    if (
      typeof window === 'undefined' ||
      !('Notification' in window) ||
      !user.browserNotificationsEnabled
    ) {
      return;
    }
    if (window.Notification.permission === 'granted') {
      try {
        new window.Notification(title, {
          body,
          dir: 'rtl',
          lang: 'fa',
        });
      } catch {
        // Ignore in restricted iframe contexts
      }
    }
  }
}

export const notificationService: INotificationService =
  new LocalNotificationService();
