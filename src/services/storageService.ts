import {
  ActivityLogItem,
  AppDatabase,
  AppNotification,
  CustomCategory,
  Group,
  RecurringExpenseTemplate,
  Transaction,
  UserProfile,
} from '../types';
import { STORAGE_SCHEMA_VERSION } from '../version';
import {
  dateToPersianMonthKey,
  generateInviteCode,
  getDefaultGroupCategories,
} from '../utils/formatters';
import { offlineQueueService } from './offlineQueueService';

const STORAGE_KEY = 'hamhesab_production_v1';
const LAST_SYNCED_AT_KEY = 'hamhesab_last_synced_at_v1';
const DB_EPOCH_KEY = 'hamhesab_db_epoch_v1';

/**
 * Clean Production Initial State — ZERO Demo Data, ZERO Fake Users.
 * Starts with an empty database so first launch prompts frictionless onboarding.
 */
const CLEAN_PRODUCTION_DB: AppDatabase = {
  schemaVersion: STORAGE_SCHEMA_VERSION,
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

/**
 * Non-destructive local storage migration across app versions.
 * Preserves 100% of existing user identity, groups, transactions, and logs
 * while safely backfilling any newly added fields (createdAt, inviteCode, joinedAt, customCategories).
 */
export function migrateLocalStorage(rawParsed: Partial<AppDatabase>): AppDatabase {
  const now = new Date().toISOString();

  const users: UserProfile[] = Array.isArray(rawParsed.users)
    ? rawParsed.users.map((u) => ({
        ...u,
        createdAt: u.createdAt || now,
        mutedGroupIds: Array.isArray(u.mutedGroupIds) ? u.mutedGroupIds : [],
        browserNotificationsEnabled: Boolean(u.browserNotificationsEnabled),
      }))
    : [];

  const groups: Group[] = Array.isArray(rawParsed.groups)
    ? rawParsed.groups.map((rawGroup) => {
        const {
          type: _legacyType,
          group_type: _legacyGroupType,
          ...g
        } = rawGroup as Group & {
          type?: unknown;
          group_type?: unknown;
        };
        void _legacyType;
        void _legacyGroupType;
        return {
          ...g,
          inviteCode: g.inviteCode || generateInviteCode('HAM'),
          createdAt: g.createdAt || now,
          members: Array.isArray(g.members)
            ? g.members.map((m) => ({
                ...m,
                joinedAt:
                  m.joinedAt || (m.linkedUserId ? g.createdAt || now : undefined),
              }))
            : [],
          customCategories:
            Array.isArray(g.customCategories) && g.customCategories.length > 0
              ? g.customCategories
              : getDefaultGroupCategories(g.id),
        };
      })
    : [];

  const transactions: Transaction[] = Array.isArray(rawParsed.transactions)
    ? rawParsed.transactions
        .filter((t) => t.type === 'expense' || t.type === 'transfer')
        .map((t) => ({
          ...t,
          date:
            t.date || (t.createdAt ? t.createdAt.slice(0, 10) : now.slice(0, 10)),
          createdAt: t.createdAt || now,
          persianMonthKey:
            t.persianMonthKey ||
            dateToPersianMonthKey(t.date || t.createdAt || now),
        }))
    : [];

  return {
    schemaVersion: STORAGE_SCHEMA_VERSION,
    users,
    currentUserId: rawParsed.currentUserId || '',
    hasCompletedOnboarding: Boolean(rawParsed.hasCompletedOnboarding),
    groups,
    transactions,
    recurringTemplates: Array.isArray(rawParsed.recurringTemplates)
      ? rawParsed.recurringTemplates
      : [],
    activityLogs: Array.isArray(rawParsed.activityLogs) ? rawParsed.activityLogs : [],
    notifications: Array.isArray(rawParsed.notifications) ? rawParsed.notifications : [],
    selectedGroupId: rawParsed.selectedGroupId || '',
  };
}

export interface CloudSyncResult<T = unknown> {
  ok: boolean;
  mode: 'd1' | 'local';
  data?: T | null;
  error?: string;
  status?: number;
  isNetworkError?: boolean;
}

export interface IStorageService {
  isCloudflareD1Connected(): boolean;
  isLocalPreviewOnly(): boolean;
  getLastSyncedAt(): string | null;
  loadLocalDatabaseSync(): AppDatabase;
  loadDatabase(): Promise<AppDatabase>;
  saveDatabase(db: AppDatabase): Promise<void>;
  syncUserProfile(user: UserProfile): Promise<CloudSyncResult>;
  fetchUserProfileFromCloud(userId: string): Promise<UserProfile | null>;
  setUserCredentials(
    user: UserProfile,
    identifier: string,
    password: string,
    currentPassword?: string
  ): Promise<
    CloudSyncResult<{
      ok: boolean;
      loginIdentifier: string;
      recoveryCode?: string;
      mustChangePassword?: boolean;
    }>
  >;
  loginWithCredentials(
    identifier: string,
    password: string
  ): Promise<CloudSyncResult<{ ok: boolean; user: UserProfile }>>;
  resetPasswordWithRecoveryCode(
    identifier: string,
    recoveryCode: string,
    newPassword: string
  ): Promise<
    CloudSyncResult<{
      ok: boolean;
      recoveryCode: string;
      user: UserProfile;
    }>
  >;
  createDeviceLinkCode(
    user: UserProfile
  ): Promise<CloudSyncResult<{ ok: boolean; code: string; expiresAt: string }>>;
  redeemDeviceLinkCode(
    code: string
  ): Promise<CloudSyncResult<{ ok: boolean; user: UserProfile }>>;
  clearLocalSession(): AppDatabase;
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
  saveCategoryInCloud(
    groupId: string,
    category: CustomCategory,
    isEdit: boolean,
    previousNameFa?: string,
    log?: ActivityLogItem
  ): Promise<CloudSyncResult>;
  deleteCategoryInCloud(
    groupId: string,
    categoryId: string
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
  private nonD1LocalEnv = false;

  isCloudflareD1Connected(): boolean {
    return this.d1Available;
  }

  isLocalPreviewOnly(): boolean {
    return this.nonD1LocalEnv;
  }

  getLastSyncedAt(): string | null {
    try {
      return localStorage.getItem(LAST_SYNCED_AT_KEY);
    } catch {
      return null;
    }
  }

  private setLastSyncedAt(iso: string): void {
    try {
      localStorage.setItem(LAST_SYNCED_AT_KEY, iso);
    } catch {
      // Ignore quota errors
    }
  }

  private getStoredDbEpoch(): string {
    try {
      return localStorage.getItem(DB_EPOCH_KEY) || '';
    } catch {
      return '';
    }
  }

  private setStoredDbEpoch(epoch: string): void {
    try {
      if (epoch) {
        localStorage.setItem(DB_EPOCH_KEY, epoch);
      }
    } catch {
      // Ignore quota errors
    }
  }

  private clearAllStaleClientData(newEpoch: string): AppDatabase {
    const clean = structuredClone(CLEAN_PRODUCTION_DB);
    this.setLocalDb(clean);
    offlineQueueService.clearAll();
    try {
      localStorage.removeItem(LAST_SYNCED_AT_KEY);
    } catch {
      // Ignore storage errors
    }
    this.setStoredDbEpoch(newEpoch);
    return clean;
  }

  loadLocalDatabaseSync(): AppDatabase {
    const local = this.getLocalDb();
    if (!local.currentUserId) return local;
    return {
      ...local,
      transactions: offlineQueueService.reconcileWithTransactions(
        local.currentUserId,
        local.transactions,
        { pruneConfirmed: false }
      ),
    };
  }

  private getLocalDb(): AppDatabase {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(CLEAN_PRODUCTION_DB));
        return structuredClone(CLEAN_PRODUCTION_DB);
      }
      const parsed = JSON.parse(raw) as Partial<AppDatabase>;
      const migrated = migrateLocalStorage(parsed);
      if (parsed.schemaVersion !== STORAGE_SCHEMA_VERSION) {
        this.setLocalDb(migrated);
      }
      return migrated;
    } catch {
      return structuredClone(CLEAN_PRODUCTION_DB);
    }
  }

  private setLocalDb(db: AppDatabase): void {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ ...db, schemaVersion: STORAGE_SCHEMA_VERSION })
      );
    } catch {
      // Ignore quota errors
    }
  }

  private async apiRequest<T>(
    url: string,
    init?: RequestInit
  ): Promise<CloudSyncResult<T>> {
    // Fast-fail immediately when browser reports offline so UI never waits 8s for timeout
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return {
        ok: false,
        mode: 'local',
        data: null,
        isNetworkError: true,
        error: 'اتصال اینترنت برقرار نیست.',
      };
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(url, {
        ...init,
        signal: init?.signal || controller.signal,
        headers: {
          'Content-Type': 'application/json',
          ...(init?.headers || {}),
        },
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        // 5xx HTML responses (e.g. Cloudflare gateway 502/503/522) are transient network/server errors
        if (res.status >= 500 || res.status === 0) {
          return {
            ok: false,
            mode: 'd1',
            data: null,
            status: res.status,
            isNetworkError: true,
            error: 'خطای موقت در ارتباط با سرور. پس از برقراری ارتباط همگام‌سازی می‌شود.',
          };
        }
        // Vite local dev preview fallback (200 HTML for /api/*)
        this.d1Available = false;
        this.nonD1LocalEnv = true;
        return { ok: true, mode: 'local', data: null, isNetworkError: false };
      }

      const json = (await res.json().catch(() => null)) as
        | (T & { error?: string; ok?: boolean })
        | null;

      this.nonD1LocalEnv = false;

      if (!res.ok || (json && json.ok === false)) {
        const isTransient = res.status >= 500 || res.status === 408 || res.status === 429;
        this.d1Available = !isTransient;
        return {
          ok: false,
          mode: 'd1',
          data: null,
          status: res.status,
          isNetworkError: isTransient,
          error:
            json?.error ||
            `خطای سرور (${res.status}) در ارتباط با پایگاه داده کلودفلر D1`,
        };
      }

      this.d1Available = true;
      return {
        ok: true,
        mode: 'd1',
        data: json as T,
        status: res.status,
        isNetworkError: false,
      };
    } catch {
      return {
        ok: false,
        mode: 'local',
        data: null,
        isNetworkError: true,
        error: 'ارتباط با سرور برقرار نشد.',
      };
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async loadDatabase(): Promise<AppDatabase> {
    const local = this.getLocalDb();
    if (!local.currentUserId) {
      const epochProbe = await this.apiRequest<{ dbEpoch?: string }>(
        '/api/groups?meta=epoch'
      );
      if (epochProbe.ok && epochProbe.mode === 'd1' && epochProbe.data?.dbEpoch) {
        this.setStoredDbEpoch(epochProbe.data.dbEpoch);
      }
      return local;
    }

    const [groupsRes, notifsRes, userRes] = await Promise.all([
      this.apiRequest<{
        dbEpoch?: string;
        groups: Group[];
        transactions: Transaction[];
        recurringTemplates: RecurringExpenseTemplate[];
        activityLogs: ActivityLogItem[];
      }>(`/api/groups?userId=${encodeURIComponent(local.currentUserId)}`),
      this.apiRequest<{ notifications: AppNotification[] }>(
        `/api/notifications?userId=${encodeURIComponent(local.currentUserId)}`
      ),
      this.apiRequest<{ user: UserProfile | null }>(
        `/api/users?userId=${encodeURIComponent(local.currentUserId)}`
      ),
    ]);

    // If the D1 database was wiped/reset (server dbEpoch changed), purge stale local cache
    // immediately so old test groups/users are never re-uploaded to the fresh database —
    // while NEVER wiping a brand-new or freshly logged-in post-reset user whose local epoch wasn't saved yet.
    if (
      groupsRes.ok &&
      groupsRes.mode === 'd1' &&
      groupsRes.data?.dbEpoch
    ) {
      const serverEpoch = String(groupsRes.data.dbEpoch);
      const localEpoch = this.getStoredDbEpoch();
      if (serverEpoch && serverEpoch !== localEpoch) {
        const userExistsInPostResetDb = Boolean(
          userRes.ok && userRes.mode === 'd1' && userRes.data?.user
        );
        const hasServerGroups =
          Array.isArray(groupsRes.data.groups) &&
          groupsRes.data.groups.length > 0;

        // Normalize epoch string (supports both ms from Date.now() and seconds from SQLite strftime)
        const parsedEpochNum = Number(serverEpoch);
        const resetTimeMs =
          Number.isFinite(parsedEpochNum) && parsedEpochNum > 0
            ? parsedEpochNum < 1e12
              ? parsedEpochNum * 1000
              : parsedEpochNum
            : NaN;

        const currentLocalUser = local.users.find(
          (u) => u.userId === local.currentUserId
        );
        const userCreatedMs = currentLocalUser?.createdAt
          ? Date.parse(currentLocalUser.createdAt)
          : NaN;
        const createdAfterReset =
          !localEpoch &&
          Number.isFinite(resetTimeMs) &&
          Number.isFinite(userCreatedMs) &&
          userCreatedMs > resetTimeMs &&
          local.groups.every((g) => {
            const gMs = Date.parse(g.createdAt || '');
            return Number.isFinite(gMs) && gMs > resetTimeMs;
          });

        if (userExistsInPostResetDb || hasServerGroups || createdAfterReset) {
          this.setStoredDbEpoch(serverEpoch);
        } else {
          return this.clearAllStaleClientData(serverEpoch);
        }
      }
    }

    const syncedUsers = (() => {
      if (userRes.ok && userRes.mode === 'd1' && userRes.data?.user) {
        const cloudUser = userRes.data.user;
        const exists = local.users.some((u) => u.userId === cloudUser.userId);
        return exists
          ? local.users.map((u) =>
              u.userId === cloudUser.userId ? { ...u, ...cloudUser } : u
            )
          : [...local.users, cloudUser];
      }
      return local.users;
    })();

    if (
      groupsRes.ok &&
      groupsRes.mode === 'd1' &&
      groupsRes.data &&
      Array.isArray(groupsRes.data.groups)
    ) {
      const localGroupMap = new Map(local.groups.map((g) => [g.id, g]));
      const cloudGroups = groupsRes.data.groups.map((cg) => {
        const lg = localGroupMap.get(cg.id);
        return {
          ...cg,
          inviteCode: cg.inviteCode || lg?.inviteCode || generateInviteCode('HAM'),
          customCategories:
            Array.isArray(cg.customCategories) && cg.customCategories.length > 0
              ? cg.customCategories
              : lg?.customCategories || getDefaultGroupCategories(cg.id),
        };
      });
      const cloudGroupIds = new Set(cloudGroups.map((g) => g.id));

      // Keep only unsynced local groups belonging to the currently active user
      const belongsToCurrentUser = (g: Group) =>
        g.creatorUserId === local.currentUserId ||
        g.members.some((m) => m.linkedUserId === local.currentUserId);

      const unsyncedLocalGroups = local.groups.filter(
        (lg) => !cloudGroupIds.has(lg.id) && belongsToCurrentUser(lg)
      );
      const mergedGroups = [...unsyncedLocalGroups, ...cloudGroups];

      const currentUser = syncedUsers.find(
        (u) => u.userId === local.currentUserId
      );
      if (currentUser && unsyncedLocalGroups.length > 0) {
        for (const lg of unsyncedLocalGroups) {
          this.apiRequest('/api/groups', {
            method: 'POST',
            body: JSON.stringify({ creator: currentUser, group: lg }),
          });
        }
      }

      const cloudTxs = groupsRes.data.transactions || [];
      const cloudTxIds = new Set(cloudTxs.map((t) => t.id));
      const unsyncedLocalTxs = local.transactions.filter(
        (lt) =>
          !cloudTxIds.has(lt.id) &&
          unsyncedLocalGroups.some((g) => g.id === lt.groupId)
      );

      const cloudLogs = groupsRes.data.activityLogs || [];
      const cloudLogIds = new Set(cloudLogs.map((l) => l.id));
      const unsyncedLocalLogs = local.activityLogs.filter(
        (ll) =>
          !cloudLogIds.has(ll.id) &&
          unsyncedLocalGroups.some((g) => g.id === ll.groupId)
      );

      const reconciledTxs = offlineQueueService.reconcileWithTransactions(
        local.currentUserId,
        [...unsyncedLocalTxs, ...cloudTxs],
        { pruneConfirmed: true }
      );

      const merged = migrateLocalStorage({
        ...local,
        users: syncedUsers,
        groups: mergedGroups,
        transactions: reconciledTxs,
        recurringTemplates:
          groupsRes.data.recurringTemplates || local.recurringTemplates,
        activityLogs: [...unsyncedLocalLogs, ...cloudLogs],
        notifications: notifsRes.data?.notifications || local.notifications,
        selectedGroupId:
          local.selectedGroupId &&
          mergedGroups.some((g) => g.id === local.selectedGroupId)
            ? local.selectedGroupId
            : mergedGroups[0]?.id || '',
      });
      this.setLocalDb(merged);
      this.setLastSyncedAt(new Date().toISOString());
      return merged;
    }

    const offlineMergedLocal: AppDatabase = {
      ...local,
      users: syncedUsers,
      transactions: offlineQueueService.reconcileWithTransactions(
        local.currentUserId,
        local.transactions,
        { pruneConfirmed: false }
      ),
    };

    if (syncedUsers !== local.users) {
      this.setLocalDb(offlineMergedLocal);
    }

    return offlineMergedLocal;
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

  async fetchUserProfileFromCloud(userId: string): Promise<UserProfile | null> {
    if (!userId) return null;
    const res = await this.apiRequest<{ user: UserProfile | null }>(
      `/api/users?userId=${encodeURIComponent(userId)}`
    );
    return res.ok && res.mode === 'd1' ? res.data?.user || null : null;
  }

  async setUserCredentials(
    user: UserProfile,
    identifier: string,
    password: string,
    currentPassword?: string
  ): Promise<
    CloudSyncResult<{
      ok: boolean;
      loginIdentifier: string;
      recoveryCode?: string;
      mustChangePassword?: boolean;
    }>
  > {
    return this.apiRequest<{
      ok: boolean;
      loginIdentifier: string;
      recoveryCode?: string;
      mustChangePassword?: boolean;
    }>('/api/auth/credentials', {
      method: 'POST',
      body: JSON.stringify({
        user,
        identifier,
        password,
        currentPassword,
      }),
    });
  }

  async loginWithCredentials(
    identifier: string,
    password: string
  ): Promise<CloudSyncResult<{ ok: boolean; user: UserProfile }>> {
    return this.apiRequest<{ ok: boolean; user: UserProfile }>(
      '/api/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ identifier, password }),
      }
    );
  }

  async resetPasswordWithRecoveryCode(
    identifier: string,
    recoveryCode: string,
    newPassword: string
  ): Promise<
    CloudSyncResult<{
      ok: boolean;
      recoveryCode: string;
      user: UserProfile;
    }>
  > {
    return this.apiRequest<{
      ok: boolean;
      recoveryCode: string;
      user: UserProfile;
    }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ identifier, recoveryCode, newPassword }),
    });
  }

  async createDeviceLinkCode(
    user: UserProfile
  ): Promise<CloudSyncResult<{ ok: boolean; code: string; expiresAt: string }>> {
    return this.apiRequest<{ ok: boolean; code: string; expiresAt: string }>(
      '/api/auth/link-code',
      {
        method: 'POST',
        body: JSON.stringify({ user }),
      }
    );
  }

  async redeemDeviceLinkCode(
    code: string
  ): Promise<CloudSyncResult<{ ok: boolean; user: UserProfile }>> {
    return this.apiRequest<{ ok: boolean; user: UserProfile }>(
      '/api/auth/redeem-link',
      {
        method: 'POST',
        body: JSON.stringify({ code }),
      }
    );
  }

  clearLocalSession(): AppDatabase {
    const clean = structuredClone(CLEAN_PRODUCTION_DB);
    this.setLocalDb(clean);
    return clean;
  }

  async lookupGroupByInviteCode(inviteCode: string): Promise<Group | null> {
    const normalizedTarget = inviteCode
      .replace(/[^A-Z0-9]/gi, '')
      .toUpperCase();
    const local = this.getLocalDb();
    const localFound = local.groups.find(
      (g) =>
        g.inviteCode.replace(/[^A-Z0-9]/gi, '').toUpperCase() ===
        normalizedTarget
    );
    if (localFound) {
      const currentUser = local.users.find(
        (u) => u.userId === local.currentUserId
      );
      if (currentUser) {
        this.apiRequest('/api/groups', {
          method: 'POST',
          body: JSON.stringify({ creator: currentUser, group: localFound }),
        });
      }
      return localFound;
    }

    const cloudRes = await this.apiRequest<{ group: Group | null }>(
      `/api/groups?inviteCode=${encodeURIComponent(inviteCode.trim())}`
    );
    if (cloudRes.data?.group) {
      return cloudRes.data.group;
    }
    return null;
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

  async saveCategoryInCloud(
    groupId: string,
    category: CustomCategory,
    isEdit: boolean,
    previousNameFa?: string,
    log?: ActivityLogItem
  ): Promise<CloudSyncResult> {
    return this.apiRequest(
      `/api/groups/${encodeURIComponent(groupId)}/categories`,
      {
        method: isEdit ? 'PUT' : 'POST',
        body: JSON.stringify({ category, previousNameFa, log }),
      }
    );
  }

  async deleteCategoryInCloud(
    groupId: string,
    categoryId: string
  ): Promise<CloudSyncResult> {
    return this.apiRequest(
      `/api/groups/${encodeURIComponent(
        groupId
      )}/categories?categoryId=${encodeURIComponent(categoryId)}`,
      {
        method: 'DELETE',
      }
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
      version: STORAGE_SCHEMA_VERSION,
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
    const {
      type: _legacyImportedType,
      group_type: _legacyImportedGroupType,
      ...cleanParsedGroup
    } = parsed.group as Group & { type?: unknown; group_type?: unknown };
    void _legacyImportedType;
    void _legacyImportedGroupType;

    const importedGroup: Group = {
      ...cleanParsedGroup,
      inviteCode: cleanParsedGroup.inviteCode || generateInviteCode('HAM'),
      customCategories:
        Array.isArray(cleanParsedGroup.customCategories) &&
        cleanParsedGroup.customCategories.length > 0
          ? cleanParsedGroup.customCategories
          : getDefaultGroupCategories(cleanParsedGroup.id),
    };
    const incomingTxs: Transaction[] = Array.isArray(parsed.transactions)
      ? parsed.transactions.filter(
          (t: Partial<Transaction>) =>
            t && (t.type === 'expense' || t.type === 'transfer')
        )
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
