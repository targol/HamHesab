import {
  ActivityLogItem,
  AppDatabase,
  AppNotification,
  Group,
  RecurringExpenseTemplate,
  Transaction,
  UserProfile,
} from '../types';

const STORAGE_KEY = 'hamhesab_production_v1';

/**
 * Clean Production Initial State — ZERO Demo Data, ZERO Fake Users.
 * Starts with an empty database so first launch prompts frictionless onboarding.
 */
const CLEAN_PRODUCTION_DB: AppDatabase = {
  users: [],
  currentUserId: '',
  hasCompletedOnboarding: false,
  groups: [],
  transactions: [],
  recurringTemplates: [],
  activityLogs: [],
  notifications: [],
  selectedGroupId: '',
};

export interface IStorageService {
  isCloudflareD1Connected(): boolean;
  loadDatabase(): Promise<AppDatabase>;
  saveDatabase(db: AppDatabase): Promise<void>;
  syncUserProfile(user: UserProfile): Promise<void>;
  lookupGroupByInviteCode(inviteCode: string): Promise<Group | null>;
  createGroupInCloud(group: Group, log: ActivityLogItem): Promise<void>;
  updateGroupInCloud(
    group: Group,
    log?: ActivityLogItem,
    notifications?: AppNotification[]
  ): Promise<void>;
  deleteGroupInCloud(groupId: string, userId: string): Promise<void>;
  joinGroupInCloud(
    groupId: string,
    user: UserProfile,
    mode: 'claim_existing' | 'join_as_new',
    targetParticipantId: string | undefined,
    newParticipantId: string | undefined,
    log: ActivityLogItem,
    notifications: AppNotification[]
  ): Promise<void>;
  createExpenseInCloud(
    groupId: string,
    payload: {
      transaction?: Transaction;
      recurringTemplate?: RecurringExpenseTemplate;
      log?: ActivityLogItem;
      notifications?: AppNotification[];
    }
  ): Promise<void>;
  updateExpenseInCloud(
    groupId: string,
    payload: {
      transaction: Transaction;
      log?: ActivityLogItem;
      notifications?: AppNotification[];
    }
  ): Promise<void>;
  deleteExpenseOrRecurringInCloud(
    groupId: string,
    params: { transactionId?: string; recurringId?: string }
  ): Promise<void>;
  pollNotificationsFromCloud(userId: string): Promise<AppNotification[] | null>;
  markNotificationsReadInCloud(
    userId: string,
    opts: { notificationId?: string; markAll?: boolean }
  ): Promise<void>;
  exportGroupJson(groupId: string): Promise<string>;
  importGroupJson(jsonString: string): Promise<{ db: AppDatabase; importedGroup: Group }>;
}

class SmartCloudflareD1StorageService implements IStorageService {
  private d1Available = false;

  isCloudflareD1Connected(): boolean {
    return this.d1Available;
  }

  private getLocalDb(): AppDatabase {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(CLEAN_PRODUCTION_DB));
        return structuredClone(CLEAN_PRODUCTION_DB);
      }
      const parsed = JSON.parse(raw) as AppDatabase;
      return {
        users: Array.isArray(parsed.users) ? parsed.users : [],
        currentUserId: parsed.currentUserId || '',
        hasCompletedOnboarding: Boolean(parsed.hasCompletedOnboarding),
        groups: Array.isArray(parsed.groups) ? parsed.groups : [],
        transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
        recurringTemplates: Array.isArray(parsed.recurringTemplates)
          ? parsed.recurringTemplates
          : [],
        activityLogs: Array.isArray(parsed.activityLogs) ? parsed.activityLogs : [],
        notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
        selectedGroupId: parsed.selectedGroupId || '',
      };
    } catch {
      return structuredClone(CLEAN_PRODUCTION_DB);
    }
  }

  private setLocalDb(db: AppDatabase): void {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  }

  private async apiFetch<T>(url: string, init?: RequestInit): Promise<T | null> {
    try {
      const res = await fetch(url, {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          ...(init?.headers || {}),
        },
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        // Vite preview server returned HTML fallback instead of Cloudflare Pages Function
        this.d1Available = false;
        return null;
      }
      if (!res.ok) {
        this.d1Available = true;
        return null;
      }
      this.d1Available = true;
      return (await res.json()) as T;
    } catch {
      this.d1Available = false;
      return null;
    }
  }

  async loadDatabase(): Promise<AppDatabase> {
    const local = this.getLocalDb();
    if (!local.currentUserId) {
      // Check if /api/notifications responds with JSON to detect D1 status
      await this.apiFetch('/api/notifications?userId=probe');
      return local;
    }

    // Try syncing isolated groups & notifications from Cloudflare D1
    const [groupsData, notifsData] = await Promise.all([
      this.apiFetch<{
        groups: Group[];
        transactions: Transaction[];
        recurringTemplates: RecurringExpenseTemplate[];
        activityLogs: ActivityLogItem[];
      }>(`/api/groups?userId=${encodeURIComponent(local.currentUserId)}`),
      this.apiFetch<{ notifications: AppNotification[] }>(
        `/api/notifications?userId=${encodeURIComponent(local.currentUserId)}`
      ),
    ]);

    if (groupsData && Array.isArray(groupsData.groups)) {
      const merged: AppDatabase = {
        ...local,
        groups: groupsData.groups,
        transactions: groupsData.transactions || [],
        recurringTemplates: groupsData.recurringTemplates || [],
        activityLogs: groupsData.activityLogs || [],
        notifications: notifsData?.notifications || local.notifications,
        selectedGroupId:
          local.selectedGroupId &&
          groupsData.groups.some((g) => g.id === local.selectedGroupId)
            ? local.selectedGroupId
            : groupsData.groups[0]?.id || '',
      };
      this.setLocalDb(merged);
      return merged;
    }

    return local;
  }

  async saveDatabase(db: AppDatabase): Promise<void> {
    this.setLocalDb(db);
  }

  async syncUserProfile(user: UserProfile): Promise<void> {
    await this.apiFetch('/api/users', {
      method: 'POST',
      body: JSON.stringify(user),
    });
  }

  async lookupGroupByInviteCode(inviteCode: string): Promise<Group | null> {
    const cloudRes = await this.apiFetch<{ group: Group | null }>(
      `/api/groups?inviteCode=${encodeURIComponent(inviteCode.trim())}`
    );
    if (cloudRes?.group) {
      return cloudRes.group;
    }
    const local = this.getLocalDb();
    return (
      local.groups.find(
        (g) => g.inviteCode.toUpperCase() === inviteCode.trim().toUpperCase()
      ) || null
    );
  }

  async createGroupInCloud(group: Group, log: ActivityLogItem): Promise<void> {
    await this.apiFetch('/api/groups', {
      method: 'POST',
      body: JSON.stringify({ group, log }),
    });
  }

  async updateGroupInCloud(
    group: Group,
    log?: ActivityLogItem,
    notifications?: AppNotification[]
  ): Promise<void> {
    await this.apiFetch('/api/groups', {
      method: 'PUT',
      body: JSON.stringify({ group, log, notifications }),
    });
  }

  async deleteGroupInCloud(groupId: string, userId: string): Promise<void> {
    await this.apiFetch(
      `/api/groups?groupId=${encodeURIComponent(groupId)}&userId=${encodeURIComponent(
        userId
      )}`,
      { method: 'DELETE' }
    );
  }

  async joinGroupInCloud(
    groupId: string,
    user: UserProfile,
    mode: 'claim_existing' | 'join_as_new',
    targetParticipantId: string | undefined,
    newParticipantId: string | undefined,
    log: ActivityLogItem,
    notifications: AppNotification[]
  ): Promise<void> {
    await this.apiFetch(`/api/groups/${encodeURIComponent(groupId)}/join`, {
      method: 'POST',
      body: JSON.stringify({
        user,
        mode,
        targetParticipantId,
        newParticipantId,
        log,
        notifications,
      }),
    });
  }

  async createExpenseInCloud(
    groupId: string,
    payload: {
      transaction?: Transaction;
      recurringTemplate?: RecurringExpenseTemplate;
      log?: ActivityLogItem;
      notifications?: AppNotification[];
    }
  ): Promise<void> {
    await this.apiFetch(`/api/groups/${encodeURIComponent(groupId)}/expenses`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async updateExpenseInCloud(
    groupId: string,
    payload: {
      transaction: Transaction;
      log?: ActivityLogItem;
      notifications?: AppNotification[];
    }
  ): Promise<void> {
    await this.apiFetch(`/api/groups/${encodeURIComponent(groupId)}/expenses`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  async deleteExpenseOrRecurringInCloud(
    groupId: string,
    params: { transactionId?: string; recurringId?: string }
  ): Promise<void> {
    const qs = new URLSearchParams();
    if (params.transactionId) qs.set('transactionId', params.transactionId);
    if (params.recurringId) qs.set('recurringId', params.recurringId);
    await this.apiFetch(
      `/api/groups/${encodeURIComponent(groupId)}/expenses?${qs.toString()}`,
      { method: 'DELETE' }
    );
  }

  async pollNotificationsFromCloud(
    userId: string
  ): Promise<AppNotification[] | null> {
    if (!userId) return null;
    const res = await this.apiFetch<{ notifications: AppNotification[] }>(
      `/api/notifications?userId=${encodeURIComponent(userId)}`
    );
    return res?.notifications || null;
  }

  async markNotificationsReadInCloud(
    userId: string,
    opts: { notificationId?: string; markAll?: boolean }
  ): Promise<void> {
    await this.apiFetch('/api/notifications', {
      method: 'PUT',
      body: JSON.stringify({ userId, ...opts }),
    });
  }

  async exportGroupJson(groupId: string): Promise<string> {
    const db = this.getLocalDb();
    const group = db.groups.find((g) => g.id === groupId);
    if (!group) throw new Error('گروه مورد نظر یافت نشد.');

    const payload = {
      version: 3,
      exportedAt: new Date().toISOString(),
      group,
      transactions: db.transactions.filter((t) => t.groupId === groupId),
      recurringTemplates: db.recurringTemplates.filter((r) => r.groupId === groupId),
      activityLogs: db.activityLogs.filter((l) => l.groupId === groupId),
    };

    return JSON.stringify(payload, null, 2);
  }

  async importGroupJson(
    jsonString: string
  ): Promise<{ db: AppDatabase; importedGroup: Group }> {
    const parsed = JSON.parse(jsonString);
    if (
      !parsed ||
      !parsed.group ||
      !parsed.group.id ||
      !Array.isArray(parsed.group.members)
    ) {
      throw new Error('ساختار داده گروه معتبر نیست.');
    }

    const db = this.getLocalDb();
    const importedGroup: Group = parsed.group;
    const incomingTxs: Transaction[] = Array.isArray(parsed.transactions)
      ? parsed.transactions
      : [];
    const incomingRecs: RecurringExpenseTemplate[] = Array.isArray(
      parsed.recurringTemplates
    )
      ? parsed.recurringTemplates
      : [];
    const incomingLogs: ActivityLogItem[] = Array.isArray(parsed.activityLogs)
      ? parsed.activityLogs
      : [];

    const currentUser = db.users.find((u) => u.userId === db.currentUserId);
    const alreadyLinked = importedGroup.members.some(
      (m) => m.linkedUserId === db.currentUserId
    );
    if (!alreadyLinked && currentUser && importedGroup.members.length > 0) {
      importedGroup.members[0].linkedUserId = currentUser.userId;
      importedGroup.members[0].linkedUserTag = currentUser.tag;
    }

    const existingIndex = db.groups.findIndex((g) => g.id === importedGroup.id);
    if (existingIndex >= 0) {
      db.groups[existingIndex] = importedGroup;
    } else {
      db.groups.unshift(importedGroup);
    }

    db.transactions = [
      ...db.transactions.filter((t) => t.groupId !== importedGroup.id),
      ...incomingTxs,
    ];
    db.recurringTemplates = [
      ...db.recurringTemplates.filter((r) => r.groupId !== importedGroup.id),
      ...incomingRecs,
    ];
    db.activityLogs = [
      ...db.activityLogs.filter((l) => l.groupId !== importedGroup.id),
      ...incomingLogs,
    ];
    db.selectedGroupId = importedGroup.id;

    this.setLocalDb(db);
    return { db, importedGroup };
  }
}

export const storageService: IStorageService =
  new SmartCloudflareD1StorageService();
