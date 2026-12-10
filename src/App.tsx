import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowLeftRight,
  Bell,
  Compass,
  Edit3,
  History,
  Home,
  KeyRound,
  Lock,
  Moon,
  PieChart,
  Plus,
  Receipt,
  Scale,
  Search,
  Settings,
  Sun,
  Trash2,
  TrendingUp,
  User,
  Users,
} from 'lucide-react';
import {
  ActivityActionType,
  ActivityLogItem,
  AppDatabase,
  AppNotification,
  CategoryId,
  CustomCategory,
  Group,
  Member,
  RecurringExpenseTemplate,
  SuggestedSettlement,
  Transaction,
  TransactionType,
  UserProfile,
} from './types';
import { storageService } from './services/storageService';
import { notificationService } from './services/notificationService';
import {
  PERSIAN_MONTHS,
  dateToPersianMonthKey,
  formatCurrency,
  formatMemberDisplayName,
  formatPersianDate,
  formatPersianDateTime,
  getCategoryMeta,
  getDefaultExchangeRate,
  getGroupCategories,
} from './utils/formatters';
import {
  buildPersianShareSummaryText,
  calculateGroupBalances,
  canMemberModifyTransaction,
  computeSplitsForAmount,
  getTransactionMonthKey,
  isCategoryUsedInGroup,
  simplifyGroupDebts,
} from './utils/financeEngine';
import { exportGroupToExcel } from './utils/excelExport';
import { TransactionModal } from './components/TransactionModal';
import { NewGroupModal } from './components/NewGroupModal';
import { BalancesView } from './components/BalancesView';
import { AnalyticsAndRecurringView } from './components/AnalyticsAndRecurringView';
import { HistoryAndTrashView } from './components/HistoryAndTrashView';
import { MembersAndSettingsView } from './components/MembersAndSettingsView';
import { ProfileAndOnboardingModal } from './components/ProfileAndOnboardingModal';
import { JoinGroupByInviteModal } from './components/JoinGroupByInviteModal';
import { NotificationCenterPopover } from './components/NotificationCenterPopover';
import { PWAInstallButton } from './components/PWAInstallButton';

type ActiveTab =
  | 'transactions'
  | 'balances'
  | 'analytics'
  | 'history'
  | 'settings';

const GROUP_TABS: {
  id: ActiveTab;
  label: string;
  shortLabel: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  {
    id: 'transactions',
    label: 'تراکنش‌ها',
    shortLabel: 'تراکنش‌ها',
    icon: Receipt,
  },
  {
    id: 'balances',
    label: 'تراز و تسویه',
    shortLabel: 'تراز و تسویه',
    icon: Scale,
  },
  {
    id: 'analytics',
    label: 'گزارش و قبوض',
    shortLabel: 'گزارش و قبوض',
    icon: PieChart,
  },
  {
    id: 'history',
    label: 'تاریخچه و زباله',
    shortLabel: 'تاریخچه و زباله',
    icon: History,
  },
  {
    id: 'settings',
    label: 'اشتراک و تنظیمات',
    shortLabel: 'اشتراک و تنظیمات',
    icon: Settings,
  },
];

export default function App() {
  const [db, setDb] = useState<AppDatabase | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('transactions');
  const [groupScopeTab, setGroupScopeTab] = useState<'active' | 'archived'>(
    'active'
  );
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
  const [isNotifPopoverOpen, setIsNotifPopoverOpen] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);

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

  // Initial load + URL ?invite=CODE detection
  useEffect(() => {
    storageService.loadDatabase().then((loaded) => {
      setDb(loaded);
      const params = new URLSearchParams(window.location.search);
      const code = params.get('invite');
      if (code) {
        setUrlInviteCode(code.trim().toUpperCase());
        if (loaded.hasCompletedOnboarding && loaded.currentUserId) {
          setIsJoinInviteModalOpen(true);
        }
      }
    });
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

  // Auto-polling from Cloudflare D1 every 20 seconds and on window focus
  const refreshFromCloud = useCallback(async () => {
    if (!currentUser) return;
    if (!storageService.isCloudflareD1Connected()) return;
    const updated = await storageService.loadDatabase();
    setDb(updated);
  }, [currentUser]);

  useEffect(() => {
    if (!currentUser) return;
    const interval = setInterval(() => {
      refreshFromCloud();
    }, 20000);

    const handleFocus = () => {
      refreshFromCloud();
    };
    window.addEventListener('focus', handleFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
    };
  }, [currentUser, refreshFromCloud]);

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

  const activeUserGroups = useMemo(
    () => allUserGroups.filter((g) => !g.isArchived),
    [allUserGroups]
  );

  const archivedUserGroups = useMemo(
    () => allUserGroups.filter((g) => Boolean(g.isArchived)),
    [allUserGroups]
  );

  const scopedGroups =
    groupScopeTab === 'archived' ? archivedUserGroups : activeUserGroups;

  const currentGroup: Group | undefined = useMemo(() => {
    if (scopedGroups.length === 0) return undefined;
    return (
      scopedGroups.find((g) => g.id === db?.selectedGroupId) || scopedGroups[0]
    );
  }, [scopedGroups, db?.selectedGroupId]);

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
        totalGroupIncomeBase: 0,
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

  // Save or Restore User Profile
  const handleSaveUserProfile = async (
    updatedUser: UserProfile,
    isRestored = false
  ) => {
    const exists = db.users.some((u) => u.userId === updatedUser.userId);
    const nextUsers = exists
      ? db.users.map((u) =>
          u.userId === updatedUser.userId ? updatedUser : u
        )
      : [...db.users, updatedUser];

    // Update displayName & avatarColor across all linked groups while preserving userId
    const nextGroups = db.groups.map((g) => ({
      ...g,
      members: g.members.map((m) =>
        m.linkedUserId === updatedUser.userId
          ? {
              ...m,
              name: updatedUser.displayName,
              avatarColor: updatedUser.avatarColor,
              linkedUserTag: updatedUser.tag,
            }
          : m
      ),
    }));

    const nextDb: AppDatabase = {
      ...db,
      users: nextUsers,
      currentUserId: updatedUser.userId,
      hasCompletedOnboarding: true,
      groups: nextGroups,
    };

    await persistDb(nextDb);
    const syncRes = await storageService.syncUserProfile(updatedUser);

    if (isRestored) {
      const synced = await storageService.loadDatabase();
      setDb(synced);
      showToast(`پروفایل «${updatedUser.displayName}» با موفقیت بازیابی شد.`);
    } else if (!syncRes.ok && syncRes.error) {
      showToast(syncRes.error, true);
    } else {
      showToast(`پروفایل «${updatedUser.displayName}» ذخیره شد.`);
    }

    if (urlInviteCode) {
      setIsJoinInviteModalOpen(true);
    }
  };

  // Create New Group (Frontend + Cloudflare D1 `/api/groups` with localStorage fallback)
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

    // Immediately switch to active groups, set transactions tab, update groups list, and auto-select the newly created group
    setGroupScopeTab('active');
    setActiveTab('transactions');
    setIsNewGroupModalOpen(false);

    const nextDb: AppDatabase = {
      ...db,
      groups: [newGroup, ...db.groups.filter((g) => g.id !== newGroup.id)],
      selectedGroupId: newGroup.id,
      activityLogs: [log, ...db.activityLogs],
    };
    await persistDb(nextDb);

    const cloudRes = await storageService.createGroupInCloud(
      newGroup,
      currentUser,
      log
    );

    if (!cloudRes.ok && cloudRes.error) {
      showToast(
        `${cloudRes.error} (گروه در حافظه دستگاه ذخیره شد)`,
        true
      );
    } else {
      showToast(
        `گروه «${newGroup.name}» ساخته شد! کد دعوت: ${newGroup.inviteCode}`
      );
    }
  };

  // Claim an existing Unclaimed/Offline slot OR join as a new participant via Invite Code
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
      setGroupScopeTab(targetGroup.isArchived ? 'archived' : 'active');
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
      updatedMembers = [...targetGroup.members, newMember];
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
      mode === 'claim_existing'
        ? 'با کد دعوت وارد گروه شد و جایگاه خود را به حساب کاربری متصل کرد.'
        : 'با کد دعوت به عنوان عضو جدید به گروه پیوست.'
    );

    const newNotifs = await notificationService.createNotificationsForGroupEvent(
      {
        group: updatedGroup,
        allUsers: db.users,
        actor: currentUser,
        eventType: 'member_joined',
        title: `پیوستن عضو جدید به «${updatedGroup.name}»`,
        message: `${currentUser.displayName} با کد دعوت به گروه متصل شد.`,
      }
    );

    const groupExistsLocally = db.groups.some((g) => g.id === updatedGroup.id);
    const nextGroups = groupExistsLocally
      ? db.groups.map((g) => (g.id === updatedGroup.id ? updatedGroup : g))
      : [updatedGroup, ...db.groups];

    setGroupScopeTab(updatedGroup.isArchived ? 'archived' : 'active');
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
      showToast(
        `هویت شما («${currentUser.displayName}») به گروه «${updatedGroup.name}» متصل شد!`
      );
    }
  };

  // Archive / Unarchive Group (Read-Only mode)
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
          message: `${currentUser.displayName} گروه «${group.name}» را به حالت آرشیو (فقط‌خواندنی) منتقل کرد.`,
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
    setGroupScopeTab(nextArchived ? 'archived' : 'active');
    if (!cloudRes.ok && cloudRes.error) {
      showToast(cloudRes.error, true);
    } else {
      showToast(
        nextArchived
          ? `گروه «${group.name}» به بخش آرشیوشده‌ها (فقط‌خواندنی) منتقل شد.`
          : `گروه «${group.name}» مجدداً فعال شد.`
      );
    }
  };

  // Leave Group (Unlink non-creator userId while preserving historical expense integrity)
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

    const remainingVisible = db.groups.filter(
      (g) =>
        g.id !== group.id &&
        (g.creatorUserId === currentUser.userId ||
          g.members.some((m) => m.linkedUserId === currentUser.userId))
    );

    await persistDb({
      ...db,
      groups: db.groups.map((g) => (g.id === group.id ? updatedGroup : g)),
      selectedGroupId: remainingVisible[0]?.id || '',
      activityLogs: [log, ...db.activityLogs],
    });

    await storageService.updateGroupInCloud(updatedGroup, log);
    showToast(`از گروه «${group.name}» خارج شدید.`);
  };

  // Permanent Delete Group (Creator only + Cascades in D1)
  const handlePermanentDeleteGroup = async (group: Group) => {
    if (!currentUser) return;
    const remainingGroups = db.groups.filter((g) => g.id !== group.id);
    const remainingVisible = remainingGroups.filter(
      (g) =>
        g.creatorUserId === currentUser.userId ||
        g.members.some((m) => m.linkedUserId === currentUser.userId)
    );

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
      selectedGroupId: remainingVisible[0]?.id || '',
    });

    const cloudRes = await storageService.deleteGroupInCloud(
      group.id,
      currentUser.userId
    );
    if (!cloudRes.ok && cloudRes.error) {
      showToast(cloudRes.error, true);
    } else {
      showToast(
        `گروه «${group.name}» و تمامی داده‌های آن به طور دائمی حذف شد.`
      );
    }
  };

  // Save (Create or Edit) Transaction + Trigger Event Notifications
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

      const updatedTx: Transaction = {
        ...oldTx,
        ...txData,
        updatedAt: new Date().toISOString(),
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
      const newTx: Transaction = {
        ...txData,
        id: `tx-${Date.now()}`,
        createdByMemberId: activeMember?.id || currentGroup.activeMemberId,
        createdByUserId: currentUser.userId,
        createdAt: new Date().toISOString(),
      };
      const actionType: ActivityActionType =
        newTx.type === 'transfer' ? 'settle_debt' : 'create_transaction';

      const log = createLogItem(
        currentGroup.id,
        actionType,
        newTx.title,
        `${
          newTx.type === 'expense'
            ? 'هزینه جدید'
            : newTx.type === 'transfer'
            ? 'انتقال وجه تسویه'
            : 'درآمد مشترک'
        } به مبلغ ${formatCurrency(newTx.amount, newTx.currency)} ثبت کرد.`,
        { newAmountBase: newTx.baseAmount }
      );

      const newNotifs =
        await notificationService.createNotificationsForGroupEvent({
          group: currentGroup,
          allUsers: db.users,
          actor: currentUser,
          eventType:
            newTx.type === 'expense'
              ? 'expense_added'
              : newTx.type === 'transfer'
              ? 'settlement_added'
              : 'income_added',
          title:
            newTx.type === 'expense'
              ? `ثبت هزینه جدید در «${currentGroup.name}»`
              : newTx.type === 'transfer'
              ? `ثبت تسویه حساب در «${currentGroup.name}»`
              : `ثبت درآمد مشترک در «${currentGroup.name}»`,
          message: `${currentUser.displayName} مورد «${
            newTx.title
          }» (${formatCurrency(newTx.amount, newTx.currency)}) را ثبت کرد.`,
          transactionId: newTx.id,
        });

      await persistDb({
        ...db,
        transactions: [newTx, ...db.transactions],
        activityLogs: [log, ...db.activityLogs],
        notifications: [...newNotifs, ...(db.notifications || [])],
      });

      const cloudRes = await storageService.createExpenseInCloud(
        currentGroup.id,
        {
          transaction: newTx,
          log,
          notifications: newNotifs,
        }
      );
      if (!cloudRes.ok && cloudRes.error) {
        showToast(cloudRes.error, true);
      } else {
        showToast('تراکنش جدید ثبت شد.');
      }
    }
  };

  // Soft Delete Transaction -> Move to Trash
  const handleSoftDeleteTransaction = async (tx: Transaction) => {
    if (!currentGroup || !currentUser || currentGroup.isArchived) return;
    if (!canMemberModifyTransaction(currentGroup, tx)) {
      showToast(
        'فقط ثبت‌کننده هزینه یا مدیر گروه اجازه حذف این مورد را دارد.',
        true
      );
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
    showToast(`«${tx.title}» به سطل زباله منتقل شد (قابل بازیابی).`);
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
    showToast(`«${target.title}» با موفقیت بازیابی شد.`);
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

  // One-click Mark Suggested Settlement as Paid
  const handleMarkSettlementPaid = async (s: SuggestedSettlement) => {
    if (!currentGroup || !currentUser || currentGroup.isArchived) return;
    const title = `تسویه حساب ${s.fromMemberName} با ${s.toMemberName}`;
    const newTx: Transaction = {
      id: `tx-settle-${Date.now()}`,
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
      note: 'ثبت مستقیم با یک کلیک از پیشنهاد هوشمند تسویه',
      createdByMemberId: activeMember?.id || currentGroup.activeMemberId,
      createdByUserId: currentUser.userId,
      createdAt: new Date().toISOString(),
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

    await persistDb({
      ...db,
      transactions: [newTx, ...db.transactions],
      activityLogs: [log, ...db.activityLogs],
      notifications: [...newNotifs, ...(db.notifications || [])],
    });

    await storageService.createExpenseInCloud(currentGroup.id, {
      transaction: newTx,
      log,
      notifications: newNotifs,
    });
    showToast(`تسویه حساب ${s.fromMemberName} به ${s.toMemberName} ثبت شد!`);
  };

  // Recurring Expenses Generator
  const buildTransactionFromRecurring = (
    template: RecurringExpenseTemplate,
    targetMonthKey: string
  ): Transaction => {
    const grp = currentGroup!;
    const activeMembers = grp.members.filter((m) => !m.isArchived);
    const activeIds = activeMembers.map((m) => m.id);
    const customValues: Record<string, number> = {};
    activeMembers.forEach((m) => {
      if (template.splitMethod === 'percentage') {
        customValues[m.id] =
          m.defaultPercentage ??
          Math.round(100 / Math.max(1, activeMembers.length));
      } else if (template.splitMethod === 'shares') {
        customValues[m.id] = m.defaultShares ?? 1;
      }
    });

    const splitRes = computeSplitsForAmount(
      template.amount,
      template.splitMethod,
      activeIds,
      customValues
    );
    const rate = getDefaultExchangeRate(
      template.currency,
      grp.baseCurrency
    );
    const monthLabel =
      PERSIAN_MONTHS.find((m) => m.key === targetMonthKey)?.label ||
      targetMonthKey;

    return {
      id: `tx-rec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      groupId: grp.id,
      type: 'expense',
      title: `${template.title} (${monthLabel})`,
      category: template.category,
      amount: template.amount,
      currency: template.currency,
      exchangeRate: rate,
      baseAmount: Math.round(template.amount * rate),
      date: new Date().toISOString().slice(0, 10),
      persianMonthKey: targetMonthKey,
      payers: [{ memberId: template.payerMemberId, amount: template.amount }],
      splitMethod: template.splitMethod,
      splits: splitRes.splits,
      note: 'تولید خودکار از بخش هزینه‌های تکراری ماهانه',
      createdByMemberId: activeMember?.id || grp.activeMemberId,
      createdByUserId: currentUser?.userId,
      createdAt: new Date().toISOString(),
      recurringTemplateId: template.id,
    };
  };

  const handleGenerateRecurringExpense = async (
    template: RecurringExpenseTemplate,
    targetMonthKey: string
  ) => {
    if (!currentGroup || !currentUser || currentGroup.isArchived) return;
    const tx = buildTransactionFromRecurring(template, targetMonthKey);
    const updatedTpl: RecurringExpenseTemplate = {
      ...template,
      lastGeneratedMonthKey: targetMonthKey,
    };
    const updatedRecs = db.recurringTemplates.map((r) =>
      r.id === template.id ? updatedTpl : r
    );
    const log = createLogItem(
      currentGroup.id,
      'generate_recurring',
      tx.title,
      `هزینه تکراری را به مبلغ ${formatCurrency(
        tx.amount,
        tx.currency
      )} ثبت کرد.`,
      { newAmountBase: tx.baseAmount }
    );

    const newNotifs =
      await notificationService.createNotificationsForGroupEvent({
        group: currentGroup,
        allUsers: db.users,
        actor: currentUser,
        eventType: 'expense_added',
        title: `ثبت هزینه ماهانه در «${currentGroup.name}»`,
        message: `${currentUser.displayName} هزینه تکراری «${tx.title}» را ثبت کرد.`,
        transactionId: tx.id,
      });

    await persistDb({
      ...db,
      transactions: [tx, ...db.transactions],
      recurringTemplates: updatedRecs,
      activityLogs: [log, ...db.activityLogs],
      notifications: [...newNotifs, ...(db.notifications || [])],
    });

    await storageService.createExpenseInCloud(currentGroup.id, {
      transaction: tx,
      recurringTemplate: updatedTpl,
      log,
      notifications: newNotifs,
    });
    showToast(`«${tx.title}» در لیست تراکنش‌ها ثبت شد.`);
  };

  const handleGenerateAllRecurringForMonth = async (targetMonthKey: string) => {
    if (!currentGroup || currentGroup.isArchived) return;
    const pendingTemplates = groupRecurringTemplates.filter(
      (tpl) => tpl.lastGeneratedMonthKey !== targetMonthKey
    );
    const listToGen =
      pendingTemplates.length > 0
        ? pendingTemplates
        : groupRecurringTemplates;

    if (listToGen.length === 0) return;

    for (const tpl of listToGen) {
      await handleGenerateRecurringExpense(tpl, targetMonthKey);
    }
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
        ? 'اعلان‌های این گروه برای شما فعال شد.'
        : 'اعلان‌های این گروه بی‌صدا شد.'
    );
  };

  // Real Multi-Sheet RTL Excel (.xlsx) Export
  const handleExportExcel = () => {
    if (!currentGroup) return;
    exportGroupToExcel(currentGroup, db.transactions, balances, settlements);
    showToast(
      `فایل اکسل گروه «${currentGroup.name}» با ۳ شیت فارسی دانلود شد.`
    );
  };

  // Save (Add or Edit) Group Category + Propagate Across All Views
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

  // Delete Unused Category (Enforcing Strict Deletion Guard)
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
        tx.type === 'expense'
          ? 'هزینه'
          : tx.type === 'transfer'
          ? 'تسویه/انتقال'
          : 'درآمد مشترک';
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
        tx.date,
        tx.createdAt,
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
    <div className="min-h-screen flex flex-col bg-stone-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-20 md:pb-10">
      {/* Top Navigation Bar — Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-4 sm:gap-8 px-4 sm:px-8 h-14 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-stone-200 dark:border-slate-800">
        {/* Zone 1: Single text element brand wordmark */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('transactions');
          }}
          className="text-lg sm:text-xl font-extrabold tracking-tight text-teal-700 dark:text-teal-400 whitespace-nowrap shrink-0"
        >
          هم‌حساب
        </a>

        {/* Zone 2: 5 concise single-line text navigation links — ONLY rendered when an active group is selected */}
        {currentGroup ? (
          <nav
            aria-label="تب‌های مدیریت گروه"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300"
          >
            {GROUP_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === tab.id
                    ? 'text-teal-700 dark:text-teal-400 font-bold underline underline-offset-8 decoration-2'
                    : 'hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </nav>
        ) : (
          <div className="hidden md:block text-xs text-slate-400 dark:text-slate-500">
            مدیریت دنگ سفر، دورهمی و هزینه‌های مشترک خانه
          </div>
        )}

        {/* Zone 3: 1 Primary Action Button */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            disabled={Boolean(currentGroup?.isArchived)}
            onClick={() => {
              if (!currentGroup) {
                setIsNewGroupModalOpen(true);
                return;
              }
              setEditingTx(null);
              setPrefillTransfer(null);
              setIsTxModalOpen(true);
            }}
            className="min-h-[40px] px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-40 rounded-xl transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>{currentGroup ? 'ثبت تراکنش' : 'ساخت گروه جدید'}</span>
          </button>
        </div>
      </header>

      {/* Workspace Context Toolbar (Below Header: Group Switcher, Active/Archived Filter, Invite Join, PWA Install, Profile, Notification Center, Theme) */}
      <div className="bg-white dark:bg-slate-900 border-b border-stone-200/80 dark:border-slate-800/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
          {/* Group Switcher + Active/Archived Filter + New Group + Join via Invite */}
          <div className="flex flex-wrap items-center gap-2">
            {allUserGroups.length > 0 && (
              <div className="flex items-center gap-1 p-1 bg-stone-100 dark:bg-slate-800 rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setGroupScopeTab('active');
                    if (activeUserGroups[0]) {
                      persistDb({
                        ...db,
                        selectedGroupId: activeUserGroups[0].id,
                      });
                    }
                  }}
                  className={`min-h-[32px] px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    groupScopeTab === 'active'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  فعال ({activeUserGroups.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGroupScopeTab('archived');
                    if (archivedUserGroups[0]) {
                      persistDb({
                        ...db,
                        selectedGroupId: archivedUserGroups[0].id,
                      });
                    }
                  }}
                  className={`min-h-[32px] px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    groupScopeTab === 'archived'
                      ? 'bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  آرشیوشده‌ها ({archivedUserGroups.length})
                </button>
              </div>
            )}

            {scopedGroups.length > 0 && currentGroup && (
              <div className="flex items-center gap-2">
                {currentGroup.type === 'trip' ? (
                  <Compass className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                ) : (
                  <Home className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                )}
                <select
                  value={currentGroup.id}
                  onChange={(e) => {
                    persistDb({ ...db, selectedGroupId: e.target.value });
                  }}
                  aria-label="انتخاب گروه"
                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-stone-100 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  {scopedGroups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.type === 'trip' ? 'سفر' : 'خانه'})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={() => setIsNewGroupModalOpen(true)}
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-stone-100 dark:bg-slate-800 hover:bg-stone-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>گروه جدید</span>
            </button>

            <button
              type="button"
              onClick={() => setIsJoinInviteModalOpen(true)}
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-stone-100 dark:bg-slate-800 hover:bg-stone-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <KeyRound className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
              <span>پیوستن با کد دعوت</span>
            </button>
          </div>

          {/* Right side: PWA Install, Clean User Identity Profile Button (NO #tag), Notification Bell & Theme */}
          <div className="flex flex-wrap items-center gap-2">
            <PWAInstallButton />

            {currentUser && (
              <button
                type="button"
                onClick={() => setIsProfileModalOpen(true)}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-stone-100 dark:bg-slate-800 hover:bg-stone-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 flex items-center gap-2 text-xs font-semibold transition-colors whitespace-nowrap"
                title="پروفایل من و کد بازیابی هویت"
              >
                <span
                  className="w-2.5 h-2.5 rounded-xs shrink-0"
                  style={{ backgroundColor: currentUser.avatarColor }}
                />
                <span>{currentUser.displayName}</span>
                <User className="w-3.5 h-3.5 text-slate-400" />
              </button>
            )}

            {/* Notification Bell with Unread Count */}
            <button
              type="button"
              onClick={() => setIsNotifPopoverOpen(true)}
              className="relative min-h-[40px] min-w-[40px] px-2.5 rounded-xl bg-stone-100 dark:bg-slate-800 hover:bg-stone-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1 text-xs font-semibold transition-colors"
              title="مرکز اعلان‌های رویداد"
            >
              <Bell className="w-4 h-4" />
              {unreadNotificationCount > 0 && (
                <span className="min-w-[18px] h-[18px] px-1 rounded-md bg-rose-600 text-white text-[10px] font-extrabold flex items-center justify-center tabular-nums">
                  {unreadNotificationCount}
                </span>
              )}
            </button>

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={() => setIsDark((prev) => !prev)}
              className="min-h-[40px] min-w-[40px] px-2.5 rounded-xl bg-stone-100 dark:bg-slate-800 hover:bg-stone-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors"
              title="تغییر حالت روز و شب"
            >
              {isDark ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-slate-600" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Toast Notification */}
      {toastInfo && (
        <div
          className={`fixed bottom-20 md:bottom-6 left-4 right-4 sm:left-8 sm:right-auto z-50 max-w-md px-4 py-3 rounded-xl shadow-lg text-xs font-semibold flex items-center justify-between ${
            toastInfo.isError
              ? 'bg-rose-600 text-white'
              : 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
          }`}
        >
          <span>{toastInfo.text}</span>
        </div>
      )}

      {/* Main Content Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-8 py-6 space-y-6">
        {!currentGroup ? (
          /* Clean Production Welcome Empty State / Groups Dashboard */
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 p-8 sm:p-12 text-center max-w-2xl mx-auto space-y-5 my-6">
            <Users className="w-12 h-12 text-teal-600 dark:text-teal-400 mx-auto" />
            <div className="space-y-2">
              <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-slate-100">
                {groupScopeTab === 'archived'
                  ? 'هیچ گروه آرشیوشده‌ای وجود ندارد'
                  : currentUser
                  ? `خوش آمدید، ${currentUser.displayName}`
                  : 'به هم‌حساب خوش آمدید'}
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed max-w-lg mx-auto">
                {groupScopeTab === 'archived'
                  ? 'گروه‌هایی که پس از تسویه نهایی آرشیو می‌کنید در این بخش به صورت فقط‌خواندنی نگهداری می‌شوند.'
                  : 'برای شروع مدیریت دنگ سفر، دورهمی یا هزینه‌های مشترک خانه و زوج‌ها، یک گروه جدید بسازید یا با کد دعوتی که از دوستانتان دریافت کرده‌اید وارد گروه آن‌ها شوید.'}
              </p>
            </div>

            {groupScopeTab === 'archived' ? (
              <button
                type="button"
                onClick={() => setGroupScopeTab('active')}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2"
              >
                <span>بازگشت به گروه‌های فعال</span>
              </button>
            ) : (
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsNewGroupModalOpen(true)}
                  className="min-h-[44px] px-6 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-semibold flex items-center gap-2 shadow-xs"
                >
                  <Plus className="w-4 h-4" />
                  <span>ساخت گروه جدید (سفر یا خانه)</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsJoinInviteModalOpen(true)}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-stone-100 dark:bg-slate-800 hover:bg-stone-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs sm:text-sm font-semibold flex items-center gap-2"
                >
                  <KeyRound className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                  <span>پیوستن به گروه با کد دعوت</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Read-Only Archived Banner */}
            {currentGroup.isArchived && (
              <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-xs sm:text-sm text-amber-900 dark:text-amber-300 font-semibold">
                  <Archive className="w-5 h-5 shrink-0" />
                  <span>
                    این گروه در وضعیت «آرشیوشده (فقط‌خواندنی)» قرار دارد. تمامی ترازها و تاریخچه حفظ شده‌اند اما امکان ثبت یا ویرایش تراکنش تا زمان خروج از آرشیو غیرفعال است.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggleArchiveGroup(currentGroup)}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0"
                >
                  <ArchiveRestore className="w-4 h-4" />
                  <span>خروج از آرشیو و فعال‌سازی مجدد</span>
                </button>
              </div>
            )}

            {/* Group Header Info, Responsive In-Workspace Tab Switcher & KPI Summary Row */}
            <section className="space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-slate-100">
                    {currentGroup.name}
                  </h1>
                  {currentGroup.description && (
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                      {currentGroup.description}
                    </p>
                  )}
                </div>

                {/* Clean unboxed group metadata */}
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>
                    هویت من در گروه:{' '}
                    <strong className="text-teal-700 dark:text-teal-400">
                      {formatMemberDisplayName(
                        activeMember,
                        currentGroup.members
                      )}
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    کد دعوت:{' '}
                    <strong className="font-mono" dir="ltr">
                      {currentGroup.inviteCode}
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    تاریخ ایجاد گروه:{' '}
                    <strong>{formatPersianDate(currentGroup.createdAt)}</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>ارز پایه: {currentGroup.baseCurrency}</span>
                </div>
              </div>

              {/* Visible Group Section Tabs Bar (bound directly to activeTab & currentGroup) */}
              <div
                role="tablist"
                aria-label="بخش‌های گروه"
                className="flex items-center gap-1.5 p-1.5 bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 overflow-x-auto"
              >
                {GROUP_TABS.map((tab) => {
                  const Icon = tab.icon;
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      role="tab"
                      aria-selected={isActive}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isActive
                          ? 'bg-teal-600 text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* 4-Column Financial Summary Strip (Shown on Transactions tab for immediate visual feedback on tab switches) */}
              {activeTab === 'transactions' && (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                  <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-stone-200 dark:border-slate-800">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      مجموع کل هزینه‌های گروه
                    </div>
                    <div className="text-base sm:text-xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
                      {formatCurrency(
                        totalGroupExpenseBase,
                        currentGroup.baseCurrency
                      )}
                    </div>
                  </div>

                  <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-stone-200 dark:border-slate-800">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      سهم کل من (
                      {formatMemberDisplayName(
                        activeMember,
                        currentGroup.members
                      )}
                      )
                    </div>
                    <div className="text-base sm:text-xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
                      {formatCurrency(
                        myTotalShareBase,
                        currentGroup.baseCurrency
                      )}
                    </div>
                  </div>

                  <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-stone-200 dark:border-slate-800">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      تراز من در این گروه
                    </div>
                    <div
                      className={`text-base sm:text-xl font-extrabold tabular-nums mt-1 ${
                        myNetBalance > 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : myNetBalance < 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {myNetBalance > 0
                        ? `+${formatCurrency(
                            myNetBalance,
                            currentGroup.baseCurrency
                          )} (طلبکار)`
                        : myNetBalance < 0
                        ? `-${formatCurrency(
                            Math.abs(myNetBalance),
                            currentGroup.baseCurrency
                          )} (بدهکار)`
                        : '۰ (بی‌حساب)'}
                    </div>
                  </div>

                  <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-stone-200 dark:border-slate-800 flex flex-col justify-between">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      ساده‌سازی بدهی‌های گروه
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-1">
                      <span className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                        {settlements.length === 0
                          ? 'تسویه کامل'
                          : `${settlements.length} انتقال تا تسویه`}
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveTab('balances')}
                        className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap"
                      >
                        مشاهده و تسویه ←
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* Active Tab Viewport */}
            {activeTab === 'transactions' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Main Transactions Feed (8 cols on desktop) */}
                <div className="lg:col-span-8 bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 p-4 sm:p-6 space-y-4">
                  {/* Filter & Search Bar */}
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pb-3 border-b border-stone-100 dark:border-slate-800">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="جستجو در عنوان یا یادداشت تراکنش‌ها..."
                        className="w-full min-h-[42px] pr-10 pl-3 py-2 rounded-xl bg-stone-50 dark:bg-slate-800/70 border border-stone-200 dark:border-slate-700 text-xs sm:text-sm"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-1 p-1 bg-stone-100 dark:bg-slate-800 rounded-xl">
                        {(
                          [
                            { id: 'all', label: 'همه' },
                            { id: 'expense', label: 'هزینه‌ها' },
                            { id: 'transfer', label: 'تسویه‌ها' },
                            { id: 'income', label: 'درآمد' },
                          ] as {
                            id: 'all' | TransactionType;
                            label: string;
                          }[]
                        ).map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => setTypeFilter(t.id)}
                            className={`min-h-[34px] px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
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
                        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-xs font-medium"
                      >
                        <option value="all">همه دسته‌بندی‌ها</option>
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
                    <div className="py-12 text-center space-y-3">
                      <div className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                        هنوز تراکنشی در این گروه ثبت نشده است
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        اولین هزینه، تسویه حساب یا درآمد مشترک گروه را ثبت کنید.
                      </p>
                      {!currentGroup.isArchived && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTx(null);
                            setPrefillTransfer(null);
                            setIsTxModalOpen(true);
                          }}
                          className="min-h-[42px] px-4 py-2 rounded-xl bg-teal-600 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <Plus className="w-4 h-4" />
                          <span>ثبت اولین تراکنش</span>
                        </button>
                      )}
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
                        const myPaid = tx.payers.find(
                          (p) => p.memberId === currentGroup.activeMemberId
                        );
                        const canModify = canMemberModifyTransaction(
                          currentGroup,
                          tx
                        );

                        const splitMethodLabel =
                          tx.splitMethod === 'equal'
                            ? 'تقسیم مساوی'
                            : tx.splitMethod === 'percentage'
                            ? 'تقسیم درصدی'
                            : tx.splitMethod === 'shares'
                            ? 'تقسیم سهمی'
                            : 'مبلغ دقیق';

                        const transferTargetMember = currentGroup.members.find(
                          (m) => m.id === tx.splits[0]?.memberId
                        );

                        return (
                          <div
                            key={tx.id}
                            className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-stone-50/60 dark:hover:bg-slate-800/30 px-2 rounded-xl transition-colors"
                          >
                            <div className="flex items-start gap-3">
                              <div
                                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                                  tx.type === 'expense'
                                    ? 'bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400'
                                    : tx.type === 'transfer'
                                    ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400'
                                    : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400'
                                }`}
                              >
                                {tx.type === 'expense' ? (
                                  <Receipt className="w-5 h-5" />
                                ) : tx.type === 'transfer' ? (
                                  <ArrowLeftRight className="w-5 h-5" />
                                ) : (
                                  <TrendingUp className="w-5 h-5" />
                                )}
                              </div>

                              <div className="space-y-1">
                                <div className="font-bold text-sm sm:text-base text-slate-900 dark:text-slate-100">
                                  {tx.title}
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                                  {tx.type === 'transfer' ? (
                                    <span>
                                      انتقال وجه از{' '}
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
                                        <span>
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
                                        <span aria-hidden="true">·</span>
                                        <span>
                                          {tx.type === 'income'
                                            ? `دریافت توسط ${payerNames}`
                                            : `پرداخت توسط ${payerNames}`}
                                        </span>
                                        <span aria-hidden="true">·</span>
                                        <span>{splitMethodLabel}</span>
                                      </>
                                    )}
                                    <span aria-hidden="true">·</span>
                                    <span className="tabular-nums font-medium text-slate-600 dark:text-slate-300">
                                      تاریخ تراکنش: {formatPersianDate(tx.date)}
                                    </span>
                                    {tx.createdAt && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="tabular-nums text-[11px] text-slate-400">
                                          ثبت: {formatPersianDateTime(tx.createdAt)}
                                        </span>
                                      </>
                                    )}
                                  </div>

                                  {tx.note && (
                                    <p className="text-xs text-slate-500 dark:text-slate-400">
                                      یادداشت: {tx.note}
                                    </p>
                                  )}
                                </div>
                            </div>

                            <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0 border-t sm:border-t-0 border-stone-100 dark:border-slate-800 pt-2 sm:pt-0">
                              <div className="text-right sm:text-left">
                                <div className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                                  {formatCurrency(tx.amount, tx.currency)}
                                </div>

                                {tx.currency !== currentGroup.baseCurrency && (
                                  <div className="text-[11px] text-amber-700 dark:text-amber-400 tabular-nums">
                                    معادل:{' '}
                                    {formatCurrency(
                                      tx.baseAmount,
                                      currentGroup.baseCurrency
                                    )}{' '}
                                    (نرخ:{' '}
                                    {tx.exchangeRate.toLocaleString('en-US')})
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
                                    {myPaid &&
                                      ` · پرداخت من: ${formatCurrency(
                                        myPaid.amount,
                                        tx.currency
                                      )}`}
                                  </div>
                                )}
                              </div>

                              <div className="flex items-center gap-1">
                                {canModify ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingTx(tx);
                                        setPrefillTransfer(null);
                                        setIsTxModalOpen(true);
                                      }}
                                      className="min-h-[36px] min-w-[36px] px-2 rounded-lg text-slate-500 hover:text-teal-700 dark:hover:text-teal-400 hover:bg-stone-100 dark:hover:bg-slate-800 flex items-center justify-center gap-1 text-xs"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                      <span>ویرایش</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleSoftDeleteTransaction(tx)
                                      }
                                      className="min-h-[36px] min-w-[36px] px-2 rounded-lg text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center justify-center gap-1 text-xs"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                      <span>حذف</span>
                                    </button>
                                  </>
                                ) : (
                                  <span className="text-[11px] text-slate-400 flex items-center gap-1 px-2 py-1">
                                    <Lock className="w-3 h-3" />
                                    <span>
                                      {currentGroup.isArchived
                                        ? 'آرشیوشده'
                                        : 'فقط ثبت‌کننده/مدیر'}
                                    </span>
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

                {/* Desktop Side Column: Quick Balances, Member Connection Status & Suggested Settlements (4 cols) */}
                <div className="lg:col-span-4 space-y-5">
                  <div className="bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        تراز و وضعیت اتصال اعضا
                      </h3>
                      <button
                        type="button"
                        onClick={() => setActiveTab('balances')}
                        className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline"
                      >
                        جزئیات تسویه
                      </button>
                    </div>

                    <div className="space-y-2.5">
                      {balances.map((b) => {
                        const memberObj = currentGroup.members.find(
                          (m) => m.id === b.memberId
                        );
                        const isClaimed = Boolean(memberObj?.linkedUserId);

                        return (
                          <div
                            key={b.memberId}
                            className="flex items-center justify-between text-xs sm:text-sm py-2 border-b border-stone-100 dark:border-slate-800/70 last:border-0"
                          >
                            <div>
                              <div className="font-medium text-slate-800 dark:text-slate-200">
                                {b.memberName}{' '}
                                {b.memberId === currentGroup.activeMemberId &&
                                  '(من)'}
                              </div>
                              <div className="text-[10px] text-slate-400 mt-0.5">
                                {isClaimed
                                  ? '🟢 متصل'
                                  : '⚪ آفلاین (در انتظار اتصال)'}
                              </div>
                            </div>

                            <span
                              className={`font-bold tabular-nums ${
                                b.netBalanceBase > 0
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : b.netBalanceBase < 0
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-slate-400'
                              }`}
                            >
                              {b.netBalanceBase > 0
                                ? `+${formatCurrency(
                                    b.netBalanceBase,
                                    currentGroup.baseCurrency
                                  )}`
                                : b.netBalanceBase < 0
                                ? `-${formatCurrency(
                                    Math.abs(b.netBalanceBase),
                                    currentGroup.baseCurrency
                                  )}`
                                : '۰'}
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    {settlements.length > 0 && !currentGroup.isArchived && (
                      <div className="pt-3 border-t border-stone-200 dark:border-slate-800 space-y-2.5">
                        <div className="text-xs font-bold text-slate-700 dark:text-slate-300">
                          پیشنهاد سریع تسویه حساب:
                        </div>
                        {settlements.map((s, idx) => (
                          <div
                            key={idx}
                            className="p-3 rounded-xl bg-stone-50 dark:bg-slate-800/60 flex items-center justify-between gap-2 text-xs"
                          >
                            <div>
                              <div className="font-semibold text-slate-800 dark:text-slate-200">
                                {s.fromMemberName} ← {s.toMemberName}
                              </div>
                              <div className="font-bold text-teal-700 dark:text-teal-400 tabular-nums mt-0.5">
                                {formatCurrency(
                                  s.amountBase,
                                  currentGroup.baseCurrency
                                )}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleMarkSettlementPaid(s)}
                              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold whitespace-nowrap"
                            >
                              ثبت تسویه
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'balances' && (
              <BalancesView
                group={currentGroup}
                balances={balances}
                settlements={settlements}
                totalGroupExpenseBase={totalGroupExpenseBase}
                onMarkSettlementPaid={handleMarkSettlementPaid}
              />
            )}

            {activeTab === 'analytics' && (
              <AnalyticsAndRecurringView
                group={currentGroup}
                transactions={db.transactions}
                recurringTemplates={groupRecurringTemplates}
                totalGroupExpenseBase={totalGroupExpenseBase}
                myTotalShareBase={myTotalShareBase}
                persianMonthFilter={persianMonthFilter}
                onChangeMonthFilter={setPersianMonthFilter}
                onExportExcel={handleExportExcel}
                onAddRecurringTemplate={async (tpl) => {
                  if (currentGroup.isArchived) return;
                  const newRec: RecurringExpenseTemplate = {
                    ...tpl,
                    id: `rec-${Date.now()}`,
                    groupId: currentGroup.id,
                  };
                  await persistDb({
                    ...db,
                    recurringTemplates: [...db.recurringTemplates, newRec],
                  });
                  await storageService.createExpenseInCloud(currentGroup.id, {
                    recurringTemplate: newRec,
                  });
                  showToast(`الگوی تکراری «${newRec.title}» ذخیره شد.`);
                }}
                onDeleteRecurringTemplate={async (id) => {
                  if (currentGroup.isArchived) return;
                  await persistDb({
                    ...db,
                    recurringTemplates: db.recurringTemplates.filter(
                      (r) => r.id !== id
                    ),
                  });
                  await storageService.deleteExpenseOrRecurringInCloud(
                    currentGroup.id,
                    { recurringId: id }
                  );
                  showToast('الگوی هزینه تکراری حذف شد.');
                }}
                onGenerateRecurringExpense={handleGenerateRecurringExpense}
                onGenerateAllRecurringForMonth={
                  handleGenerateAllRecurringForMonth
                }
              />
            )}

            {activeTab === 'history' && (
              <HistoryAndTrashView
                group={currentGroup}
                activityLogs={groupActivityLogs}
                deletedTransactions={deletedTransactions}
                onRestoreTransaction={handleRestoreTransaction}
                onPermanentDeleteTransaction={handlePermanentDeleteTransaction}
              />
            )}

            {activeTab === 'settings' && currentUser && (
              <MembersAndSettingsView
                group={currentGroup}
                currentUser={currentUser}
                transactions={db.transactions}
                recurringTemplates={groupRecurringTemplates}
                onUpdateGroup={async (updatedGroup, logDesc) => {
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
                  });
                  await storageService.updateGroupInCloud(
                    updatedGroup,
                    logObj
                  );
                }}
                onSaveCategory={handleSaveCategory}
                onDeleteCategory={handleDeleteCategory}
                onToggleArchiveGroup={handleToggleArchiveGroup}
                onLeaveGroup={handleLeaveGroup}
                onPermanentDeleteGroup={handlePermanentDeleteGroup}
                onToggleMuteGroup={handleToggleMuteGroup}
                onToggleBrowserNotifications={async () => {
                  const updatedUser: UserProfile = {
                    ...currentUser,
                    browserNotificationsEnabled:
                      !currentUser.browserNotificationsEnabled,
                  };
                  await persistDb({
                    ...db,
                    users: db.users.map((u) =>
                      u.userId === currentUser.userId ? updatedUser : u
                    ),
                  });
                  await storageService.syncUserProfile(updatedUser);
                  showToast(
                    updatedUser.browserNotificationsEnabled
                      ? 'اعلان‌های مرورگر برای حساب شما فعال شد.'
                      : 'اعلان‌های مرورگر غیرفعال شد.'
                  );
                }}
                onOpenJoinInviteModal={() => setIsJoinInviteModalOpen(true)}
                onExportExcel={handleExportExcel}
                onExportCsv={handleExportCsv}
                onExportJson={() =>
                  storageService.exportGroupJson(currentGroup.id)
                }
                onImportJson={async (jsonStr) => {
                  const res = await storageService.importGroupJson(jsonStr);
                  setDb(res.db);
                }}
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

      {/* Mobile Fixed Bottom Navigation Bar — ONLY rendered when an active group is selected */}
      {currentGroup && (
        <nav
          aria-label="منوی پایین موبایل"
          className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-stone-200 dark:border-slate-800 grid grid-cols-5 items-center"
        >
          {GROUP_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[44px] flex flex-col items-center justify-center ${
                  isActive
                    ? 'text-teal-700 dark:text-teal-400 font-bold'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] mt-0.5 whitespace-nowrap">
                  {tab.shortLabel}
                </span>
              </button>
            );
          })}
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
            onCreateGroup={handleCreateNewGroup}
          />

          <JoinGroupByInviteModal
            isOpen={isJoinInviteModalOpen}
            initialInviteCode={urlInviteCode}
            onClose={() => {
              setIsJoinInviteModalOpen(false);
              setUrlInviteCode('');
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
              const targetGrp = db.groups.find((g) => g.id === notif.groupId);
              if (targetGrp) {
                setGroupScopeTab(targetGrp.isArchived ? 'archived' : 'active');
              }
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

      {/* Frictionless Onboarding or Profile Settings Modal */}
      <ProfileAndOnboardingModal
        isOpen={needsInitialOnboarding || isProfileModalOpen}
        isInitialOnboarding={needsInitialOnboarding}
        currentUser={currentUser}
        onClose={() => setIsProfileModalOpen(false)}
        onSaveProfile={handleSaveUserProfile}
      />
    </div>
  );
}
