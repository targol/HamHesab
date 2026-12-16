import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArrowLeftRight,
  ArrowRight,
  Bell,
  ChevronDown,
  ChevronLeft,
  CloudUpload,
  Edit3,
  HelpCircle,
  KeyRound,
  Lock,
  PieChart,
  Plus,
  Receipt,
  RefreshCw,
  Scale,
  Search,
  Settings,
  Share,
  Trash2,
  Unlock,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import {
  ActivityActionType,
  ActivityLogItem,
  AppDatabase,
  AppNotification,
  CategoryId,
  CustomCategory,
  Group,
  KnownContact,
  Member,
  OfflineQueueItem,
  SuggestedSettlement,
  Transaction,
  TransactionType,
  UserProfile,
} from './types';
import { storageService } from './services/storageService';
import {
  generateClientId,
  offlineQueueService,
} from './services/offlineQueueService';
import { notificationService } from './services/notificationService';
import {
  dateToPersianMonthKey,
  formatCurrency,
  formatMemberDisplayName,
  formatPersianDate,
  formatPersianDateTime,
  formatPersianNumericDate,
  getCategoryMeta,
  getGroupCategories,
  parseInviteInput,
  stripDiscriminatorTag,
} from './utils/formatters';
import {
  buildPersianShareSummaryText,
  calculateGroupBalances,
  canMemberModifyTransaction,
  getTransactionMonthKey,
  isCategoryUsedInGroup,
  rebalanceMemberPercentages,
  simplifyGroupDebts,
} from './utils/financeEngine';
import { TransactionModal } from './components/TransactionModal';
import { NewGroupModal } from './components/NewGroupModal';
import { BalancesView } from './components/BalancesView';
import { AnalyticsAndRecurringView } from './components/AnalyticsAndRecurringView';
import { MembersAndSettingsView } from './components/MembersAndSettingsView';
import { ProfileAndOnboardingModal } from './components/ProfileAndOnboardingModal';
import { JoinGroupByInviteModal } from './components/JoinGroupByInviteModal';
import { NotificationCenterPopover } from './components/NotificationCenterPopover';
import { OfflineSyncQueueModal } from './components/OfflineSyncQueueModal';
import { IOSInstallGuideModal } from './components/IOSInstallGuideModal';
import { HelpCategoryId, HelpModal } from './components/HelpModal';
import { ForcePasswordChangeModal } from './components/ForcePasswordChangeModal';
import { DeveloperCredit } from './components/DeveloperCredit';
import { UserAvatar } from './components/UserAvatar';
import { usePWAInstall } from './hooks/usePWAInstall';
import { pingActiveDeviceOnce } from './utils/analyticsPing';

type ActiveTab = 'transactions' | 'balances' | 'analytics' | 'settings';

const GROUP_BOTTOM_TABS: {
  id: ActiveTab;
  label: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  {
    id: 'transactions',
    label: 'تراکنش‌ها',
    icon: Receipt,
  },
  {
    id: 'balances',
    label: 'تراز',
    icon: Scale,
  },
  {
    id: 'analytics',
    label: 'گزارش‌ها',
    icon: PieChart,
  },
  {
    id: 'settings',
    label: 'تنظیمات',
    icon: Settings,
  },
];

export default function App() {
  // Initialize global beforeinstallprompt capture & iOS/standalone detection at root mount
  const { isIOS, isIOSNonSafari, isInstalled } = usePWAInstall();

  useEffect(() => {
    pingActiveDeviceOnce();
  }, []);

  const [db, setDb] = useState<AppDatabase | null>(() =>
    storageService.loadLocalDatabaseSync()
  );
  const [activeTab, setActiveTab] = useState<ActiveTab>('transactions');
  const [isArchivedAccordionOpen, setIsArchivedAccordionOpen] = useState(false);
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem('hamhesab_theme') === 'dark';
    } catch {
      return false;
    }
  });

  // Modals state
  const [isTxModalOpen, setIsTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [prefillTransfer, setPrefillTransfer] = useState<{
    fromMemberId: string;
    toMemberId: string;
    amountBase: number;
  } | null>(null);
  const [isNewGroupModalOpen, setIsNewGroupModalOpen] = useState(false);
  const [isJoinInviteModalOpen, setIsJoinInviteModalOpen] = useState(false);
  const [urlInviteCode, setUrlInviteCode] = useState<string>('');
  const [urlGroupToken, setUrlGroupToken] = useState<string>('');
  const [isNotifPopoverOpen, setIsNotifPopoverOpen] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isOfflineQueueModalOpen, setIsOfflineQueueModalOpen] = useState(false);
  const [isIOSInstallModalOpen, setIsIOSInstallModalOpen] = useState(false);
  const [isHelpModalOpen, setIsHelpModalOpen] = useState(false);
  const [helpCategoryOverride, setHelpCategoryOverride] =
    useState<HelpCategoryId | null>(null);
  const [isIOSBannerDismissed, setIsIOSBannerDismissed] = useState<boolean>(
    () => {
      try {
        return (
          localStorage.getItem('hamhesab_ios_install_banner_dismissed_v1') ===
          '1'
        );
      } catch {
        return false;
      }
    }
  );

  // Offline status & sync queue state
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueueItem[]>([]);
  const [isSyncingQueue, setIsSyncingQueue] = useState<boolean>(false);

  // Filters state
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | CategoryId>(
    'all'
  );
  const [persianMonthFilter, setPersianMonthFilter] = useState<string>('all');
  const [toastInfo, setToastInfo] = useState<{
    text: string;
    isError?: boolean;
  } | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
      localStorage.setItem('hamhesab_theme', 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('hamhesab_theme', 'light');
    }
  }, [isDark]);

  // Initial load + URL ?link=CODE (cross-device login) & ?invite=CODE (&g=TOKEN) detection
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const linkCodeParam = params.get('link')?.trim() || '';

    if (linkCodeParam) {
      // Strip one-time link code from URL immediately so it does not stay in browser history
      params.delete('link');
      const nextSearch = params.toString();
      const cleanUrl = `${window.location.pathname}${
        nextSearch ? `?${nextSearch}` : ''
      }${window.location.hash}`;
      window.history.replaceState({}, '', cleanUrl);
    }

    const bootstrap = async () => {
      if (linkCodeParam) {
        const res = await storageService.redeemDeviceLinkCode(linkCodeParam);
        if (res.ok && res.mode === 'd1' && res.data?.user) {
          const linkedUser = res.data.user;
          const clean = storageService.clearLocalSession();
          const switched: AppDatabase = {
            ...clean,
            users: [linkedUser],
            currentUserId: linkedUser.userId,
            hasCompletedOnboarding: true,
          };
          await storageService.saveDatabase(switched);
          const synced = await storageService.loadDatabase();
          setDb(synced);
          setIsProfileModalOpen(false);
          setToastInfo({
            text: `ورود به پروفایل «${linkedUser.displayName}» انجام شد.`,
          });
          setTimeout(() => setToastInfo(null), 4000);
          return;
        } else if (res.error) {
          setToastInfo({ text: res.error, isError: true });
          setTimeout(() => setToastInfo(null), 4000);
        }
      }

      const loaded = await storageService.loadDatabase();
      setDb(loaded);
      const { inviteCode: code, embeddedGroupToken: groupToken } =
        parseInviteInput(window.location.href);
      const currentParams = new URLSearchParams(window.location.search);
      const hasInviteParam =
        currentParams.has('invite') ||
        currentParams.has('code') ||
        currentParams.has('g');
      if (hasInviteParam && code) {
        setUrlInviteCode(code);
        if (groupToken) {
          setUrlGroupToken(groupToken);
        }
        if (loaded.hasCompletedOnboarding && loaded.currentUserId) {
          setIsJoinInviteModalOpen(true);
        }
      }
    };

    bootstrap();
  }, []);

  const showToast = (text: string, isError = false) => {
    setToastInfo({ text, isError });
    setTimeout(() => setToastInfo(null), 4000);
  };

  const persistDb = async (nextDb: AppDatabase) => {
    setDb(nextDb);
    await storageService.saveDatabase(nextDb);
  };

  const currentUser: UserProfile | undefined = useMemo(() => {
    if (!db) return undefined;
    if (db.currentUserId) {
      const found = db.users.find((u) => u.userId === db.currentUserId);
      if (found) return found;
    }
    return db.users[0];
  }, [db]);

  const currentUserId = currentUser?.userId || '';

  // Subscribe to online/offline connectivity events
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Keep reactive offline queue state synced for current user
  useEffect(() => {
    const refreshQueueState = () => {
      setOfflineQueue(offlineQueueService.getUserQueue(currentUserId));
      setIsSyncingQueue(offlineQueueService.isSyncing());
    };
    refreshQueueState();
    return offlineQueueService.subscribe(refreshQueueState);
  }, [currentUserId]);

  // Auto-polling from Cloudflare D1 every 20 seconds and on reconnect/focus
  const refreshFromCloud = useCallback(
    async (force = false) => {
      if (!currentUserId) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      if (!force && storageService.isLocalPreviewOnly()) return;
      const updated = await storageService.loadDatabase();
      setDb((prev) =>
        prev ? { ...updated, selectedGroupId: prev.selectedGroupId } : updated
      );
    },
    [currentUserId]
  );

  // Sequential FIFO sync of queued offline transactions with idempotency (client_id)
  const syncOfflineQueue = useCallback(
    async (opts?: { includeErrored?: boolean; silent?: boolean }) => {
      if (!currentUserId) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        if (!opts?.silent) {
          showToast('اتصال اینترنت برقرار نیست.', true);
        }
        return;
      }

      const summary = await offlineQueueService.flushQueue(
        currentUserId,
        async (item) => {
          const {
            syncStatus: _syncStatus,
            syncError: _syncError,
            ...cleanTx
          } = item.transaction;
          void _syncStatus;
          void _syncError;

          const res = await storageService.createExpenseInCloud(item.groupId, {
            transaction: {
              ...cleanTx,
              clientId: item.clientId,
            },
            log: item.log,
            notifications: item.notifications,
          });
          return {
            ok: res.ok,
            isNetworkError: res.isNetworkError,
            status: res.status,
            error: res.error,
          };
        },
        { includeErrored: opts?.includeErrored }
      );

      if (summary.skippedConcurrent) return;

      if (summary.syncedCount > 0) {
        await refreshFromCloud(true);
        showToast(
          summary.syncedCount === 1
            ? '۱ تراکنش آفلاین همگام‌سازی شد.'
            : `${summary.syncedCount} تراکنش آفلاین همگام‌سازی شد.`
        );
      } else if (summary.failedCount > 0) {
        // Reconcile error status onto local db transactions immediately
        setDb((prev) =>
          prev
            ? {
                ...prev,
                transactions: offlineQueueService.reconcileWithTransactions(
                  currentUserId,
                  prev.transactions,
                  { pruneConfirmed: false }
                ),
              }
            : prev
        );
        showToast(
          summary.firstErrorMessage ||
            'برخی تراکنش‌های آفلاین با خطای سرور مواجه شدند.',
          true
        );
      } else if (!opts?.silent && summary.stoppedOnNetworkError) {
        showToast('ارتباط با سرور برقرار نشد؛ دوباره تلاش کنید.', true);
      }
    },
    [currentUserId, refreshFromCloud]
  );

  // Auto-sync on mount/login, reconnect (online), tab visibility return, and window focus
  useEffect(() => {
    if (!currentUserId) return;

    // Trigger sync on mount if online and pending items exist
    if (typeof navigator === 'undefined' || navigator.onLine) {
      const pending = offlineQueueService
        .getUserQueue(currentUserId)
        .filter((i) => i.status === 'pending');
      if (pending.length > 0) {
        syncOfflineQueue({ silent: true });
      }
    }

    const interval = setInterval(() => {
      refreshFromCloud();
    }, 20000);

    const handleOnlineReconnect = () => {
      syncOfflineQueue({ silent: true }).then(() => {
        refreshFromCloud(true);
      });
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'hidden') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const pending = offlineQueueService
        .getUserQueue(currentUserId)
        .filter((i) => i.status === 'pending');
      if (pending.length > 0) {
        syncOfflineQueue({ silent: true });
      } else {
        refreshFromCloud();
      }
    };

    window.addEventListener('online', handleOnlineReconnect);
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener('online', handleOnlineReconnect);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [currentUserId, refreshFromCloud, syncOfflineQueue]);

  // Strict Group Isolation: User ONLY sees groups where their userId is linked as a member or creator
  const allUserGroups: Group[] = useMemo(() => {
    if (!db || !currentUser) return [];
    return db.groups
      .filter((g) => {
        const isLinkedMember = g.members.some(
          (m) => m.linkedUserId === currentUser.userId
        );
        const isCreator = g.creatorUserId === currentUser.userId;
        return isLinkedMember || isCreator;
      })
      .map((g) => {
        const mySlot =
          g.members.find((m) => m.linkedUserId === currentUser.userId) ||
          g.members[0];
        return mySlot ? { ...g, activeMemberId: mySlot.id } : g;
      });
  }, [db, currentUser]);

  // Unique previously known contacts across all of the user's groups (both linked users and manual/offline members).
  // Deduplicates by normalized name (preferring the most recent linked user over duplicate/manual entries) and excludes currentUser.
  const knownContacts: KnownContact[] = useMemo(() => {
    if (!db || !currentUser) return [];

    const normalizeName = (raw: string) =>
      stripDiscriminatorTag(raw || '')
        .trim()
        .replace(/\s+/g, ' ')
        .toLowerCase();

    const myNormName = normalizeName(currentUser.displayName);

    // Sort user's groups newest-first so the latest active profile for any person wins
    const sortedGroups = [...allUserGroups].sort((a, b) =>
      (b.createdAt || '').localeCompare(a.createdAt || '')
    );

    const byNormName = new Map<string, KnownContact>();
    const seenLinkedIds = new Set<string>();

    // Pass 1: Linked (registered) members first — adding them automatically shares the group without an invite code
    for (const g of sortedGroups) {
      for (const m of g.members) {
        if (!m.linkedUserId || m.linkedUserId === currentUser.userId) continue;
        if (seenLinkedIds.has(m.linkedUserId)) continue;
        const cleanName = stripDiscriminatorTag(m.name).trim();
        const normName = normalizeName(cleanName);
        if (!normName || normName === myNormName) continue;

        seenLinkedIds.add(m.linkedUserId);
        if (!byNormName.has(normName)) {
          byNormName.set(normName, {
            key: `u:${m.linkedUserId}`,
            userId: m.linkedUserId,
            name: cleanName,
            tag: m.linkedUserTag,
            avatarColor: m.avatarColor,
            isLinked: true,
          });
        }
      }
    }

    // Pass 2: Manual / offline members (e.g., family members added manually) not already covered by a linked contact
    for (const g of sortedGroups) {
      for (const m of g.members) {
        if (m.linkedUserId) continue;
        const cleanName = stripDiscriminatorTag(m.name).trim();
        const normName = normalizeName(cleanName);
        if (!normName || normName === myNormName) continue;
        if (byNormName.has(normName)) continue;

        byNormName.set(normName, {
          key: `m:${normName}`,
          userId: undefined,
          name: cleanName,
          tag: undefined,
          avatarColor: m.avatarColor,
          isLinked: false,
        });
      }
    }

    return Array.from(byNormName.values());
  }, [db, currentUser, allUserGroups]);

  const activeUserGroups = useMemo(
    () => allUserGroups.filter((g) => !g.isArchived),
    [allUserGroups]
  );

  const archivedUserGroups = useMemo(
    () => allUserGroups.filter((g) => Boolean(g.isArchived)),
    [allUserGroups]
  );

  // A group is active ONLY when explicitly selected via db.selectedGroupId
  const currentGroup: Group | undefined = useMemo(() => {
    if (!db?.selectedGroupId) return undefined;
    return allUserGroups.find((g) => g.id === db.selectedGroupId);
  }, [allUserGroups, db?.selectedGroupId]);

  const activeMember = useMemo(() => {
    if (!currentGroup) return undefined;
    return (
      currentGroup.members.find(
        (m) => m.id === currentGroup.activeMemberId
      ) || currentGroup.members[0]
    );
  }, [currentGroup]);

  const myNotifications: AppNotification[] = useMemo(() => {
    if (!db || !currentUser) return [];
    return (db.notifications || [])
      .filter((n) => n.recipientUserId === currentUser.userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [db, currentUser]);

  const unreadNotificationCount = useMemo(
    () => myNotifications.filter((n) => !n.isRead).length,
    [myNotifications]
  );

  const groupTransactions = useMemo(() => {
    if (!db || !currentGroup) return [];
    return db.transactions
      .filter((t) => t.groupId === currentGroup.id && !t.isDeleted)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [db, currentGroup]);

  const deletedTransactions = useMemo(() => {
    if (!db || !currentGroup) return [];
    return db.transactions
      .filter((t) => t.groupId === currentGroup.id && Boolean(t.isDeleted))
      .sort((a, b) => (b.deletedAt || '').localeCompare(a.deletedAt || ''));
  }, [db, currentGroup]);

  const filteredTransactions = useMemo(() => {
    return groupTransactions.filter((tx) => {
      if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
      if (categoryFilter !== 'all') {
        const resolved = getCategoryMeta(tx.category, currentGroup);
        if (resolved.id !== categoryFilter && tx.category !== categoryFilter) {
          return false;
        }
      }
      if (
        persianMonthFilter !== 'all' &&
        getTransactionMonthKey(tx) !== persianMonthFilter
      )
        return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const matchTitle = tx.title.toLowerCase().includes(q);
        const matchNote = (tx.note || '').toLowerCase().includes(q);
        if (!matchTitle && !matchNote) return false;
      }
      return true;
    });
  }, [
    groupTransactions,
    currentGroup,
    typeFilter,
    categoryFilter,
    persianMonthFilter,
    searchQuery,
  ]);

  const { balances, totalGroupExpenseBase, myTotalShareBase } = useMemo(() => {
    if (!currentGroup || !db) {
      return {
        balances: [],
        totalGroupExpenseBase: 0,
        myTotalShareBase: 0,
      };
    }
    return calculateGroupBalances(
      currentGroup,
      db.transactions,
      persianMonthFilter
    );
  }, [currentGroup, db, persianMonthFilter]);

  const settlements = useMemo(() => {
    return simplifyGroupDebts(balances);
  }, [balances]);

  const groupRecurringTemplates = useMemo(() => {
    if (!db || !currentGroup) return [];
    return db.recurringTemplates.filter((r) => r.groupId === currentGroup.id);
  }, [db, currentGroup]);

  const groupActivityLogs = useMemo(() => {
    if (!db || !currentGroup) return [];
    return db.activityLogs
      .filter((l) => l.groupId === currentGroup.id)
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  }, [db, currentGroup]);

  if (!db) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-stone-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 text-sm">
        در حال بارگذاری هم‌حساب...
      </div>
    );
  }

  const needsInitialOnboarding = !db.hasCompletedOnboarding || !currentUser;

  const createLogItem = (
    groupId: string,
    actionType: ActivityActionType,
    targetTitle: string,
    description: string,
    extra?: { oldAmountBase?: number; newAmountBase?: number }
  ): ActivityLogItem => ({
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    groupId,
    actorMemberId: activeMember?.id || '',
    actorUserId: currentUser?.userId || '',
    actorName: currentUser?.displayName || 'کاربر',
    actorTag: currentUser?.tag || '',
    actionType,
    targetTitle,
    description,
    oldAmountBase: extra?.oldAmountBase,
    newAmountBase: extra?.newAmountBase,
    currency: currentGroup?.baseCurrency || 'IRT',
    timestamp: new Date().toISOString(),
  });

  // Save, Login, or Restore User Profile
  const handleSaveUserProfile = async (
    updatedUser: UserProfile,
    isRestored = false
  ) => {
    const isSwitchingAccount =
      isRestored && db.currentUserId && db.currentUserId !== updatedUser.userId;

    let resolvedUser = updatedUser;
    if (isRestored) {
      const cloudProfile = await storageService.fetchUserProfileFromCloud(
        updatedUser.userId
      );
      if (cloudProfile) {
        resolvedUser = { ...updatedUser, ...cloudProfile };
      }
    }

    const baseDb = isSwitchingAccount ? storageService.clearLocalSession() : db;
    const exists = baseDb.users.some((u) => u.userId === resolvedUser.userId);
    const nextUsers = exists
      ? baseDb.users.map((u) =>
          u.userId === resolvedUser.userId ? resolvedUser : u
        )
      : [...baseDb.users, resolvedUser];

    const nextGroups = baseDb.groups.map((g) => ({
      ...g,
      members: g.members.map((m) =>
        m.linkedUserId === resolvedUser.userId
          ? {
              ...m,
              name: resolvedUser.displayName,
              avatarColor: resolvedUser.avatarColor,
              linkedUserTag: resolvedUser.tag,
            }
          : m
      ),
    }));

    const nextDb: AppDatabase = {
      ...baseDb,
      users: nextUsers,
      currentUserId: resolvedUser.userId,
      hasCompletedOnboarding: true,
      groups: nextGroups,
    };

    await persistDb(nextDb);

    if (isRestored) {
      await storageService.syncUserProfile(resolvedUser);
      const synced = await storageService.loadDatabase();
      setDb(synced);
      showToast(`ورود به پروفایل «${resolvedUser.displayName}» انجام شد.`);
    } else {
      const syncRes = await storageService.syncUserProfile(resolvedUser);
      if (!syncRes.ok && syncRes.error) {
        showToast(syncRes.error, true);
      } else {
        showToast(`پروفایل «${resolvedUser.displayName}» ذخیره شد.`);
      }
    }

    if (urlInviteCode) {
      setIsJoinInviteModalOpen(true);
    }
  };

  const handleSignOutProfile = () => {
    const clean = storageService.clearLocalSession();
    setDb(clean);
    setActiveTab('transactions');
    setIsProfileModalOpen(false);
    showToast('از پروفایل خارج شدید.');
  };

  // Create New Group
  const handleCreateNewGroup = async (newGroup: Group) => {
    if (!currentUser) return;

    const log: ActivityLogItem = {
      id: `log-${Date.now()}`,
      groupId: newGroup.id,
      actorMemberId: newGroup.activeMemberId,
      actorUserId: currentUser.userId,
      actorName: currentUser.displayName,
      actorTag: currentUser.tag,
      actionType: 'settings_change',
      targetTitle: newGroup.name,
      description: `گروه جدید «${newGroup.name}» را با کد دعوت ${newGroup.inviteCode} ایجاد کرد.`,
      timestamp: new Date().toISOString(),
    };

    setActiveTab('transactions');
    setIsNewGroupModalOpen(false);

    const addedKnownNotifs: AppNotification[] = newGroup.members
      .filter(
        (m) => m.linkedUserId && m.linkedUserId !== currentUser.userId
      )
      .map((m) => ({
        id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        recipientUserId: m.linkedUserId!,
        groupId: newGroup.id,
        groupName: newGroup.name,
        actorUserId: currentUser.userId,
        actorName: currentUser.displayName,
        actorTag: currentUser.tag,
        eventType: 'member_joined' as const,
        title: `افزوده شدن به گروه «${newGroup.name}»`,
        message: `${currentUser.displayName} شما را به گروه «${newGroup.name}» اضافه کرد.`,
        isRead: false,
        createdAt: new Date().toISOString(),
      }));

    const nextDb: AppDatabase = {
      ...db,
      groups: [newGroup, ...db.groups.filter((g) => g.id !== newGroup.id)],
      selectedGroupId: newGroup.id,
      activityLogs: [log, ...db.activityLogs],
      notifications: [...addedKnownNotifs, ...(db.notifications || [])],
    };
    await persistDb(nextDb);

    const cloudRes = await storageService.createGroupInCloud(
      newGroup,
      currentUser,
      log
    );

    if (cloudRes.ok && addedKnownNotifs.length > 0) {
      await storageService.updateGroupInCloud(
        newGroup,
        undefined,
        addedKnownNotifs
      );
    }

    if (!cloudRes.ok && cloudRes.error) {
      showToast(`${cloudRes.error} (گروه در حافظه دستگاه ذخیره شد)`, true);
    } else {
      showToast(`گروه «${newGroup.name}» ساخته شد.`);
    }
  };

  // Join Group via Invite Code
  const handleClaimOrJoinGroup = async (
    targetGroup: Group,
    mode: 'claim_existing' | 'join_as_new',
    targetParticipantId?: string
  ) => {
    if (!currentUser) return;

    const alreadyLinkedSlot = targetGroup.members.find(
      (m) => m.linkedUserId === currentUser.userId
    );
    if (alreadyLinkedSlot) {
      setActiveTab('transactions');
      await persistDb({ ...db, selectedGroupId: targetGroup.id });
      showToast(`وارد گروه «${targetGroup.name}» شدید.`);
      return;
    }

    const nowIso = new Date().toISOString();
    let claimedMemberId = '';
    let newParticipantId: string | undefined;
    let updatedMembers: Member[] = [];

    if (mode === 'claim_existing' && targetParticipantId) {
      claimedMemberId = targetParticipantId;
      updatedMembers = targetGroup.members.map((m) =>
        m.id === targetParticipantId
          ? {
              ...m,
              name: currentUser.displayName,
              linkedUserId: currentUser.userId,
              linkedUserTag: currentUser.tag,
              avatarColor: currentUser.avatarColor,
              joinedAt: m.joinedAt || nowIso,
            }
          : m
      );
    } else {
      newParticipantId = `m-${Date.now()}`;
      const newMember: Member = {
        id: newParticipantId,
        name: currentUser.displayName,
        linkedUserId: currentUser.userId,
        linkedUserTag: currentUser.tag,
        avatarColor: currentUser.avatarColor,
        isAdmin: false,
        defaultPercentage: 0,
        defaultShares: 1,
        joinedAt: nowIso,
      };
      claimedMemberId = newMember.id;
      updatedMembers = rebalanceMemberPercentages(
        [...targetGroup.members, newMember],
        { newlyAddedIds: [newMember.id] }
      );
    }

    const updatedGroup: Group = {
      ...targetGroup,
      members: updatedMembers,
      activeMemberId: claimedMemberId,
    };

    const log = createLogItem(
      updatedGroup.id,
      'member_join',
      currentUser.displayName,
      'با کد دعوت به گروه پیوست.'
    );

    const newNotifs = await notificationService.createNotificationsForGroupEvent(
      {
        group: updatedGroup,
        allUsers: db.users,
        actor: currentUser,
        eventType: 'member_joined',
        title: `پیوستن عضو جدید به «${updatedGroup.name}»`,
        message: `${currentUser.displayName} با کد دعوت به گروه پیوست.`,
      }
    );

    const groupExistsLocally = db.groups.some((g) => g.id === updatedGroup.id);
    const nextGroups = groupExistsLocally
      ? db.groups.map((g) => (g.id === updatedGroup.id ? updatedGroup : g))
      : [updatedGroup, ...db.groups];

    setActiveTab('transactions');

    await persistDb({
      ...db,
      groups: nextGroups,
      selectedGroupId: updatedGroup.id,
      activityLogs: [log, ...db.activityLogs],
      notifications: [...newNotifs, ...(db.notifications || [])],
    });

    const cloudRes = await storageService.joinGroupInCloud(
      updatedGroup.id,
      currentUser,
      mode,
      targetParticipantId,
      newParticipantId,
      log,
      newNotifs
    );

    if (!cloudRes.ok && cloudRes.error) {
      showToast(cloudRes.error, true);
    } else {
      showToast(`به گروه «${updatedGroup.name}» پیوستید!`);
    }
  };

  // Archive / Unarchive Group
  const handleToggleArchiveGroup = async (group: Group) => {
    if (!currentUser) return;
    const nextArchived = !group.isArchived;
    const updatedGroup: Group = {
      ...group,
      isArchived: nextArchived,
      archivedAt: nextArchived ? new Date().toISOString() : undefined,
    };

    const log = createLogItem(
      group.id,
      'group_archive',
      group.name,
      nextArchived
        ? 'گروه را آرشیو (فقط‌خواندنی) کرد.'
        : 'گروه را از حالت آرشیو خارج و فعال کرد.'
    );

    const newNotifs = nextArchived
      ? await notificationService.createNotificationsForGroupEvent({
          group: updatedGroup,
          allUsers: db.users,
          actor: currentUser,
          eventType: 'group_archived',
          title: `آرشیو شدن گروه «${group.name}»`,
          message: `${currentUser.displayName} گروه «${group.name}» را به حالت آرشیو منتقل کرد.`,
        })
      : [];

    await persistDb({
      ...db,
      groups: db.groups.map((g) => (g.id === group.id ? updatedGroup : g)),
      activityLogs: [log, ...db.activityLogs],
      notifications: [...newNotifs, ...(db.notifications || [])],
    });

    const cloudRes = await storageService.updateGroupInCloud(
      updatedGroup,
      log,
      newNotifs
    );
    if (!cloudRes.ok && cloudRes.error) {
      showToast(cloudRes.error, true);
    } else {
      showToast(
        nextArchived
          ? `گروه «${group.name}» آرشیو و قفل شد.`
          : `قفل گروه «${group.name}» باز شد.`
      );
    }
  };

  // Leave Group
  const handleLeaveGroup = async (group: Group) => {
    if (!currentUser) return;
    if (group.creatorUserId === currentUser.userId) {
      showToast('سازنده گروه نمی‌تواند از گروه خارج شود.', true);
      return;
    }

    const updatedMembers = group.members.map((m) =>
      m.linkedUserId === currentUser.userId
        ? { ...m, linkedUserId: undefined }
        : m
    );
    const updatedGroup: Group = {
      ...group,
      members: updatedMembers,
    };

    const log = createLogItem(
      group.id,
      'member_leave',
      currentUser.displayName,
      'از گروه خارج شد (سوابق مالی حفظ گردید).'
    );

    await persistDb({
      ...db,
      groups: db.groups.map((g) => (g.id === group.id ? updatedGroup : g)),
      selectedGroupId: '',
      activityLogs: [log, ...db.activityLogs],
    });

    await storageService.updateGroupInCloud(updatedGroup, log);
    showToast(`از گروه «${group.name}» خارج شدید.`);
  };

  // Permanent Delete Group
  const handlePermanentDeleteGroup = async (group: Group) => {
    if (!currentUser) return;
    const remainingGroups = db.groups.filter((g) => g.id !== group.id);

    await persistDb({
      ...db,
      groups: remainingGroups,
      transactions: db.transactions.filter((t) => t.groupId !== group.id),
      recurringTemplates: db.recurringTemplates.filter(
        (r) => r.groupId !== group.id
      ),
      activityLogs: db.activityLogs.filter((l) => l.groupId !== group.id),
      notifications: (db.notifications || []).filter(
        (n) => n.groupId !== group.id
      ),
      selectedGroupId: '',
    });

    const cloudRes = await storageService.deleteGroupInCloud(
      group.id,
      currentUser.userId
    );
    if (!cloudRes.ok && cloudRes.error) {
      showToast(cloudRes.error, true);
    } else {
      showToast(`گروه «${group.name}» به طور دائمی حذف شد.`);
    }
  };

  // Save (Create or Edit) Transaction (supports Offline Write Queue + Idempotency)
  const handleSaveTransaction = async (
    txData: Omit<Transaction, 'id' | 'createdAt' | 'createdByMemberId'>,
    existingId?: string
  ) => {
    if (!currentGroup || !currentUser || currentGroup.isArchived) return;

    if (existingId) {
      const oldTx = db.transactions.find((t) => t.id === existingId);
      if (!oldTx) return;
      if (!canMemberModifyTransaction(currentGroup, oldTx)) {
        showToast(
          'فقط ثبت‌کننده هزینه یا مدیر گروه اجازه ویرایش این مورد را دارد.',
          true
        );
        return;
      }

      const queuedExisting = offlineQueueService.findItem(
        currentUser.userId,
        oldTx.clientId || oldTx.id
      );

      if (!queuedExisting && typeof navigator !== 'undefined' && navigator.onLine === false) {
        showToast('برای ویرایش تراکنش‌های ثبت‌شده به اینترنت نیاز است.', true);
        return;
      }

      const updatedTx: Transaction = {
        ...oldTx,
        ...txData,
        updatedAt: new Date().toISOString(),
        ...(queuedExisting
          ? {
              clientId: queuedExisting.clientId,
              syncStatus: 'pending' as const,
              syncError: undefined,
            }
          : {}),
      };
      const log = createLogItem(
        currentGroup.id,
        'edit_transaction',
        updatedTx.title,
        `تراکنش را ویرایش کرد (${formatCurrency(
          updatedTx.amount,
          updatedTx.currency
        )}).`,
        {
          oldAmountBase: oldTx.baseAmount,
          newAmountBase: updatedTx.baseAmount,
        }
      );

      const newNotifs =
        await notificationService.createNotificationsForGroupEvent({
          group: currentGroup,
          allUsers: db.users,
          actor: currentUser,
          eventType: 'transaction_edited',
          title: `ویرایش هزینه در «${currentGroup.name}»`,
          message: `${currentUser.displayName} تراکنش «${
            updatedTx.title
          }» را به مبلغ ${formatCurrency(
            updatedTx.amount,
            updatedTx.currency
          )} ویرایش کرد.`,
          transactionId: updatedTx.id,
        });

      await persistDb({
        ...db,
        transactions: db.transactions.map((t) =>
          t.id === existingId ? updatedTx : t
        ),
        activityLogs: [log, ...db.activityLogs],
        notifications: [...newNotifs, ...(db.notifications || [])],
      });

      if (queuedExisting) {
        offlineQueueService.updateQueuedTransaction(
          currentUser.userId,
          queuedExisting.clientId,
          updatedTx,
          log,
          newNotifs
        );
        if (typeof navigator !== 'undefined' && navigator.onLine) {
          syncOfflineQueue({ silent: true });
        } else {
          showToast('تغییرات تراکنش آفلاین ذخیره شد.');
        }
        return;
      }

      const cloudRes = await storageService.updateExpenseInCloud(
        currentGroup.id,
        {
          transaction: updatedTx,
          log,
          notifications: newNotifs,
        }
      );
      if (!cloudRes.ok && cloudRes.error) {
        showToast(cloudRes.error, true);
      } else {
        showToast('تغییرات تراکنش ذخیره شد.');
      }
    } else {
      const clientId = generateClientId();
      const currentlyOffline =
        typeof navigator !== 'undefined' && navigator.onLine === false;

      const newTx: Transaction = {
        ...txData,
        id: `tx-${Date.now()}`,
        clientId,
        createdByMemberId: activeMember?.id || currentGroup.activeMemberId,
        createdByUserId: currentUser.userId,
        createdAt: new Date().toISOString(),
        ...(currentlyOffline ? { syncStatus: 'pending' as const } : {}),
      };
      const actionType: ActivityActionType =
        newTx.type === 'transfer' ? 'settle_debt' : 'create_transaction';

      const log = createLogItem(
        currentGroup.id,
        actionType,
        newTx.title,
        `${
          newTx.type === 'transfer' ? 'انتقال وجه تسویه' : 'هزینه جدید'
        } به مبلغ ${formatCurrency(newTx.amount, newTx.currency)} ثبت کرد.`,
        { newAmountBase: newTx.baseAmount }
      );

      const newNotifs =
        await notificationService.createNotificationsForGroupEvent({
          group: currentGroup,
          allUsers: db.users,
          actor: currentUser,
          eventType:
            newTx.type === 'transfer' ? 'settlement_added' : 'expense_added',
          title:
            newTx.type === 'transfer'
              ? `ثبت تسویه حساب در «${currentGroup.name}»`
              : `ثبت هزینه جدید در «${currentGroup.name}»`,
          message: `${currentUser.displayName} مورد «${
            newTx.title
          }» (${formatCurrency(newTx.amount, newTx.currency)}) را ثبت کرد.`,
          transactionId: newTx.id,
        });

      const optimisticDb: AppDatabase = {
        ...db,
        transactions: [newTx, ...db.transactions],
        activityLogs: [log, ...db.activityLogs],
        notifications: [...newNotifs, ...(db.notifications || [])],
      };

      if (currentlyOffline) {
        offlineQueueService.enqueue({
          clientId,
          userId: currentUser.userId,
          groupId: currentGroup.id,
          groupName: currentGroup.name,
          transaction: { ...newTx, syncStatus: 'pending' },
          log,
          notifications: newNotifs,
        });
        await persistDb(optimisticDb);
        showToast('آفلاین ذخیره شد؛ پس از اتصال همگام‌سازی می‌شود.');
        return;
      }

      await persistDb(optimisticDb);

      const cloudRes = await storageService.createExpenseInCloud(
        currentGroup.id,
        {
          transaction: newTx,
          log,
          notifications: newNotifs,
        }
      );

      if (cloudRes.ok) {
        showToast('تراکنش جدید ثبت شد.');
      } else if (cloudRes.isNetworkError) {
        const queuedTx: Transaction = { ...newTx, syncStatus: 'pending' };
        offlineQueueService.enqueue({
          clientId,
          userId: currentUser.userId,
          groupId: currentGroup.id,
          groupName: currentGroup.name,
          transaction: queuedTx,
          log,
          notifications: newNotifs,
        });
        const pendingDb: AppDatabase = {
          ...optimisticDb,
          transactions: optimisticDb.transactions.map((t) =>
            t.id === newTx.id ? queuedTx : t
          ),
        };
        await persistDb(pendingDb);
        showToast('در صف همگام‌سازی آفلاین ذخیره شد.');
      } else {
        // Logical server error (e.g. 403 group archived by another member while online)
        await persistDb(db);
        showToast(cloudRes.error || 'خطا در ثبت تراکنش در سرور.', true);
        refreshFromCloud(true);
      }
    }
  };

  // Soft Delete Transaction -> Move to Trash (or discard directly if still in offline queue)
  const handleSoftDeleteTransaction = async (tx: Transaction) => {
    if (!currentGroup || !currentUser || currentGroup.isArchived) return;
    if (!canMemberModifyTransaction(currentGroup, tx)) {
      showToast(
        'فقط ثبت‌کننده هزینه یا مدیر گروه اجازه حذف این مورد را دارد.',
        true
      );
      return;
    }

    const queuedItem = offlineQueueService.findItem(
      currentUser.userId,
      tx.clientId || tx.id
    );
    if (queuedItem) {
      offlineQueueService.removeItem(currentUser.userId, queuedItem.clientId);
      await persistDb({
        ...db,
        transactions: db.transactions.filter(
          (t) =>
            t.id !== tx.id &&
            (!queuedItem.clientId || t.clientId !== queuedItem.clientId)
        ),
      });
      showToast('تراکنش از صف آفلاین حذف شد.');
      return;
    }

    const updatedTx: Transaction = {
      ...tx,
      isDeleted: true,
      deletedAt: new Date().toISOString(),
      deletedByMemberId: activeMember?.id,
    };

    const log = createLogItem(
      currentGroup.id,
      'delete_transaction',
      tx.title,
      'تراکنش را به سطل زباله منتقل کرد.',
      { oldAmountBase: tx.baseAmount }
    );

    const newNotifs =
      await notificationService.createNotificationsForGroupEvent({
        group: currentGroup,
        allUsers: db.users,
        actor: currentUser,
        eventType: 'transaction_deleted',
        title: `حذف هزینه در «${currentGroup.name}»`,
        message: `${currentUser.displayName} تراکنش «${tx.title}» را به سطل زباله منتقل کرد.`,
        transactionId: tx.id,
      });

    await persistDb({
      ...db,
      transactions: db.transactions.map((t) =>
        t.id === tx.id ? updatedTx : t
      ),
      activityLogs: [log, ...db.activityLogs],
      notifications: [...newNotifs, ...(db.notifications || [])],
    });

    await storageService.updateExpenseInCloud(currentGroup.id, {
      transaction: updatedTx,
      log,
      notifications: newNotifs,
    });
    showToast(`«${tx.title}» به سطل زباله در تنظیمات منتقل شد.`);
  };

  // Restore from Trash
  const handleRestoreTransaction = async (txId: string) => {
    if (!currentGroup || currentGroup.isArchived) return;
    const target = db.transactions.find((t) => t.id === txId);
    if (!target) return;

    const restoredTx: Transaction = {
      ...target,
      isDeleted: false,
      deletedAt: undefined,
      deletedByMemberId: undefined,
    };

    const log = createLogItem(
      currentGroup.id,
      'restore_transaction',
      target.title,
      'تراکنش را از سطل زباله بازیابی کرد.',
      { newAmountBase: target.baseAmount }
    );

    await persistDb({
      ...db,
      transactions: db.transactions.map((t) =>
        t.id === txId ? restoredTx : t
      ),
      activityLogs: [log, ...db.activityLogs],
    });

    await storageService.updateExpenseInCloud(currentGroup.id, {
      transaction: restoredTx,
      log,
    });
    showToast(`«${target.title}» بازیابی شد.`);
  };

  // Permanent Delete from Trash
  const handlePermanentDeleteTransaction = async (txId: string) => {
    if (!currentGroup || currentGroup.isArchived) return;
    const target = db.transactions.find((t) => t.id === txId);
    if (!target) return;

    const log = createLogItem(
      currentGroup.id,
      'permanent_delete',
      target.title,
      'تراکنش را به طور دائمی از سطل زباله حذف کرد.'
    );

    await persistDb({
      ...db,
      transactions: db.transactions.filter((t) => t.id !== txId),
      activityLogs: [log, ...db.activityLogs],
    });

    await storageService.deleteExpenseOrRecurringInCloud(currentGroup.id, {
      transactionId: txId,
    });
    showToast('تراکنش برای همیشه حذف شد.');
  };

  // One-click Mark Suggested Settlement as Paid (supports Offline Write Queue + Idempotency)
  const handleMarkSettlementPaid = async (s: SuggestedSettlement) => {
    if (!currentGroup || !currentUser || currentGroup.isArchived) return;
    const clientId = generateClientId();
    const currentlyOffline =
      typeof navigator !== 'undefined' && navigator.onLine === false;
    const title = `تسویه حساب ${s.fromMemberName} با ${s.toMemberName}`;
    const newTx: Transaction = {
      id: `tx-settle-${Date.now()}`,
      clientId,
      groupId: currentGroup.id,
      type: 'transfer',
      title,
      category: 'other',
      amount: s.amountBase,
      currency: currentGroup.baseCurrency,
      exchangeRate: 1,
      baseAmount: s.amountBase,
      date: new Date().toISOString().slice(0, 10),
      persianMonthKey:
        persianMonthFilter === 'all'
          ? dateToPersianMonthKey(new Date().toISOString().slice(0, 10))
          : persianMonthFilter,
      payers: [{ memberId: s.fromMemberId, amount: s.amountBase }],
      splitMethod: 'exact',
      splits: [{ memberId: s.toMemberId, amount: s.amountBase }],
      note: 'ثبت مستقیم از پیشنهاد هوشمند تسویه',
      createdByMemberId: activeMember?.id || currentGroup.activeMemberId,
      createdByUserId: currentUser.userId,
      createdAt: new Date().toISOString(),
      ...(currentlyOffline ? { syncStatus: 'pending' as const } : {}),
    };

    const log = createLogItem(
      currentGroup.id,
      'settle_debt',
      title,
      `مبلغ ${formatCurrency(s.amountBase, currentGroup.baseCurrency)} از ${
        s.fromMemberName
      } به ${s.toMemberName} را تسویه‌شده ثبت کرد.`,
      { newAmountBase: s.amountBase }
    );

    const newNotifs =
      await notificationService.createNotificationsForGroupEvent({
        group: currentGroup,
        allUsers: db.users,
        actor: currentUser,
        eventType: 'settlement_added',
        title: `ثبت تسویه حساب در «${currentGroup.name}»`,
        message: `${currentUser.displayName} تسویه «${title}» (${formatCurrency(
          s.amountBase,
          currentGroup.baseCurrency
        )}) را ثبت کرد.`,
        transactionId: newTx.id,
      });

    const optimisticDb: AppDatabase = {
      ...db,
      transactions: [newTx, ...db.transactions],
      activityLogs: [log, ...db.activityLogs],
      notifications: [...newNotifs, ...(db.notifications || [])],
    };

    if (currentlyOffline) {
      offlineQueueService.enqueue({
        clientId,
        userId: currentUser.userId,
        groupId: currentGroup.id,
        groupName: currentGroup.name,
        transaction: { ...newTx, syncStatus: 'pending' },
        log,
        notifications: newNotifs,
      });
      await persistDb(optimisticDb);
      showToast('تسویه آفلاین ذخیره شد؛ پس از اتصال همگام‌سازی می‌شود.');
      return;
    }

    await persistDb(optimisticDb);

    const cloudRes = await storageService.createExpenseInCloud(
      currentGroup.id,
      {
        transaction: newTx,
        log,
        notifications: newNotifs,
      }
    );

    if (cloudRes.ok) {
      showToast(`تسویه حساب ${s.fromMemberName} به ${s.toMemberName} ثبت شد!`);
    } else if (cloudRes.isNetworkError) {
      const queuedTx: Transaction = { ...newTx, syncStatus: 'pending' };
      offlineQueueService.enqueue({
        clientId,
        userId: currentUser.userId,
        groupId: currentGroup.id,
        groupName: currentGroup.name,
        transaction: queuedTx,
        log,
        notifications: newNotifs,
      });
      await persistDb({
        ...optimisticDb,
        transactions: optimisticDb.transactions.map((t) =>
          t.id === newTx.id ? queuedTx : t
        ),
      });
      showToast('تسویه در صف همگام‌سازی آفلاین ذخیره شد.');
    } else {
      await persistDb(db);
      showToast(cloudRes.error || 'خطا در ثبت تسویه در سرور.', true);
      refreshFromCloud(true);
    }
  };

  const handleDiscardQueuedItem = async (item: OfflineQueueItem) => {
    if (!currentUserId || !db) return;
    offlineQueueService.removeItem(currentUserId, item.clientId);
    const nextTxs = db.transactions.filter(
      (t) => t.clientId !== item.clientId && t.id !== item.transaction.id
    );
    await persistDb({
      ...db,
      transactions: nextTxs,
    });
    showToast('تراکنش از صف همگام‌سازی حذف شد.');
  };

  const handleRetryQueuedItem = async (item: OfflineQueueItem) => {
    if (!currentUserId) return;
    offlineQueueService.resetToPending(currentUserId, item.clientId);
    await syncOfflineQueue({ includeErrored: false, silent: false });
  };

  // Toggle Per-Group Notification Mute
  const handleToggleMuteGroup = async (groupId: string) => {
    if (!currentUser) return;
    const muted = currentUser.mutedGroupIds || [];
    const isMuted = muted.includes(groupId);
    const nextMuted = isMuted
      ? muted.filter((id) => id !== groupId)
      : [...muted, groupId];

    const updatedUser: UserProfile = {
      ...currentUser,
      mutedGroupIds: nextMuted,
    };
    await persistDb({
      ...db,
      users: db.users.map((u) =>
        u.userId === currentUser.userId ? updatedUser : u
      ),
    });
    await storageService.syncUserProfile(updatedUser);
    showToast(
      isMuted
        ? 'اعلان‌های این گروه فعال شد.'
        : 'اعلان‌های این گروه بی‌صدا شد.'
    );
  };

  // Save (Add or Edit) Group Category
  const handleSaveCategory = async (
    category: CustomCategory,
    isEdit: boolean,
    previousNameFa?: string
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!currentGroup || currentGroup.isArchived) {
      return { ok: false, error: 'گروه آرشیوشده قابل ویرایش نیست.' };
    }

    const currentCategories = getGroupCategories(currentGroup);
    const exists = currentCategories.some((c) => c.id === category.id);
    const nextCategories = exists
      ? currentCategories.map((c) => (c.id === category.id ? category : c))
      : [...currentCategories, category];

    const updatedGroup: Group = {
      ...currentGroup,
      customCategories: nextCategories,
    };

    const nextTransactions = db.transactions.map((t) => {
      if (t.groupId !== currentGroup.id) return t;
      if (
        t.category === category.id ||
        (previousNameFa && t.category === previousNameFa)
      ) {
        return { ...t, category: category.id };
      }
      return t;
    });

    const nextRecurring = db.recurringTemplates.map((r) => {
      if (r.groupId !== currentGroup.id) return r;
      if (
        r.category === category.id ||
        (previousNameFa && r.category === previousNameFa)
      ) {
        return { ...r, category: category.id };
      }
      return r;
    });

    const log = createLogItem(
      currentGroup.id,
      'settings_change',
      category.nameFa,
      isEdit
        ? `دسته‌بندی «${previousNameFa || category.nameFa}» را به «${category.nameFa}» ویرایش کرد.`
        : `دسته‌بندی جدید «${category.nameFa}» را به گروه اضافه کرد.`
    );

    await persistDb({
      ...db,
      groups: db.groups.map((g) =>
        g.id === currentGroup.id ? updatedGroup : g
      ),
      transactions: nextTransactions,
      recurringTemplates: nextRecurring,
      activityLogs: [log, ...db.activityLogs],
    });

    const cloudRes = await storageService.saveCategoryInCloud(
      currentGroup.id,
      category,
      isEdit,
      previousNameFa,
      log
    );

    if (!cloudRes.ok && cloudRes.error) {
      return { ok: false, error: cloudRes.error };
    }
    return { ok: true };
  };

  // Delete Unused Category
  const handleDeleteCategory = async (
    categoryId: string
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!currentGroup || currentGroup.isArchived) {
      return { ok: false, error: 'گروه آرشیوشده قابل ویرایش نیست.' };
    }

    const usage = isCategoryUsedInGroup(
      categoryId,
      currentGroup,
      db.transactions,
      db.recurringTemplates
    );
    if (usage.isUsed) {
      return {
        ok: false,
        error:
          'این دسته‌بندی دارای تراکنش ثبت‌شده است و قابل حذف نیست؛ می‌توانید آن را ویرایش کنید',
      };
    }

    const cloudRes = await storageService.deleteCategoryInCloud(
      currentGroup.id,
      categoryId
    );
    if (!cloudRes.ok) {
      return {
        ok: false,
        error:
          cloudRes.error ||
          'این دسته‌بندی دارای تراکنش ثبت‌شده است و قابل حذف نیست؛ می‌توانید آن را ویرایش کنید',
      };
    }

    const currentCategories = getGroupCategories(currentGroup);
    const targetCat = currentCategories.find((c) => c.id === categoryId);
    const nextCategories = currentCategories.filter((c) => c.id !== categoryId);

    const updatedGroup: Group = {
      ...currentGroup,
      customCategories: nextCategories,
    };

    const log = createLogItem(
      currentGroup.id,
      'settings_change',
      targetCat?.nameFa || categoryId,
      `دسته‌بندی بدون تراکنش «${targetCat?.nameFa || categoryId}» را حذف کرد.`
    );

    await persistDb({
      ...db,
      groups: db.groups.map((g) =>
        g.id === currentGroup.id ? updatedGroup : g
      ),
      activityLogs: [log, ...db.activityLogs],
    });

    return { ok: true };
  };

  // CSV Export with UTF-8 BOM
  const handleExportCsv = () => {
    if (!currentGroup) return;
    const headers = [
      'عنوان',
      'نوع تراکنش',
      'دسته‌بندی',
      'مبلغ',
      'ارز',
      'نرخ تبدیل',
      'معادل ارز پایه',
      'پرداخت‌کننده',
      'روش تقسیم',
      'تاریخ تراکنش',
      'زمان ثبت',
      'توضیحات',
    ];

    const rows = groupTransactions.map((tx) => {
      const payerNames = tx.payers
        .map((p) => {
          const member = currentGroup.members.find((m) => m.id === p.memberId);
          return formatMemberDisplayName(member, currentGroup.members);
        })
        .join(' + ');
      const typeFa =
        tx.type === 'transfer'
          ? 'تسویه/انتقال'
          : tx.type === 'expense'
          ? 'هزینه'
          : 'بازگشت وجه';
      const catFa = getCategoryMeta(tx.category, currentGroup).nameFa;
      return [
        `"${tx.title.replace(/"/g, '""')}"`,
        typeFa,
        catFa,
        tx.amount,
        tx.currency,
        tx.exchangeRate,
        tx.baseAmount,
        `"${payerNames}"`,
        tx.splitMethod,
        `"${formatPersianNumericDate(tx.date)}"`,
        `"${formatPersianDateTime(tx.createdAt)}"`,
        `"${(tx.note || '').replace(/"/g, '""')}"`,
      ].join(',');
    });

    const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `hamhesab-${currentGroup.id}-transactions.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showToast('فایل CSV تراکنش‌ها دانلود شد.');
  };

  const myBalanceObj = currentGroup
    ? balances.find((b) => b.memberId === currentGroup.activeMemberId)
    : undefined;
  const myNetBalance = myBalanceObj ? myBalanceObj.netBalanceBase : 0;

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip flex flex-col bg-stone-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-[calc(6rem+env(safe-area-inset-bottom))]">
      {/* Ultra-Minimal Top Header:
          Top-Right (RTL start): Compact circular Profile Avatar Icon (+ Back arrow when inside a group)
          Center: Current screen title ("هم‌حساب" on home, or active group's name inside a group)
          Top-Left (RTL end): Notification Bell icon ONLY */}
      <header className="sticky top-0 z-30 flex items-center justify-between px-4 sm:px-6 h-14 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-stone-200 dark:border-slate-800">
        {/* Top-Right (RTL start): Circular Profile Avatar Icon + Optional Back Arrow */}
        <div className="flex items-center gap-2 shrink-0">
          {currentGroup && (
            <button
              type="button"
              onClick={() => persistDb({ ...db, selectedGroupId: '' })}
              className="w-9 h-9 rounded-full flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800 transition-colors"
              title="بازگشت به فهرست گروه‌ها"
              aria-label="بازگشت به فهرست گروه‌ها"
            >
              <ArrowRight className="w-5 h-5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsProfileModalOpen(true)}
            className="w-9 h-9 rounded-full flex items-center justify-center shadow-xs transition-transform active:scale-95 cursor-pointer"
            title="پروفایل و تنظیمات برنامه"
            aria-label="پروفایل و تنظیمات برنامه"
          >
            <UserAvatar
              name={currentUser?.displayName}
              avatarValue={currentUser?.avatarColor}
              size="md"
            />
          </button>
        </div>

        {/* Center: Screen Title ONLY */}
        <div className="flex-1 text-center px-2 min-w-0">
          <h1 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100 truncate flex items-center justify-center gap-1.5">
            {currentGroup?.isArchived && (
              <Lock
                className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0"
                aria-label="گروه قفل شده"
              />
            )}
            <span className="truncate">
              {currentGroup ? currentGroup.name : 'هم‌حساب'}
            </span>
          </h1>
        </div>

        {/* Top-Left (RTL end): Optional Compact Sync Queue Button + Notification Bell */}
        <div className="flex items-center gap-1 shrink-0">
          {offlineQueue.length > 0 && (() => {
            const errorCount = offlineQueue.filter(
              (i) => i.status === 'error'
            ).length;
            const hasErrors = errorCount > 0;
            return (
              <button
                type="button"
                onClick={() => {
                  if (hasErrors || !isOnline) {
                    setIsOfflineQueueModalOpen(true);
                  } else {
                    syncOfflineQueue({ includeErrored: false, silent: false });
                  }
                }}
                className={`relative w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                  hasErrors
                    ? 'text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                    : 'text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30'
                }`}
                title={
                  hasErrors
                    ? `${errorCount} تراکنش با خطای همگام‌سازی`
                    : `${offlineQueue.length} تراکنش در انتظار همگام‌سازی`
                }
                aria-label="همگام‌سازی تراکنش‌های آفلاین"
              >
                {hasErrors ? (
                  <AlertCircle className="w-4 h-4" />
                ) : (
                  <RefreshCw
                    className={`w-4 h-4 ${isSyncingQueue ? 'animate-spin' : ''}`}
                  />
                )}
                <span
                  className={`absolute -top-0.5 -left-0.5 min-w-[17px] h-[17px] px-1 rounded-full text-white text-[10px] font-extrabold flex items-center justify-center tabular-nums ${
                    hasErrors ? 'bg-rose-600' : 'bg-amber-600'
                  }`}
                >
                  {offlineQueue.length}
                </span>
              </button>
            );
          })()}

          <button
            type="button"
            onClick={() => {
              setHelpCategoryOverride(null);
              setIsHelpModalOpen(true);
            }}
            className="w-9 h-9 rounded-full flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            title="راهنما"
            aria-label="راهنمای استفاده از برنامه"
          >
            <HelpCircle className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => setIsNotifPopoverOpen(true)}
            className="relative w-9 h-9 rounded-full flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800 transition-colors"
            title="اعلان‌ها"
            aria-label="اعلان‌ها"
          >
            <Bell className="w-5 h-5" />
            {unreadNotificationCount > 0 && (
              <span className="absolute -top-0.5 -left-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-extrabold flex items-center justify-center tabular-nums">
                {unreadNotificationCount}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Ultra-Compact Non-Intrusive Offline Status Strip (Only shown when offline) */}
      {!isOnline && (
        <div
          role="status"
          className="bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200/80 dark:border-amber-900/60 px-4 py-1 flex items-center justify-center gap-1.5 text-[11px] font-bold text-amber-800 dark:text-amber-300"
        >
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>حالت آفلاین</span>
          {offlineQueue.length > 0 && (
            <button
              type="button"
              onClick={() => setIsOfflineQueueModalOpen(true)}
              className="underline underline-offset-2 mr-1 cursor-pointer tabular-nums"
            >
              ({offlineQueue.length} در صف)
            </button>
          )}
        </div>
      )}

      {/* Toast Notification */}
      {toastInfo && (
        <div
          className={`fixed bottom-20 left-4 right-4 sm:left-8 sm:right-auto z-50 max-w-md px-4 py-3 rounded-xl shadow-lg text-xs font-semibold flex items-center justify-between ${
            toastInfo.isError
              ? 'bg-rose-600 text-white'
              : 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
          }`}
        >
          <span>{toastInfo.text}</span>
        </div>
      )}

      {/* Main Content Container */}
      <main className="flex-1 max-w-4xl w-full min-w-0 mx-auto px-3.5 sm:px-6 py-4 sm:py-5 space-y-5 overflow-x-clip">
        {!currentGroup ? (
          /* ==================================================================
             GROUPS LIST HOME SCREEN (No group tabs shown here)
             ================================================================== */
          <div className="space-y-5">
            {/* Primary Home Actions: New Group & Join with Invite Code */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsNewGroupModalOpen(true)}
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-semibold flex items-center gap-1.5 shadow-xs transition-colors whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>گروه جدید</span>
              </button>

              <button
                type="button"
                onClick={() => setIsJoinInviteModalOpen(true)}
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 hover:bg-stone-100 dark:hover:bg-slate-800 border border-stone-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
              >
                <KeyRound className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                <span>کد دعوت</span>
              </button>
            </div>

            {/* Minimalist iOS Safari Install Prompt (Shown only on iPhone/iPad when not yet installed) */}
            {isIOS && !isInstalled && !isIOSBannerDismissed && (
              <div className="px-3.5 py-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 flex items-center justify-between gap-2.5 shadow-2xs">
                <button
                  type="button"
                  onClick={() => setIsIOSInstallModalOpen(true)}
                  className="flex items-center gap-2.5 min-w-0 flex-1 text-right cursor-pointer"
                >
                  <span className="w-8 h-8 rounded-xl bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400 flex items-center justify-center shrink-0">
                    <Share className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                      نصب هم‌حساب روی صفحه اصلی آیفون
                    </div>
                    <div className="text-[11px] text-teal-700 dark:text-teal-400 font-semibold">
                      مشاهده راهنمای ۳ مرحله‌ای Safari
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsIOSBannerDismissed(true);
                    try {
                      localStorage.setItem(
                        'hamhesab_ios_install_banner_dismissed_v1',
                        '1'
                      );
                    } catch {
                      // ignore
                    }
                  }}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-stone-100 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
                  aria-label="بستن اعلان نصب"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Active Groups List */}
            {activeUserGroups.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 py-12 px-6 text-center space-y-2.5 my-4">
                <Users className="w-10 h-10 text-teal-600 dark:text-teal-400 mx-auto opacity-85" />
                <div className="text-sm font-bold text-slate-800 dark:text-slate-200">
                  هنوز گروه فعالی ندارید
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {activeUserGroups.map((g) => {
                  const groupTxCount = db.transactions.filter(
                    (t) => t.groupId === g.id && !t.isDeleted
                  ).length;

                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => {
                        setActiveTab('transactions');
                        persistDb({ ...db, selectedGroupId: g.id });
                      }}
                      className="w-full text-right bg-white dark:bg-slate-900 hover:border-teal-500/60 dark:hover:border-teal-500/50 rounded-2xl border border-stone-200 dark:border-slate-800 p-4 sm:p-5 flex items-center justify-between gap-3 transition-all shadow-2xs hover:shadow-sm cursor-pointer"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="w-11 h-11 rounded-2xl bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400 flex items-center justify-center shrink-0">
                          <Users className="w-5 h-5" />
                        </div>
                        <div className="min-w-0 space-y-1">
                          <div className="font-extrabold text-sm sm:text-base text-slate-900 dark:text-slate-100 truncate">
                            {g.name}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
                            <span>{g.members.length} عضو</span>
                            <span>·</span>
                            <span>{groupTxCount} تراکنش</span>
                            <span>·</span>
                            <span>{g.baseCurrency}</span>
                          </div>
                        </div>
                      </div>

                      <ChevronLeft className="w-5 h-5 text-slate-400 shrink-0" />
                    </button>
                  );
                })}
              </div>
            )}

            {/* Collapsible Minimalist Archived Groups Accordion */}
            {archivedUserGroups.length > 0 && (
              <div className="pt-2 border-t border-stone-200/80 dark:border-slate-800 space-y-3">
                <button
                  type="button"
                  onClick={() => setIsArchivedAccordionOpen((prev) => !prev)}
                  aria-expanded={isArchivedAccordionOpen}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-stone-100/80 dark:bg-slate-900 hover:bg-stone-200/60 dark:hover:bg-slate-800/80 border border-stone-200/80 dark:border-slate-800 flex items-center justify-between gap-2 text-xs sm:text-sm font-bold text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Archive className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>گروه‌های آرشیوشده ({archivedUserGroups.length})</span>
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-400 transition-transform duration-200 shrink-0 ${
                      isArchivedAccordionOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {isArchivedAccordionOpen && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {archivedUserGroups.map((g) => {
                      const groupTxCount = db.transactions.filter(
                        (t) => t.groupId === g.id && !t.isDeleted
                      ).length;

                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => {
                            setActiveTab('transactions');
                            persistDb({ ...db, selectedGroupId: g.id });
                          }}
                          className="w-full text-right bg-white/80 dark:bg-slate-900/70 hover:border-amber-400/70 dark:hover:border-amber-600/60 rounded-2xl border border-stone-200 dark:border-slate-800 p-4 flex items-center justify-between gap-3 transition-all cursor-pointer"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                              <Lock className="w-4 h-4" />
                            </div>
                            <div className="min-w-0 space-y-0.5">
                              <div className="font-bold text-sm text-slate-800 dark:text-slate-200 truncate">
                                {g.name}
                              </div>
                              <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
                                <span>{g.members.length} عضو</span>
                                <span>·</span>
                                <span>{groupTxCount} تراکنش</span>
                                <span>·</span>
                                <span>{g.baseCurrency}</span>
                              </div>
                            </div>
                          </div>

                          <ChevronLeft className="w-4 h-4 text-slate-400 shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Subtle Developer Attribution Footer */}
            <DeveloperCredit />
          </div>
        ) : (
          /* ==================================================================
             ACTIVE GROUP WORKSPACE (Controlled exclusively by the single bottom bar)
             ================================================================== */
          <>
            {/* Read-Only Archived & Locked Notice */}
            {currentGroup.isArchived && (
              <div className="px-3.5 py-2.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-amber-900 dark:text-amber-300 font-bold min-w-0">
                  <Lock className="w-4 h-4 shrink-0" />
                  <span className="truncate">قفل‌شده · فقط‌خواندنی</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggleArchiveGroup(currentGroup)}
                  className="min-h-[36px] px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 whitespace-nowrap transition-colors cursor-pointer"
                >
                  <Unlock className="w-3.5 h-3.5 shrink-0" />
                  <span>خروج از آرشیو و باز کردن قفل</span>
                </button>
              </div>
            )}

            {/* TAB 1: TRANSACTIONS (تراکنش‌ها) */}
            {activeTab === 'transactions' && (
              <div className="space-y-4 min-w-0">
                {/* Clean 3-Card Financial Summary Row */}
                <div className="grid grid-cols-3 gap-2 sm:gap-4 min-w-0">
                  <div className="bg-white dark:bg-slate-900 p-3 sm:p-4 rounded-2xl border border-stone-200 dark:border-slate-800 min-w-0">
                    <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
                      کل هزینه
                    </div>
                    <div className="text-xs sm:text-lg font-extrabold text-slate-900 dark:text-slate-100 tabular-nums mt-1 truncate">
                      {formatCurrency(
                        totalGroupExpenseBase,
                        currentGroup.baseCurrency
                      )}
                    </div>
                  </div>

                  <div className="bg-white dark:bg-slate-900 p-3 sm:p-4 rounded-2xl border border-stone-200 dark:border-slate-800 min-w-0">
                    <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
                      سهم من
                    </div>
                    <div className="text-xs sm:text-lg font-extrabold text-slate-900 dark:text-slate-100 tabular-nums mt-1 truncate">
                      {formatCurrency(
                        myTotalShareBase,
                        currentGroup.baseCurrency
                      )}
                    </div>
                  </div>

                  <div className="bg-white dark:bg-slate-900 p-3 sm:p-4 rounded-2xl border border-stone-200 dark:border-slate-800 min-w-0">
                    <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
                      تراز من
                    </div>
                    <div
                      className={`text-xs sm:text-lg font-extrabold tabular-nums mt-1 truncate ${
                        myNetBalance > 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : myNetBalance < 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-500'
                      }`}
                    >
                      {myNetBalance > 0
                        ? `+${formatCurrency(
                            myNetBalance,
                            currentGroup.baseCurrency
                          )}`
                        : myNetBalance < 0
                        ? `-${formatCurrency(
                            Math.abs(myNetBalance),
                            currentGroup.baseCurrency
                          )}`
                        : 'تسویه (۰)'}
                    </div>
                  </div>
                </div>

                {/* Transactions Feed Card */}
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 p-3.5 sm:p-5 space-y-4 min-w-0">
                  {/* Search & Filter Bar */}
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pb-3 border-b border-stone-100 dark:border-slate-800">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="جستجو در تراکنش‌ها..."
                        className="w-full min-h-[40px] pr-10 pl-3 py-1.5 rounded-xl bg-stone-50 dark:bg-slate-800/70 border border-stone-200 dark:border-slate-700 text-xs sm:text-sm"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-1 p-1 bg-stone-100 dark:bg-slate-800 rounded-xl">
                        {(
                          [
                            { id: 'all', label: 'همه' },
                            { id: 'expense', label: 'هزینه' },
                            { id: 'transfer', label: 'تسویه' },
                          ] as {
                            id: 'all' | TransactionType;
                            label: string;
                          }[]
                        ).map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => setTypeFilter(t.id)}
                            className={`min-h-[32px] px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                              typeFilter === t.id
                                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                                : 'text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            {t.label}
                          </button>
                        ))}
                      </div>

                      <select
                        value={categoryFilter}
                        onChange={(e) =>
                          setCategoryFilter(
                            e.target.value as 'all' | CategoryId
                          )
                        }
                        aria-label="فیلتر دسته‌بندی"
                        className="min-h-[38px] px-2.5 py-1 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-xs font-medium"
                      >
                        <option value="all">همه دسته‌ها</option>
                        {getGroupCategories(currentGroup).map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.iconName} {c.nameFa}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Transactions List */}
                  {filteredTransactions.length === 0 ? (
                    <div className="py-10 text-center text-xs font-semibold text-slate-400 dark:text-slate-500">
                      تراکنشی ثبت نشده
                    </div>
                  ) : (
                    <div className="divide-y divide-stone-100 dark:divide-slate-800">
                      {filteredTransactions.map((tx) => {
                        const payerNames = tx.payers
                          .map((p) => {
                            const memberObj = currentGroup.members.find(
                              (m) => m.id === p.memberId
                            );
                            const mName = formatMemberDisplayName(
                              memberObj,
                              currentGroup.members
                            );
                            return tx.payers.length > 1
                              ? `${mName} (${formatCurrency(
                                  p.amount,
                                  tx.currency
                                )})`
                              : mName;
                          })
                          .join(' + ');

                        const mySplit = tx.splits.find(
                          (s) => s.memberId === currentGroup.activeMemberId
                        );
                        const canModify = canMemberModifyTransaction(
                          currentGroup,
                          tx
                        );
                        const transferTargetMember = currentGroup.members.find(
                          (m) => m.id === tx.splits[0]?.memberId
                        );

                        return (
                          <div
                            key={tx.id}
                            className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-stone-50/60 dark:hover:bg-slate-800/30 px-1.5 sm:px-2 rounded-xl transition-colors min-w-0"
                          >
                            <div className="flex items-start gap-2.5 sm:gap-3 min-w-0 flex-1">
                              <div
                                className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                                  tx.type === 'transfer'
                                    ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400'
                                    : 'bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400'
                                }`}
                              >
                                {tx.type === 'transfer' ? (
                                  <ArrowLeftRight className="w-4 h-4 sm:w-5 sm:h-5" />
                                ) : (
                                  <Receipt className="w-4 h-4 sm:w-5 sm:h-5" />
                                )}
                              </div>

                              <div className="space-y-1 min-w-0 flex-1">
                                {/* Compact Single-Line Transaction Header: Title + Sync Status + Persian Date Inline */}
                                <div className="flex items-center justify-between gap-2 min-w-0">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <span className="font-bold text-sm sm:text-base text-slate-900 dark:text-slate-100 truncate">
                                      {tx.title}
                                    </span>
                                    {tx.syncStatus === 'pending' && (
                                      <span
                                        className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400 shrink-0"
                                        title="در انتظار همگام‌سازی با سرور"
                                      >
                                        <CloudUpload className="w-3 h-3" />
                                        <span className="hidden sm:inline">در انتظار</span>
                                      </span>
                                    )}
                                    {tx.syncStatus === 'error' && (
                                      <button
                                        type="button"
                                        onClick={() => setIsOfflineQueueModalOpen(true)}
                                        className="inline-flex items-center gap-0.5 text-[10px] font-bold text-rose-600 dark:text-rose-400 hover:underline shrink-0 cursor-pointer"
                                        title={tx.syncError || 'خطا در همگام‌سازی'}
                                      >
                                        <AlertCircle className="w-3 h-3" />
                                        <span>خطای ارسال</span>
                                      </button>
                                    )}
                                  </div>
                                  <span className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                                    {formatPersianDate(tx.date)}
                                  </span>
                                </div>

                                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                                  {tx.type === 'transfer' ? (
                                    <span className="truncate">
                                      از{' '}
                                      <strong className="text-slate-700 dark:text-slate-200">
                                        {payerNames}
                                      </strong>{' '}
                                      به{' '}
                                      <strong className="text-slate-700 dark:text-slate-200">
                                        {formatMemberDisplayName(
                                          transferTargetMember,
                                          currentGroup.members
                                        )}
                                      </strong>
                                    </span>
                                  ) : (
                                    <>
                                      <span className="truncate">
                                        {
                                          getCategoryMeta(
                                            tx.category,
                                            currentGroup
                                          ).iconName
                                        }{' '}
                                        {
                                          getCategoryMeta(
                                            tx.category,
                                            currentGroup
                                          ).nameFa
                                        }
                                      </span>
                                      {tx.splitMethod === 'itemized' &&
                                        tx.itemizedData &&
                                        tx.itemizedData.items.length > 0 && (
                                          <>
                                            <span aria-hidden="true">·</span>
                                            <span className="text-teal-700 dark:text-teal-400 font-medium tabular-nums">
                                              فاکتور ({tx.itemizedData.items.length}{' '}
                                              آیتم)
                                            </span>
                                          </>
                                        )}
                                      {tx.payers.length <= 1 && (
                                        <>
                                          <span aria-hidden="true">·</span>
                                          <span className="truncate">
                                            پرداخت: {payerNames}
                                          </span>
                                        </>
                                      )}
                                    </>
                                  )}
                                </div>

                                {tx.type === 'expense' &&
                                  tx.payers.length > 1 && (
                                    <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed tabular-nums">
                                      پرداخت:{' '}
                                      <span className="text-slate-700 dark:text-slate-300 font-medium">
                                        {payerNames}
                                      </span>
                                    </div>
                                  )}

                                {tx.note && (
                                  <p className="text-xs text-slate-400 dark:text-slate-500 truncate">
                                    {tx.note}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0 border-t sm:border-t-0 border-stone-100 dark:border-slate-800 pt-2 sm:pt-0">
                              <div className="text-right sm:text-left min-w-0">
                                <div className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                                  {formatCurrency(tx.amount, tx.currency)}
                                </div>

                                {tx.currency !== currentGroup.baseCurrency && (
                                  <div className="text-[11px] text-amber-700 dark:text-amber-400 tabular-nums">
                                    معادل:{' '}
                                    {formatCurrency(
                                      tx.baseAmount,
                                      currentGroup.baseCurrency
                                    )}
                                  </div>
                                )}

                                {tx.type === 'expense' && (
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                    {mySplit
                                      ? `سهم من: ${formatCurrency(
                                          mySplit.amount,
                                          tx.currency
                                        )}`
                                      : 'شامل من نیست'}
                                  </div>
                                )}
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                {canModify ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingTx(tx);
                                        setPrefillTransfer(null);
                                        setIsTxModalOpen(true);
                                      }}
                                      className="w-8 h-8 rounded-lg text-slate-500 hover:text-teal-700 dark:hover:text-teal-400 hover:bg-stone-100 dark:hover:bg-slate-800 flex items-center justify-center transition-colors"
                                      aria-label="ویرایش تراکنش"
                                      title="ویرایش"
                                    >
                                      <Edit3 className="w-4 h-4" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleSoftDeleteTransaction(tx)
                                      }
                                      className="w-8 h-8 rounded-lg text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center justify-center transition-colors"
                                      aria-label="حذف تراکنش"
                                      title="حذف"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </>
                                ) : (
                                  <span
                                    className="w-8 h-8 text-slate-400 flex items-center justify-center"
                                    title="قفل شده"
                                    aria-label="قفل شده"
                                  >
                                    <Lock className="w-3.5 h-3.5" />
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Single Prominent Circular Icon-Only "+" Button to Add a Transaction */}
                {!currentGroup.isArchived && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTx(null);
                      setPrefillTransfer(null);
                      setIsTxModalOpen(true);
                    }}
                    className="fixed bottom-20 left-5 sm:left-8 z-30 w-14 h-14 rounded-full bg-teal-600 hover:bg-teal-700 text-white shadow-lg flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
                    aria-label="ثبت تراکنش"
                    title="ثبت تراکنش"
                  >
                    <Plus className="w-6 h-6" />
                  </button>
                )}
              </div>
            )}

            {/* TAB 2: BALANCES (تراز) */}
            {activeTab === 'balances' && (
              <BalancesView
                group={currentGroup}
                balances={balances}
                settlements={settlements}
                totalGroupExpenseBase={totalGroupExpenseBase}
                onMarkSettlementPaid={handleMarkSettlementPaid}
              />
            )}

            {/* TAB 3: REPORTS (گزارش‌ها) */}
            {activeTab === 'analytics' && currentUser && (
              <AnalyticsAndRecurringView
                group={currentGroup}
                currentUser={currentUser}
                transactions={db.transactions}
                totalGroupExpenseBase={totalGroupExpenseBase}
                myTotalShareBase={myTotalShareBase}
                persianMonthFilter={persianMonthFilter}
                onChangeMonthFilter={setPersianMonthFilter}
              />
            )}

            {/* TAB 4: SETTINGS (تنظیمات) */}
            {activeTab === 'settings' && currentUser && (
              <MembersAndSettingsView
                group={currentGroup}
                currentUser={currentUser}
                knownContacts={knownContacts}
                transactions={db.transactions}
                recurringTemplates={groupRecurringTemplates}
                activityLogs={groupActivityLogs}
                deletedTransactions={deletedTransactions}
                onRestoreTransaction={handleRestoreTransaction}
                onPermanentDeleteTransaction={handlePermanentDeleteTransaction}
                onUpdateGroup={async (updatedGroup, logDesc) => {
                  const prevLinkedIds = new Set(
                    currentGroup.members
                      .map((m) => m.linkedUserId)
                      .filter(Boolean) as string[]
                  );
                  const newlyAddedLinkedMembers = updatedGroup.members.filter(
                    (m) =>
                      m.linkedUserId &&
                      m.linkedUserId !== currentUser.userId &&
                      !prevLinkedIds.has(m.linkedUserId)
                  );
                  const addedMemberNotifs: AppNotification[] =
                    newlyAddedLinkedMembers.map((m) => ({
                      id: `notif-${Date.now()}-${Math.random()
                        .toString(36)
                        .slice(2, 7)}`,
                      recipientUserId: m.linkedUserId!,
                      groupId: updatedGroup.id,
                      groupName: updatedGroup.name,
                      actorUserId: currentUser.userId,
                      actorName: currentUser.displayName,
                      actorTag: currentUser.tag,
                      eventType: 'member_joined' as const,
                      title: `افزوده شدن به گروه «${updatedGroup.name}»`,
                      message: `${currentUser.displayName} شما را به گروه «${updatedGroup.name}» اضافه کرد.`,
                      isRead: false,
                      createdAt: new Date().toISOString(),
                    }));

                  const nextGroups = db.groups.map((g) =>
                    g.id === updatedGroup.id ? updatedGroup : g
                  );
                  const logObj = logDesc
                    ? createLogItem(
                        updatedGroup.id,
                        'settings_change',
                        updatedGroup.name,
                        logDesc
                      )
                    : undefined;
                  const nextLogs = logObj
                    ? [logObj, ...db.activityLogs]
                    : db.activityLogs;
                  await persistDb({
                    ...db,
                    groups: nextGroups,
                    activityLogs: nextLogs,
                    notifications: [
                      ...addedMemberNotifs,
                      ...(db.notifications || []),
                    ],
                  });
                  await storageService.updateGroupInCloud(
                    updatedGroup,
                    logObj,
                    addedMemberNotifs.length > 0 ? addedMemberNotifs : undefined
                  );
                }}
                onSaveCategory={handleSaveCategory}
                onDeleteCategory={handleDeleteCategory}
                onToggleArchiveGroup={handleToggleArchiveGroup}
                onLeaveGroup={handleLeaveGroup}
                onPermanentDeleteGroup={handlePermanentDeleteGroup}
                onToggleMuteGroup={handleToggleMuteGroup}
                onExportCsv={handleExportCsv}
                onCopySettlementSummary={async () => {
                  const text = buildPersianShareSummaryText(
                    currentGroup,
                    balances,
                    settlements,
                    totalGroupExpenseBase
                  );
                  await navigator.clipboard.writeText(text);
                  showToast('متن خلاصه صورت‌حساب کپی شد.');
                }}
              />
            )}
          </>
        )}
      </main>

      {/* SINGLE Bottom Navigation Bar ONLY (Rendered when inside a group) */}
      {currentGroup && (
        <nav
          aria-label="منوی گروه"
          className="fixed bottom-0 left-0 right-0 z-40 min-h-16 pb-[env(safe-area-inset-bottom)] bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-stone-200 dark:border-slate-800"
        >
          <div className="max-w-lg mx-auto h-16 grid grid-cols-4 items-center px-2">
            {GROUP_BOTTOM_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`h-12 rounded-xl flex flex-col items-center justify-center transition-colors cursor-pointer ${
                    isActive
                      ? 'text-teal-700 dark:text-teal-400 font-extrabold'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span className="text-[11px] mt-1 whitespace-nowrap">
                    {tab.label}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Modals */}
      {currentGroup && (
        <TransactionModal
          isOpen={isTxModalOpen}
          onClose={() => {
            setIsTxModalOpen(false);
            setEditingTx(null);
            setPrefillTransfer(null);
          }}
          group={currentGroup}
          onOpenHelp={() => {
            setHelpCategoryOverride('splits');
            setIsHelpModalOpen(true);
          }}
          editingTransaction={editingTx}
          prefillTransfer={prefillTransfer}
          onQuickAddCategory={async (newCat) => {
            await handleSaveCategory(newCat, false);
            showToast(`دسته‌بندی «${newCat.nameFa}» اضافه شد.`);
          }}
          onSave={handleSaveTransaction}
        />
      )}

      {currentUser && (
        <>
          <NewGroupModal
            isOpen={isNewGroupModalOpen}
            onClose={() => setIsNewGroupModalOpen(false)}
            currentUser={currentUser}
            knownContacts={knownContacts}
            onCreateGroup={handleCreateNewGroup}
          />

          <JoinGroupByInviteModal
            isOpen={isJoinInviteModalOpen}
            initialInviteCode={urlInviteCode}
            initialGroupToken={urlGroupToken}
            onClose={() => {
              setIsJoinInviteModalOpen(false);
              setUrlInviteCode('');
              setUrlGroupToken('');
            }}
            currentUser={currentUser}
            allGroups={db.groups}
            onClaimOrJoinGroup={handleClaimOrJoinGroup}
          />

          <NotificationCenterPopover
            isOpen={isNotifPopoverOpen}
            onClose={() => setIsNotifPopoverOpen(false)}
            currentUser={currentUser}
            currentGroup={currentGroup}
            notifications={myNotifications}
            onSelectNotification={async (notif) => {
              const nextNotifs = (db.notifications || []).map((n) =>
                n.id === notif.id ? { ...n, isRead: true } : n
              );
              await persistDb({
                ...db,
                selectedGroupId: notif.groupId,
                notifications: nextNotifs,
              });
              await storageService.markNotificationsReadInCloud(
                currentUser.userId,
                { notificationId: notif.id }
              );
              setActiveTab(
                notif.eventType === 'member_joined'
                  ? 'settings'
                  : 'transactions'
              );
              setIsNotifPopoverOpen(false);
            }}
            onMarkAllRead={async () => {
              const nextNotifs = (db.notifications || []).map((n) =>
                n.recipientUserId === currentUser.userId
                  ? { ...n, isRead: true }
                  : n
              );
              await persistDb({ ...db, notifications: nextNotifs });
              await storageService.markNotificationsReadInCloud(
                currentUser.userId,
                { markAll: true }
              );
              showToast('همه اعلان‌ها خوانده شد.');
            }}
            onToggleMuteCurrentGroup={handleToggleMuteGroup}
          />
        </>
      )}

      {/* Profile & App Settings Modal (Includes Cross-Device Login & Theme Toggle) */}
      <ProfileAndOnboardingModal
        isOpen={needsInitialOnboarding || isProfileModalOpen}
        isInitialOnboarding={needsInitialOnboarding}
        currentUser={currentUser}
        isDark={isDark}
        onToggleTheme={() => setIsDark((prev) => !prev)}
        onClose={() => setIsProfileModalOpen(false)}
        onSaveProfile={handleSaveUserProfile}
        onSignOut={handleSignOutProfile}
      />

      {/* Mandatory Password Change Modal (when signed in using an admin-issued temporary password) */}
      <ForcePasswordChangeModal
        isOpen={!needsInitialOnboarding && Boolean(currentUser?.mustChangePassword)}
        currentUser={currentUser || null}
        onCompleted={(updatedUser) => {
          const nextUsers = db.users.map((u) =>
            u.userId === updatedUser.userId ? updatedUser : u
          );
          void persistDb({ ...db, users: nextUsers });
          showToast('رمز عبور جدید با موفقیت ثبت شد.');
        }}
        onSignOut={handleSignOutProfile}
      />

      {/* Offline Sync Queue Sheet (for inspecting, retrying, or discarding queued transactions) */}
      <OfflineSyncQueueModal
        isOpen={isOfflineQueueModalOpen}
        onClose={() => setIsOfflineQueueModalOpen(false)}
        items={offlineQueue}
        isOnline={isOnline}
        isSyncing={isSyncingQueue}
        onSyncAll={() => {
          offlineQueueService.resetToPending(currentUserId);
          syncOfflineQueue({ includeErrored: false, silent: false });
        }}
        onRetryItem={handleRetryQueuedItem}
        onDiscardItem={handleDiscardQueuedItem}
      />

      {/* iOS Safari Add to Home Screen Guide Modal */}
      <IOSInstallGuideModal
        isOpen={isIOSInstallModalOpen}
        onClose={() => setIsIOSInstallModalOpen(false)}
        isIOSNonSafari={isIOSNonSafari}
      />

      {/* Quick Categorized In-App Help Modal (Reachable from everywhere via Header ? or TransactionModal ?) */}
      <HelpModal
        isOpen={isHelpModalOpen}
        onClose={() => {
          setIsHelpModalOpen(false);
          setHelpCategoryOverride(null);
        }}
        initialCategory={
          helpCategoryOverride ||
          ((!currentGroup
            ? 'groups'
            : activeTab === 'balances'
              ? 'settlements'
              : activeTab === 'transactions'
                ? 'splits'
                : 'groups') as HelpCategoryId)
        }
      />
    </div>
  );
}
