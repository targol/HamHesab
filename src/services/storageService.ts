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

export interface CloudSyncResult<T = unknown> {
  ok: boolean;
  mode: 'd1' | 'local';
  data?: T | null;
  error?: string;
}

export interface IStorageService {
  isCloudflareD1Connected(): boolean;
  loadDatabase(): Promise<AppDatabase>;
  saveDatabase(db: AppDatabase): Promise<void>;
  syncUserProfile(user: UserProfile): Promise<CloudSyncResult>;
  lookupGroupByInviteCode(inviteCode: string): Promise<Group | null>;
  createGroupInCloud(
    group: Group,
    creator: UserProfile,
    log: ActivityLogItem
  ): Promise<CloudSyncResult>;
  updateGroupInCloud(
    group: Group,
    log?: ActivityLogItem,
    notifications?: AppNotification[]
  ): Promise<CloudSyncResult>;
  deleteGroupInCloud(groupId: string, userId: string): Promise<CloudSyncResult>;
  joinGroupInCloud(
    groupId: string,
    user: UserProfile,
    mode: 'claim_existing' | 'join_as_new',
    targetParticipantId: string | undefined,
    newParticipantId: string | undefined,
    log: ActivityLogItem,
    notifications: AppNotification[]
  ): Promise<CloudSyncResult>;
  createExpenseInCloud(
    groupId: string,
    payload: {
      transaction?: Transaction;
      recurringTemplate?: RecurringExpenseTemplate;
      log?: ActivityLogItem;
      notifications?: AppNotification[];
    }
  ): Promise<CloudSyncResult>;
  updateExpenseInCloud(
    groupId: string,
    payload: {
      transaction: Transaction;
      log?: ActivityLogItem;
      notifications?: AppNotification[];
    }
  ): Promise<CloudSyncResult>;
  deleteExpenseOrRecurringInCloud(
    groupId: string,
    params: { transactionId?: string; recurringId?: string }
  ): Promise<CloudSyncResult>;
  pollNotificationsFromCloud(userId: string): Promise<AppNotification[] | null>;
  markNotificationsReadInCloud(
    userId: string,
    opts: { notificationId?: string; markAll?: boolean }
  ): Promise<void>;
  exportGroupJson(groupId: string): Promise<string>;
  importGroupJson(
    jsonString: string
  ): Promise<{ db: AppDatabase; importedGroup: Group }>;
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
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    } catch {
      // Ignore quota errors
    }
  }

  private async apiRequest<T>(
    url: string,
    init?: RequestInit
  ): Promise<CloudSyncResult<T>> {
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
        // Vite preview server or static host returned HTML instead of Cloudflare Pages Function
        this.d1Available = false;
        return { ok: true, mode: 'local', data: null };
      }

      const json = (await res.json().catch(() => null)) as
        | (T & { error?: string; ok?: boolean })
        | null;

      if (!res.ok || (json && json.ok === false)) {
        this.d1Available = true;
        return {
          ok: false,
          mode: 'd1',
          data: null,
          error:
            json?.error ||
            `خطای سرور (${res.status}) در ارتباط با پایگاه داده کلودفلر D1`,
        };
      }

      this.d1Available = true;
      return { ok: true, mode: 'd1', data: json as T };
    } catch {
      // Network unreachable -> cleanly fall back to localStorage
      this.d1Available = false;
      return { ok: true, mode: 'local', data: null };
    }
  }

  async loadDatabase(): Promise<AppDatabase> {
    const local = this.getLocalDb();
    if (!local.currentUserId) {
      await this.apiRequest('/api/notifications?userId=probe');
      return local;
    }

    const [groupsRes, notifsRes] = await Promise.all([
      this.apiRequest<{
        groups: Group[];
        transactions: Transaction[];
        recurringTemplates: RecurringExpenseTemplate[];
        activityLogs: ActivityLogItem[];
      }>(`/api/groups?userId=${encodeURIComponent(local.currentUserId)}`),
      this.apiRequest<{ notifications: AppNotification[] }>(
        `/api/notifications?userId=${encodeURIComponent(local.currentUserId)}`
      ),
    ]);

    if (groupsRes.ok && groupsRes.mode === 'd1' && groupsRes.data && Array.isArray(groupsRes.data.groups)) {
      const cloudGroups = groupsRes.data.groups;
      const cloudGroupIds = new Set(cloudGroups.map((g) => g.id));

      // Preserve any local groups created offline or not yet in cloud so a created group is never lost
      const unsyncedLocalGroups = local.groups.filter(
        (lg) => !cloudGroupIds.has(lg.id)
      );
      const mergedGroups = [...unsyncedLocalGroups, ...cloudGroups];

      // Background sync any unsynced local groups to D1
      const currentUser = local.users.find((u) => u.userId === local.currentUserId);
      if (currentUser && unsyncedLocalGroups.length > 0) {
        for (const ug of unsyncedLocalGroups) {
          this.apiRequest('/api/groups', {
            method: 'POST',
            body: JSON.stringify({ creator: currentUser, group: ug }),
          });
        }
      }

      const cloudTxs = groupsRes.data.transactions || [];
      const cloudTxIds = new Set(cloudTxs.map((t) => t.id));
      const unsyncedLocalTxs = local.transactions.filter(
        (lt) => !cloudTxIds.has(lt.id) && unsyncedLocalGroups.some((g) => g.id === lt.groupId)
      );

      const cloudLogs = groupsRes.data.activityLogs || [];
      const cloudLogIds = new Set(cloudLogs.map((l) => l.id));
      const unsyncedLocalLogs = local.activityLogs.filter(
        (ll) => !cloudLogIds.has(ll.id)
      );

      const merged: AppDatabase = {
        ...local,
        groups: mergedGroups,
        transactions: [...unsyncedLocalTxs, ...cloudTxs],
        recurringTemplates:
          groupsRes.data.recurringTemplates || local.recurringTemplates,
        activityLogs: [...unsyncedLocalLogs, ...cloudLogs],
        notifications: notifsRes.data?.notifications || local.notifications,
        selectedGroupId:
          local.selectedGroupId &&
          mergedGroups.some((g) => g.id === local.selectedGroupId)
            ? local.selectedGroupId
            : mergedGroups[0]?.id || '',
      };
      this.setLocalDb(merged);
      return merged;
    }

    return local;
  }

  async saveDatabase(db: AppDatabase): Promise<void> {
    this.setLocalDb(db);
  }

  async syncUserProfile(user: UserProfile): Promise<CloudSyncResult> {
    return this.apiRequest('/api/users', {
      method: 'POST',
      body: JSON.stringify(user),
    });
  }

  async lookupGroupByInviteCode(inviteCode: string): Promise<Group | null> {
    const cloudRes = await this.apiRequest<{ group: Group | null }>(
      `/api/groups?inviteCode=${encodeURIComponent(inviteCode.trim())}`
    );
    if (cloudRes.data?.group) {
      return cloudRes.data.group;
    }
    const local = this.getLocalDb();
    return (
      local.groups.find(
        (g) => g.inviteCode.toUpperCase() === inviteCode.trim().toUpperCase()
      ) || null
    );
  }

  async createGroupInCloud(
    group: Group,
    creator: UserProfile,
    log: ActivityLogItem
  ): Promise<CloudSyncResult> {
    return this.apiRequest('/api/groups', {
      method: 'POST',
      body: JSON.stringify({ creator, group, log }),
    });
  }

  async updateGroupInCloud(
    group: Group,
    log?: ActivityLogItem,
    notifications?: AppNotification[]
  ): Promise<CloudSyncResult> {
    return this.apiRequest('/api/groups', {
      method: 'PUT',
      body: JSON.stringify({ group, log, notifications }),
    });
  }

  async deleteGroupInCloud(
    groupId: string,
    userId: string
  ): Promise<CloudSyncResult> {
    return this.apiRequest(
      `/api/groups?groupId=${encodeURIComponent(
        groupId
      )}&userId=${encodeURIComponent(userId)}`,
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
  ): Promise<CloudSyncResult> {
    return this.apiRequest(`/api/groups/${encodeURIComponent(groupId)}/join`, {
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
  ): Promise<CloudSyncResult> {
    return this.apiRequest(
      `/api/groups/${encodeURIComponent(groupId)}/expenses`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  }

  async updateExpenseInCloud(
    groupId: string,
    payload: {
      transaction: Transaction;
      log?: ActivityLogItem;
      notifications?: AppNotification[];
    }
  ): Promise<CloudSyncResult> {
    return this.apiRequest(
      `/api/groups/${encodeURIComponent(groupId)}/expenses`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      }
    );
  }

  async deleteExpenseOrRecurringInCloud(
    groupId: string,
    params: { transactionId?: string; recurringId?: string }
  ): Promise<CloudSyncResult> {
    const qs = new URLSearchParams();
    if (params.transactionId) qs.set('transactionId', params.transactionId);
    if (params.recurringId) qs.set('recurringId', params.recurringId);
    return this.apiRequest(
      `/api/groups/${encodeURIComponent(groupId)}/expenses?${qs.toString()}`,
      { method: 'DELETE' }
    );
  }

  async pollNotificationsFromCloud(
    userId: string
  ): Promise<AppNotification[] | null> {
    if (!userId) return null;
    const res = await this.apiRequest<{ notifications: AppNotification[] }>(
      `/api/notifications?userId=${encodeURIComponent(userId)}`
    );
    return res.data?.notifications || null;
  }

  async markNotificationsReadInCloud(
    userId: string,
    opts: { notificationId?: string; markAll?: boolean }
  ): Promise<void> {
    await this.apiRequest('/api/notifications', {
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
      recurringTemplates: db.recurringTemplates.filter(
        (r) => r.groupId === groupId
      ),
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
