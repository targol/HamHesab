import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Bell,
  Check,
  Copy,
  Download,
  Edit3,
  History,
  KeyRound,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  RotateCcw,
  Scale,
  Share2,
  ShieldCheck,
  Tags,
  Trash2,
  Unlock,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  ActivityLogItem,
  CurrencyCode,
  CustomCategory,
  Group,
  KnownContact,
  Member,
  PermissionMode,
  RecurringExpenseTemplate,
  Transaction,
  UserProfile,
} from '../types';
import {
  CATEGORY_COLOR_OPTIONS,
  formatActorNameInGroup,
  formatCurrency,
  formatMemberDisplayName,
  formatPersianDateTime,
  generateInviteCode,
  getCategoryMeta,
  getGroupCategories,
  normalizeNumericInput,
  parseFlexibleNumber,
  stripDiscriminatorTag,
  toPersianDigits,
} from '../utils/formatters';
import {
  canMemberModifyTransaction,
  distributeHighPrecisionPercentages,
  doesMemberHaveTransactions,
  isCategoryUsedInGroup,
  rebalanceMemberPercentages,
} from '../utils/financeEngine';
import { CurrencySelect } from './CurrencySelect';
import { UserAvatar } from './UserAvatar';

interface MembersAndSettingsViewProps {
  group: Group;
  currentUser: UserProfile;
  knownContacts: KnownContact[];
  transactions: Transaction[];
  recurringTemplates: RecurringExpenseTemplate[];
  activityLogs: ActivityLogItem[];
  deletedTransactions: Transaction[];
  onRestoreTransaction: (txId: string) => void;
  onPermanentDeleteTransaction: (txId: string) => void;
  onUpdateGroup: (updated: Group, logDesc?: string) => void;
  onSaveCategory: (
    category: CustomCategory,
    isEdit: boolean,
    previousNameFa?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onDeleteCategory: (
    categoryId: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onToggleArchiveGroup: (group: Group) => void;
  onLeaveGroup: (group: Group) => void;
  onPermanentDeleteGroup: (group: Group) => void;
  onToggleMuteGroup: (groupId: string) => void;
  onExportCsv: () => void;
  onCopySettlementSummary: () => Promise<void>;
}

export const MembersAndSettingsView: React.FC<MembersAndSettingsViewProps> = ({
  group,
  currentUser,
  knownContacts,
  transactions,
  recurringTemplates,
  activityLogs,
  deletedTransactions,
  onRestoreTransaction,
  onPermanentDeleteTransaction,
  onUpdateGroup,
  onSaveCategory,
  onDeleteCategory,
  onToggleArchiveGroup,
  onLeaveGroup,
  onPermanentDeleteGroup,
  onToggleMuteGroup,
  onExportCsv,
  onCopySettlementSummary,
}) => {
  const [showManualMemberForm, setShowManualMemberForm] = useState(false);
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberShares, setNewMemberShares] = useState('1');
  const [shareDrafts, setShareDrafts] = useState<Record<string, string>>({});
  const [percentageDrafts, setPercentageDrafts] = useState<
    Record<string, string>
  >({});
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [copiedSummary, setCopiedSummary] = useState(false);
  const [copiedCodeOnly, setCopiedCodeOnly] = useState(false);
  const [copiedInviteUrl, setCopiedInviteUrl] = useState(false);
  const [showRegenerateCodeConfirm, setShowRegenerateCodeConfirm] =
    useState(false);

  // Settings section tabs for clean, non-overlapping mobile UX
  const [activeSettingsSection, setActiveSettingsSection] = useState<
    'members' | 'categories' | 'backup' | 'group'
  >('members');

  // Activity Log & Trash sub-tab
  const [historySubTab, setHistorySubTab] = useState<'history' | 'trash'>(
    'history'
  );

  // Category Manager state ("مدیریت دسته‌بندی‌ها") — single-step name input
  const groupCategories = useMemo(() => getGroupCategories(group), [group]);
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(
    null
  );
  const [catNameFa, setCatNameFa] = useState('');
  const [categoryError, setCategoryError] = useState<string | null>(null);

  // Previously known contacts (both linked and manual) not yet present in this group
  const availableKnownContacts = useMemo(() => {
    const normalizeName = (raw: string) =>
      stripDiscriminatorTag(raw || '')
        .trim()
        .replace(/\s+/g, ' ')
        .toLowerCase();

    const existingLinkedIds = new Set(
      group.members.map((m) => m.linkedUserId).filter(Boolean) as string[]
    );
    const existingNames = new Set(
      group.members.map((m) => normalizeName(m.name)).filter(Boolean)
    );

    return knownContacts.filter((c) => {
      if (c.userId && c.userId === currentUser.userId) return false;
      if (c.userId && existingLinkedIds.has(c.userId)) return false;
      if (existingNames.has(normalizeName(c.name))) return false;
      return true;
    });
  }, [knownContacts, group.members, currentUser.userId]);

  // Permanent Delete Group Confirmation Modal State
  const [showDeleteConfirmModal, setShowDeleteConfirmModal] = useState(false);
  const [confirmGroupNameInput, setConfirmGroupNameInput] = useState('');
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);

  const isGroupCreator =
    group.creatorUserId === currentUser.userId ||
    group.members.find((m) => m.linkedUserId === currentUser.userId)?.isAdmin;

  const showNotice = (type: 'success' | 'error', text: string) => {
    setStatusMessage({ type, text });
    setTimeout(() => setStatusMessage(null), 5000);
  };

  // Short, clean shareable invite URL using the date-based unique invite code
  const fullInviteUrl = `${window.location.origin}/?invite=${group.inviteCode}`;

  const handleCopyCodeOnly = async () => {
    try {
      await navigator.clipboard.writeText(group.inviteCode);
      setCopiedCodeOnly(true);
      setTimeout(() => setCopiedCodeOnly(false), 2500);
    } catch {
      // ignore
    }
  };

  const handleCopyInviteLink = async () => {
    try {
      await navigator.clipboard.writeText(fullInviteUrl);
      setCopiedInviteUrl(true);
      setTimeout(() => setCopiedInviteUrl(false), 2500);
    } catch {
      // ignore
    }
  };

  const handleNativeShareInvite = async () => {
    const shareText = `دعوت به گروه «${group.name}» در اپلیکیشن هم‌حساب\nکد دعوت: ${group.inviteCode}`;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: `گروه «${group.name}» در هم‌حساب`,
          text: shareText,
          url: fullInviteUrl,
        });
        return;
      } catch {
        // User cancelled or share failed; fall back to clipboard copy
      }
    }
    try {
      await navigator.clipboard.writeText(`${shareText}\nلینک: ${fullInviteUrl}`);
      setCopiedInviteUrl(true);
      setTimeout(() => setCopiedInviteUrl(false), 2500);
      showNotice('success', 'متن و لینک دعوت در کلیپ‌بورد کپی شد.');
    } catch {
      // ignore
    }
  };

  const handleConfirmRegenerateInviteCode = () => {
    if (group.isArchived) return;
    const nextCode = generateInviteCode();
    onUpdateGroup(
      { ...group, inviteCode: nextCode },
      `کد دعوت قبلی گروه را باطل کرد و کد جدید «${nextCode}» ساخت.`
    );
    setShowRegenerateCodeConfirm(false);
    showNotice(
      'success',
      `کد دعوت قبلی باطل شد. کد دعوت جدید گروه: ${nextCode}`
    );
  };

  // Category CRUD Handlers (one-step: category name only)
  const handleStartEditCategory = (cat: CustomCategory) => {
    setCategoryError(null);
    setEditingCategoryId(cat.id);
    setCatNameFa(cat.nameFa);
  };

  const handleCancelEditCategory = () => {
    setCategoryError(null);
    setEditingCategoryId(null);
    setCatNameFa('');
  };

  const handleSubmitCategoryForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setCategoryError(null);
    const trimmed = catNameFa.trim();
    if (!trimmed) {
      setCategoryError('لطفاً نام دسته‌بندی را وارد کنید.');
      return;
    }

    const isDuplicateName = groupCategories.some(
      (c) => c.nameFa === trimmed && c.id !== editingCategoryId
    );
    if (isDuplicateName) {
      setCategoryError('دسته‌بندی دیگری با همین نام در گروه وجود دارد.');
      return;
    }

    if (editingCategoryId) {
      const existing = groupCategories.find((c) => c.id === editingCategoryId);
      const updatedCat: CustomCategory = {
        id: editingCategoryId,
        groupId: group.id,
        nameFa: trimmed,
        colorHex: existing?.colorHex || CATEGORY_COLOR_OPTIONS[0].hex,
        iconName: existing?.iconName || '🏷️',
        isDefault: existing?.isDefault,
        createdAt: existing?.createdAt || new Date().toISOString(),
      };
      const res = await onSaveCategory(updatedCat, true, existing?.nameFa);
      if (!res.ok && res.error) {
        setCategoryError(res.error);
        return;
      }
      handleCancelEditCategory();
      showNotice(
        'success',
        `دسته‌بندی «${trimmed}» ویرایش شد و در تمام تراکنش‌ها و گزارش‌ها اعمال گردید.`
      );
    } else {
      const autoColor =
        CATEGORY_COLOR_OPTIONS[
          groupCategories.length % CATEGORY_COLOR_OPTIONS.length
        ]?.hex || '#0d9488';
      const newCat: CustomCategory = {
        id: `cat-${Date.now()}`,
        groupId: group.id,
        nameFa: trimmed,
        colorHex: autoColor,
        iconName: '🏷️',
        isDefault: false,
        createdAt: new Date().toISOString(),
      };
      const res = await onSaveCategory(newCat, false);
      if (!res.ok && res.error) {
        setCategoryError(res.error);
        return;
      }
      handleCancelEditCategory();
      showNotice('success', `دسته‌بندی جدید «${trimmed}» به گروه اضافه شد.`);
    }
  };

  const handleDeleteCategoryClick = async (cat: CustomCategory) => {
    setCategoryError(null);
    const usage = isCategoryUsedInGroup(
      cat.id,
      group,
      transactions,
      recurringTemplates
    );
    if (usage.isUsed) {
      const msg =
        'این دسته‌بندی دارای تراکنش ثبت‌شده است و قابل حذف نیست؛ می‌توانید آن را ویرایش کنید';
      setCategoryError(msg);
      showNotice('error', msg);
      return;
    }

    const res = await onDeleteCategory(cat.id);
    if (!res.ok) {
      const msg =
        res.error ||
        'این دسته‌بندی دارای تراکنش ثبت‌شده است و قابل حذف نیست؛ می‌توانید آن را ویرایش کنید';
      setCategoryError(msg);
      showNotice('error', msg);
      return;
    }

    if (editingCategoryId === cat.id) {
      handleCancelEditCategory();
    }
    showNotice('success', `دسته‌بندی «${cat.nameFa}» حذف شد.`);
  };

  const handleAddKnownContactMember = (contact: KnownContact) => {
    if (group.isArchived) return;
    if (
      contact.userId &&
      group.members.some((m) => m.linkedUserId === contact.userId)
    ) {
      return;
    }

    const nowIso = new Date().toISOString();
    const newMember: Member = {
      id: `m-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: contact.name,
      linkedUserId: contact.isLinked ? contact.userId : undefined,
      linkedUserTag: contact.isLinked ? contact.tag : undefined,
      avatarColor: contact.avatarColor,
      isAdmin: false,
      defaultPercentage: 0,
      defaultShares: 1,
      joinedAt: nowIso,
    };

    const nextMembers = rebalanceMemberPercentages([...group.members, newMember], {
      newlyAddedIds: [newMember.id],
    });
    setPercentageDrafts({});

    onUpdateGroup(
      { ...group, members: nextMembers },
      `«${contact.name}» را به گروه اضافه کرد.`
    );
    showNotice('success', `«${contact.name}» اضافه شد.`);
  };

  const handleAddManualMember = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemberName.trim() || group.isArchived) return;

    const parsedShares = Math.max(0.1, parseFlexibleNumber(newMemberShares) || 1);
    const newMember: Member = {
      id: `m-${Date.now()}`,
      name: newMemberName.trim(),
      linkedUserId: undefined,
      linkedUserTag: undefined,
      isAdmin: false,
      defaultPercentage: 0,
      defaultShares: parsedShares,
    };

    const nextMembers = rebalanceMemberPercentages([...group.members, newMember], {
      newlyAddedIds: [newMember.id],
    });
    setPercentageDrafts({});

    onUpdateGroup(
      { ...group, members: nextMembers },
      `عضو «${newMember.name}» را به گروه اضافه کرد.`
    );
    setNewMemberName('');
    setNewMemberShares('1');
    setShowManualMemberForm(false);
    showNotice('success', `«${newMember.name}» اضافه شد.`);
  };

  const handleRemoveOrArchiveMember = (member: Member) => {
    if (group.isArchived) return;
    const activeCount = group.members.filter((m) => !m.isArchived).length;
    if (!member.isArchived && activeCount <= 1) {
      showNotice('error', 'گروه باید حداقل یک عضو فعال داشته باشد.');
      return;
    }

    const hasTx = doesMemberHaveTransactions(
      member.id,
      group.id,
      transactions
    );
    if (hasTx) {
      const toggledArchive = !member.isArchived;
      const updatedList = group.members.map((m) =>
        m.id === member.id ? { ...m, isArchived: toggledArchive } : m
      );
      const nextMembers = toggledArchive
        ? rebalanceMemberPercentages(updatedList)
        : rebalanceMemberPercentages(updatedList, { newlyAddedIds: [member.id] });
      const nextActiveId =
        toggledArchive && group.activeMemberId === member.id
          ? nextMembers.find((m) => !m.isArchived)?.id || group.activeMemberId
          : group.activeMemberId;

      setPercentageDrafts({});
      onUpdateGroup(
        {
          ...group,
          members: nextMembers,
          activeMemberId: nextActiveId,
        },
        toggledArchive
          ? `عضو «${member.name}» را بایگانی کرد.`
          : `عضو «${member.name}» را فعال کرد.`
      );
      showNotice(
        'success',
        toggledArchive
          ? `«${member.name}» بایگانی شد و درصدها برای تراکنش‌های بعدی بازتنظیم گردید.`
          : `«${member.name}» فعال شد.`
      );
    } else {
      const nextMembers = rebalanceMemberPercentages(
        group.members.filter((m) => m.id !== member.id)
      );
      const nextActiveId =
        group.activeMemberId === member.id
          ? nextMembers[0]?.id || ''
          : group.activeMemberId;
      setPercentageDrafts({});
      onUpdateGroup(
        {
          ...group,
          members: nextMembers,
          activeMemberId: nextActiveId,
        },
        `عضو «${member.name}» را حذف کرد.`
      );
      showNotice('success', `«${member.name}» حذف شد و درصدها بازتنظیم گردید.`);
    }
  };

  const activeGroupMembers = useMemo(
    () => group.members.filter((m) => !m.isArchived),
    [group.members]
  );

  // Exclusive default split mode for members: either 'shares' OR 'percentage' (must sum to 100%)
  const memberSplitMode: 'shares' | 'percentage' =
    group.defaultSplitMethod === 'percentage' ? 'percentage' : 'shares';

  const totalActiveShares = useMemo(
    () =>
      activeGroupMembers.reduce(
        (sum, m) => sum + (m.defaultShares !== undefined && m.defaultShares > 0 ? m.defaultShares : 1),
        0
      ),
    [activeGroupMembers]
  );

  const savedActivePctSum = useMemo(
    () =>
      activeGroupMembers.reduce(
        (sum, m) => sum + (Number.isFinite(m.defaultPercentage) ? (m.defaultPercentage as number) : 0),
        0
      ),
    [activeGroupMembers]
  );

  const fallbackEqualPcts = useMemo(
    () => distributeHighPrecisionPercentages(Math.max(1, activeGroupMembers.length)),
    [activeGroupMembers.length]
  );

  const getSavedPercentageForMember = (member: Member, activeIdx: number): number => {
    if (Math.abs(savedActivePctSum - 100) <= 0.1 && member.defaultPercentage !== undefined) {
      return member.defaultPercentage;
    }
    return fallbackEqualPcts[activeIdx] ?? 0;
  };

  const livePercentageMap = useMemo(() => {
    const out: Record<string, number> = {};
    activeGroupMembers.forEach((m, idx) => {
      if (percentageDrafts[m.id] !== undefined) {
        const parsed = parseFloat(percentageDrafts[m.id]);
        out[m.id] = Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
      } else {
        out[m.id] = getSavedPercentageForMember(m, idx);
      }
    });
    return out;
  }, [activeGroupMembers, percentageDrafts, savedActivePctSum, fallbackEqualPcts]);

  const livePercentageSum = useMemo(
    () =>
      Number(
        activeGroupMembers
          .reduce((sum, m) => sum + (livePercentageMap[m.id] ?? 0), 0)
          .toFixed(6)
      ),
    [activeGroupMembers, livePercentageMap]
  );

  const isPercentageSumValid = Math.abs(livePercentageSum - 100) <= 0.01;
  const hasUnsavedPercentageDrafts = Object.keys(percentageDrafts).length > 0;

  const handleSwitchDefaultSplitMode = (mode: 'shares' | 'percentage') => {
    if (group.isArchived || mode === memberSplitMode) return;
    setShareDrafts({});
    setPercentageDrafts({});

    let nextMembers = group.members;
    if (mode === 'percentage' && Math.abs(savedActivePctSum - 100) > 0.05) {
      nextMembers = rebalanceMemberPercentages(group.members);
    }

    onUpdateGroup(
      {
        ...group,
        defaultSplitMethod: mode,
        members: nextMembers,
      },
      `روش تقسیم پیش‌فرض به «${
        mode === 'percentage' ? 'درصدی' : 'سهمی'
      }» تغییر یافت.`
    );
  };

  const handleDistributePercentagesEqually = () => {
    if (group.isArchived) return;
    const nextMembers = rebalanceMemberPercentages(group.members, {
      forceEqual: true,
    });
    setPercentageDrafts({});
    onUpdateGroup({
      ...group,
      defaultSplitMethod: 'percentage',
      members: nextMembers,
    });
    showNotice('success', 'درصد اعضا مساوی تقسیم شد.');
  };

  const handleSavePercentageDrafts = () => {
    if (group.isArchived || !isPercentageSumValid) return;
    const nextMembers = group.members.map((m) => {
      if (m.isArchived) return m;
      const val = Number((livePercentageMap[m.id] ?? 0).toFixed(6));
      return { ...m, defaultPercentage: val };
    });
    setPercentageDrafts({});
    onUpdateGroup({
      ...group,
      defaultSplitMethod: 'percentage',
      members: nextMembers,
    });
    showNotice('success', 'درصد پیش‌فرض اعضا (با مجموع ۱۰۰٪) ذخیره شد.');
  };

  const handleUpdateMemberDefaultShares = (
    memberId: string,
    rawVal: string
  ) => {
    if (group.isArchived) return;
    const cleaned = normalizeNumericInput(rawVal);
    setShareDrafts((prev) => ({ ...prev, [memberId]: cleaned }));
    const parsed = parseFloat(cleaned);
    if (Number.isNaN(parsed)) return;
    const safeShares = Math.max(0, Number(parsed.toFixed(2)));
    const nextMembers = group.members.map((m) =>
      m.id === memberId ? { ...m, defaultShares: safeShares } : m
    );
    onUpdateGroup({
      ...group,
      defaultSplitMethod: 'shares',
      members: nextMembers,
    });
  };

  const handleUpdateMemberDefaultPercentage = (
    memberId: string,
    rawVal: string
  ) => {
    if (group.isArchived) return;

    const cleaned = normalizeNumericInput(rawVal);
    const parsed = parseFloat(cleaned);
    const isTwoPersonGroup =
      activeGroupMembers.length === 2 &&
      activeGroupMembers.some((m) => m.id === memberId);
    const otherMember = isTwoPersonGroup
      ? activeGroupMembers.find((m) => m.id !== memberId)
      : undefined;

    if (isTwoPersonGroup && otherMember) {
      if (cleaned.trim() === '') {
        setPercentageDrafts((prev) => ({
          ...prev,
          [memberId]: '',
          [otherMember.id]: '100',
        }));
        const nextMembers = group.members.map((m) => {
          if (m.id === memberId) return { ...m, defaultPercentage: 0 };
          if (m.id === otherMember.id) return { ...m, defaultPercentage: 100 };
          return m;
        });
        onUpdateGroup({
          ...group,
          defaultSplitMethod: 'percentage',
          members: nextMembers,
        });
        return;
      }

      if (Number.isNaN(parsed)) {
        setPercentageDrafts((prev) => ({ ...prev, [memberId]: cleaned }));
        return;
      }

      const clampedPct = Math.max(0, Math.min(100, Number(parsed.toFixed(6))));
      const otherPct = Math.max(
        0,
        Math.min(100, Number((100 - clampedPct).toFixed(6)))
      );

      setPercentageDrafts((prev) => ({
        ...prev,
        [memberId]: cleaned,
        [otherMember.id]: String(otherPct),
      }));

      const nextMembers = group.members.map((m) => {
        if (m.id === memberId) return { ...m, defaultPercentage: clampedPct };
        if (m.id === otherMember.id) return { ...m, defaultPercentage: otherPct };
        return m;
      });
      onUpdateGroup({
        ...group,
        defaultSplitMethod: 'percentage',
        members: nextMembers,
      });
      return;
    }

    // 3+ members (or 1 member): keep draft until total equals 100%, auto-save when valid & complete
    const nextDrafts: Record<string, string> = {
      ...percentageDrafts,
      [memberId]: cleaned,
    };
    setPercentageDrafts(nextDrafts);

    if (cleaned.trim() === '' || cleaned.endsWith('.') || Number.isNaN(parsed)) {
      return;
    }

    const candidateMap: Record<string, number> = {};
    let candidateSum = 0;
    activeGroupMembers.forEach((m, idx) => {
      if (nextDrafts[m.id] !== undefined) {
        const v = parseFloat(nextDrafts[m.id]);
        const safeV = Number.isFinite(v) ? Math.max(0, Math.min(100, Number(v.toFixed(6)))) : 0;
        candidateMap[m.id] = safeV;
        candidateSum += safeV;
      } else {
        const v = getSavedPercentageForMember(m, idx);
        candidateMap[m.id] = v;
        candidateSum += v;
      }
    });

    if (Math.abs(candidateSum - 100) <= 0.01) {
      const nextMembers = group.members.map((m) => {
        if (m.isArchived) return m;
        return { ...m, defaultPercentage: candidateMap[m.id] ?? 0 };
      });
      onUpdateGroup({
        ...group,
        defaultSplitMethod: 'percentage',
        members: nextMembers,
      });
    }
  };

  const handleToggleAdmin = (memberId: string) => {
    if (group.isArchived) return;
    const nextMembers = group.members.map((m) =>
      m.id === memberId ? { ...m, isAdmin: !m.isAdmin } : m
    );
    onUpdateGroup({ ...group, members: nextMembers });
  };

  const handleChangePermissionMode = (mode: PermissionMode) => {
    if (group.isArchived) return;
    onUpdateGroup(
      { ...group, permissionMode: mode },
      `سطح دسترسی ویرایش گروه را به «${
        mode === 'open' ? 'آزاد برای همه اعضا' : 'محدود به ثبت‌کننده یا مدیر'
      }» تغییر داد.`
    );
    showNotice('success', 'تنظیمات دسترسی گروه بروزرسانی شد.');
  };

  const isGroupMuted = currentUser.mutedGroupIds?.includes(group.id);

  const settingsSections: {
    id: 'members' | 'categories' | 'backup' | 'group';
    label: string;
    icon: React.FC<{ className?: string }>;
  }[] = [
    { id: 'members', label: 'اعضا', icon: Users },
    { id: 'categories', label: 'دسته‌ها', icon: Tags },
    { id: 'backup', label: 'خروجی', icon: History },
    { id: 'group', label: 'گروه', icon: ShieldCheck },
  ];

  return (
    <div className="space-y-4 w-full min-w-0">
      {statusMessage && (
        <div
          className={`px-3.5 py-2.5 rounded-xl text-xs font-semibold border ${
            statusMessage.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
              : 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800'
          }`}
        >
          {statusMessage.text}
        </div>
      )}

      {/* Single-Row Icon-First Settings Switcher */}
      <div
        role="tablist"
        aria-label="بخش‌های تنظیمات گروه"
        className="grid grid-cols-4 gap-1 p-1 bg-stone-200/70 dark:bg-slate-800/80 rounded-2xl w-full min-w-0"
      >
        {settingsSections.map((sec) => {
          const Icon = sec.icon;
          const isActive = activeSettingsSection === sec.id;
          return (
            <button
              key={sec.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveSettingsSection(sec.id)}
              className={`min-h-[42px] px-1.5 py-2 rounded-xl text-[11px] sm:text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-1 transition-colors whitespace-nowrap min-w-0 cursor-pointer ${
                isActive
                  ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{sec.label}</span>
            </button>
          );
        })}
      </div>

      {/* ==================================================================
          TAB 1: MEMBERS & INVITE (اعضا و دعوت)
         ================================================================== */}
      {activeSettingsSection === 'members' && (
        <div className="space-y-4 min-w-0">
          {/* 1. Compact Invite Bar */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 p-4 space-y-3 min-w-0 overflow-hidden">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                <span>دعوت</span>
              </h2>

              {!showRegenerateCodeConfirm ? (
                <button
                  type="button"
                  disabled={Boolean(group.isArchived)}
                  onClick={() => setShowRegenerateCodeConfirm(true)}
                  className="w-9 h-9 rounded-xl bg-stone-100 dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-slate-600 dark:text-slate-300 hover:text-rose-600 disabled:opacity-40 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
                  aria-label="ساخت کد جدید"
                  title="ساخت کد جدید"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
              ) : (
                <div className="flex items-center gap-1.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-2.5 py-1 rounded-xl">
                  <span className="text-[11px] font-semibold text-rose-800 dark:text-rose-300">
                    کد جدید؟
                  </span>
                  <button
                    type="button"
                    onClick={handleConfirmRegenerateInviteCode}
                    className="min-h-[28px] px-2.5 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                  >
                    بله
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowRegenerateCodeConfirm(false)}
                    className="min-h-[28px] px-2 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    لغو
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 min-w-0">
              {/* Invite Code */}
              <div className="md:col-span-5 flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-stone-50 dark:bg-slate-800/60 border border-stone-200 dark:border-slate-700 min-w-0">
                <span
                  className="text-sm sm:text-base font-mono font-extrabold text-teal-700 dark:text-teal-400 tracking-wider truncate"
                  dir="ltr"
                >
                  {group.inviteCode}
                </span>
                <button
                  type="button"
                  onClick={handleCopyCodeOnly}
                  className="w-9 h-9 rounded-lg bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-teal-700 dark:text-teal-300 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                  aria-label="کپی کد دعوت"
                  title="کپی کد"
                >
                  {copiedCodeOnly ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </button>
              </div>

              {/* Invite Link */}
              <div className="md:col-span-7 flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-stone-50 dark:bg-slate-800/60 border border-stone-200 dark:border-slate-700 min-w-0">
                <span
                  className="text-xs font-mono text-slate-600 dark:text-slate-300 truncate flex-1 min-w-0"
                  dir="ltr"
                >
                  {fullInviteUrl}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleCopyInviteLink}
                    className="w-9 h-9 rounded-lg bg-teal-600 hover:bg-teal-700 text-white flex items-center justify-center transition-colors cursor-pointer"
                    aria-label="کپی لینک دعوت"
                    title="کپی لینک"
                  >
                    {copiedInviteUrl ? (
                      <Check className="w-4 h-4" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleNativeShareInvite}
                    className="w-9 h-9 rounded-lg bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-teal-700 dark:text-teal-400 flex items-center justify-center transition-colors cursor-pointer"
                    aria-label="اشتراک‌گذاری"
                    title="اشتراک‌گذاری"
                  >
                    <Share2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* 2. Members List & Default Split */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 p-4 space-y-3.5 min-w-0 overflow-hidden">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2 min-w-0">
                <Users className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                <span className="truncate">
                  اعضا ({toPersianDigits(group.members.length)})
                </span>
              </h2>

              <div className="flex items-center gap-1.5 shrink-0">
                {/* Compact Shares / Percentage Switch */}
                <div className="grid grid-cols-2 gap-0.5 p-0.5 bg-stone-100 dark:bg-slate-800 rounded-xl">
                  <button
                    type="button"
                    disabled={Boolean(group.isArchived)}
                    onClick={() => handleSwitchDefaultSplitMode('shares')}
                    className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
                      memberSplitMode === 'shares'
                        ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    سهم
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(group.isArchived)}
                    onClick={() => handleSwitchDefaultSplitMode('percentage')}
                    className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
                      memberSplitMode === 'percentage'
                        ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    درصد
                  </button>
                </div>

                {!group.isArchived && (
                  <button
                    type="button"
                    onClick={() => setShowManualMemberForm((prev) => !prev)}
                    className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                      showManualMemberForm
                        ? 'bg-teal-600 text-white'
                        : 'bg-stone-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:text-teal-700'
                    }`}
                    aria-label="افزودن عضو دستی"
                    title="افزودن عضو دستی"
                  >
                    <UserPlus className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Percentage Total Status Row (Only in Percentage Mode) */}
            {memberSplitMode === 'percentage' && (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-stone-50 dark:bg-slate-800/50 border border-stone-200/70 dark:border-slate-700/70 text-xs">
                <div className="flex items-center gap-1.5 tabular-nums min-w-0">
                  <span className="text-slate-500 dark:text-slate-400">مجموع:</span>
                  <span
                    className={`font-extrabold ${
                      isPercentageSumValid
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {toPersianDigits(Number(livePercentageSum.toFixed(2)))}٪
                  </span>
                  {!isPercentageSumValid && (
                    <span className="text-[11px] text-rose-600 dark:text-rose-400">
                      (۱۰۰٪)
                    </span>
                  )}
                </div>

                {!group.isArchived && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleDistributePercentagesEqually}
                      className="w-8 h-8 rounded-lg bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-teal-500 flex items-center justify-center cursor-pointer"
                      aria-label="تقسیم مساوی"
                      title="تقسیم مساوی"
                    >
                      <Scale className="w-3.5 h-3.5" />
                    </button>
                    {hasUnsavedPercentageDrafts && (
                      <button
                        type="button"
                        disabled={!isPercentageSumValid}
                        onClick={handleSavePercentageDrafts}
                        className="w-8 h-8 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white flex items-center justify-center cursor-pointer"
                        aria-label="ذخیره درصدها"
                        title="ذخیره درصدها"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Quick Add from Previously Met Contacts */}
            {!group.isArchived && availableKnownContacts.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                {availableKnownContacts.map((contact) => (
                  <button
                    key={contact.key}
                    type="button"
                    onClick={() => handleAddKnownContactMember(contact)}
                    className="min-h-[34px] px-2.5 py-1 rounded-xl bg-stone-50 dark:bg-slate-800/70 hover:bg-teal-600 hover:text-white border border-stone-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition-colors cursor-pointer"
                    title={`افزودن ${contact.name}`}
                  >
                    <UserAvatar
                      name={contact.name}
                      avatarValue={contact.avatarColor}
                      size="xs"
                    />
                    <span className="truncate max-w-[110px]">{contact.name}</span>
                    <Plus className="w-3.5 h-3.5 shrink-0 opacity-75" />
                  </button>
                ))}
              </div>
            )}

            {/* Compact Manual Add Form */}
            {showManualMemberForm && !group.isArchived && (
              <form
                onSubmit={handleAddManualMember}
                className="flex items-center gap-2 p-2.5 rounded-xl bg-stone-50 dark:bg-slate-800/60 border border-stone-200 dark:border-slate-700 min-w-0"
              >
                <input
                  type="text"
                  value={newMemberName}
                  onChange={(e) => setNewMemberName(e.target.value)}
                  placeholder="نام عضو..."
                  className="flex-1 min-w-0 min-h-[40px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-xs sm:text-sm"
                />
                {memberSplitMode === 'shares' && (
                  <input
                    type="text"
                    inputMode="decimal"
                    dir="ltr"
                    value={newMemberShares}
                    onChange={(e) =>
                      setNewMemberShares(normalizeNumericInput(e.target.value))
                    }
                    aria-label="سهم"
                    title="سهم پیش‌فرض"
                    className="w-14 min-h-[40px] text-xs sm:text-sm font-bold tabular-nums text-center bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 rounded-xl"
                  />
                )}
                <button
                  type="submit"
                  className="w-10 h-10 rounded-xl bg-teal-600 hover:bg-teal-700 text-white flex items-center justify-center shrink-0 cursor-pointer"
                  aria-label="افزودن عضو"
                  title="افزودن"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </form>
            )}

            <div className="divide-y divide-stone-100 dark:divide-slate-800">
              {group.members.map((m) => {
                const hasTx = doesMemberHaveTransactions(
                  m.id,
                  group.id,
                  transactions
                );
                const isMe =
                  m.linkedUserId === currentUser.userId ||
                  m.id === group.activeMemberId;
                const isClaimed = Boolean(m.linkedUserId);
                const displayLabel = formatMemberDisplayName(m, group.members);

                return (
                  <div
                    key={m.id}
                    className={`py-3 flex items-center justify-between gap-2 min-w-0 ${
                      m.isArchived ? 'opacity-55' : ''
                    }`}
                  >
                    {/* Right: Avatar + Name */}
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <UserAvatar
                        name={m.name}
                        avatarValue={m.avatarColor}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1 min-w-0">
                          <span className="font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                            {displayLabel}
                          </span>
                          {isMe && (
                            <span className="text-[11px] font-semibold text-teal-700 dark:text-teal-400 shrink-0">
                              (شما)
                            </span>
                          )}
                        </div>
                        {(m.isArchived || !isClaimed) && (
                          <div className="text-[11px] text-slate-400 truncate">
                            {m.isArchived ? 'بایگانی' : 'دستی'}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Left: Split Input + Icon Actions */}
                    <div className="flex items-center gap-1.5 shrink-0">
                      {!m.isArchived && memberSplitMode === 'shares' && (
                        <input
                          type="text"
                          inputMode="decimal"
                          dir="ltr"
                          disabled={Boolean(group.isArchived)}
                          value={
                            shareDrafts[m.id] !== undefined
                              ? shareDrafts[m.id]
                              : String(m.defaultShares ?? 1)
                          }
                          onChange={(e) =>
                            handleUpdateMemberDefaultShares(m.id, e.target.value)
                          }
                          onBlur={() =>
                            setShareDrafts((prev) => {
                              const copy = { ...prev };
                              delete copy[m.id];
                              return copy;
                            })
                          }
                          aria-label={`سهم ${displayLabel}`}
                          title={`سهم (${toPersianDigits(
                            totalActiveShares > 0
                              ? Number(
                                  (
                                    ((m.defaultShares !== undefined &&
                                    m.defaultShares > 0
                                      ? m.defaultShares
                                      : 1) /
                                      totalActiveShares) *
                                    100
                                  ).toFixed(1)
                                )
                              : 0
                          )}٪)`}
                          className="w-12 h-9 text-xs font-bold tabular-nums text-center bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 rounded-xl text-teal-700 dark:text-teal-400 focus:outline-none focus:ring-2 focus:ring-teal-500"
                        />
                      )}

                      {!m.isArchived && memberSplitMode === 'percentage' && (
                        <div className="flex items-center bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 rounded-xl px-1.5 h-9">
                          <input
                            type="text"
                            inputMode="decimal"
                            dir="ltr"
                            disabled={Boolean(group.isArchived)}
                            value={
                              percentageDrafts[m.id] !== undefined
                                ? percentageDrafts[m.id]
                                : String(
                                    Number(
                                      getSavedPercentageForMember(
                                        m,
                                        activeGroupMembers.findIndex(
                                          (x) => x.id === m.id
                                        )
                                      ).toFixed(2)
                                    )
                                  )
                            }
                            onChange={(e) =>
                              handleUpdateMemberDefaultPercentage(
                                m.id,
                                e.target.value
                              )
                            }
                            aria-label={`درصد ${displayLabel}`}
                            title="درصد پیش‌فرض"
                            className="w-12 text-xs font-bold tabular-nums text-center bg-transparent text-teal-700 dark:text-teal-400 focus:outline-none"
                          />
                          <span className="text-[11px] text-slate-400">٪</span>
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={Boolean(group.isArchived)}
                        onClick={() => handleToggleAdmin(m.id)}
                        className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors disabled:opacity-40 shrink-0 cursor-pointer ${
                          m.isAdmin
                            ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400'
                            : 'bg-stone-100 dark:bg-slate-800 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                        }`}
                        aria-label={m.isAdmin ? 'لغو مدیر' : 'تعیین مدیر'}
                        title={m.isAdmin ? 'مدیر (کلیک برای لغو)' : 'تعیین به عنوان مدیر'}
                      >
                        <ShieldCheck className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        disabled={Boolean(group.isArchived)}
                        onClick={() => handleRemoveOrArchiveMember(m)}
                        className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors disabled:opacity-40 shrink-0 cursor-pointer ${
                          m.isArchived
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                            : hasTx
                            ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                            : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                        }`}
                        aria-label={
                          m.isArchived
                            ? 'بازگردانی'
                            : hasTx
                            ? 'بایگانی'
                            : 'حذف'
                        }
                        title={
                          m.isArchived
                            ? 'بازگردانی'
                            : hasTx
                            ? 'بایگانی (دارای تراکنش)'
                            : 'حذف'
                        }
                      >
                        {m.isArchived ? (
                          <ArchiveRestore className="w-4 h-4" />
                        ) : hasTx ? (
                          <Archive className="w-4 h-4" />
                        ) : (
                          <Trash2 className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================
          TAB 2: CATEGORIES (دسته‌بندی‌ها)
         ================================================================== */}
      {activeSettingsSection === 'categories' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 p-4 space-y-3.5 min-w-0 overflow-hidden">
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Tags className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
            <span>دسته‌بندی‌ها</span>
          </h2>

          {categoryError && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{categoryError}</span>
            </div>
          )}

          {!group.isArchived && (
            <form
              onSubmit={handleSubmitCategoryForm}
              className="flex items-center gap-2 min-w-0"
            >
              <input
                type="text"
                value={catNameFa}
                onChange={(e) => setCatNameFa(e.target.value)}
                placeholder={
                  editingCategoryId ? 'نام جدید...' : 'نام دسته‌بندی...'
                }
                className="flex-1 min-w-0 min-h-[40px] px-3 py-1.5 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-xs sm:text-sm"
              />
              {editingCategoryId && (
                <button
                  type="button"
                  onClick={handleCancelEditCategory}
                  className="min-h-[40px] px-2.5 text-xs text-slate-500 hover:text-slate-800 shrink-0 cursor-pointer"
                >
                  لغو
                </button>
              )}
              <button
                type="submit"
                className="w-10 h-10 rounded-xl bg-teal-600 hover:bg-teal-700 text-white flex items-center justify-center shrink-0 cursor-pointer"
                aria-label={editingCategoryId ? 'ذخیره' : 'افزودن'}
                title={editingCategoryId ? 'ذخیره' : 'افزودن'}
              >
                {editingCategoryId ? (
                  <Check className="w-4 h-4" />
                ) : (
                  <Plus className="w-4 h-4" />
                )}
              </button>
            </form>
          )}

          <div className="divide-y divide-stone-100 dark:divide-slate-800">
            {groupCategories.map((cat) => {
              const usage = isCategoryUsedInGroup(
                cat.id,
                group,
                transactions,
                recurringTemplates
              );

              return (
                <div
                  key={cat.id}
                  className="py-3 flex items-center justify-between gap-2.5 min-w-0"
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <span
                      className="w-3 h-3 rounded-xs shrink-0"
                      style={{ backgroundColor: cat.colorHex }}
                    />
                    <span className="text-base shrink-0">{cat.iconName}</span>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                        {cat.nameFa}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {usage.isUsed ? `${usage.count} تراکنش` : 'بدون تراکنش'}
                      </div>
                    </div>
                  </div>

                  {!group.isArchived && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleStartEditCategory(cat)}
                        className="w-9 h-9 rounded-xl bg-stone-100 dark:bg-slate-800 hover:bg-stone-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
                        aria-label={`ویرایش ${cat.nameFa}`}
                        title="ویرایش"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteCategoryClick(cat)}
                        className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                          usage.isUsed
                            ? 'bg-stone-100 dark:bg-slate-800/60 text-slate-400 hover:text-rose-600'
                            : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100'
                        }`}
                        aria-label={`حذف ${cat.nameFa}`}
                        title={
                          usage.isUsed
                            ? 'دارای تراکنش (غیرقابل حذف)'
                            : 'حذف دسته‌بندی'
                        }
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================================================================
          TAB 3: EXPORTS, ACTIVITY LOG & TRASH (خروجی و تاریخچه)
         ================================================================== */}
      {activeSettingsSection === 'backup' && (
        <div className="space-y-4 min-w-0">
          {/* Exports Card */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 p-4 space-y-3 min-w-0 overflow-hidden">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Download className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
              <span>خروجی</span>
            </h3>

            <div className="grid grid-cols-2 gap-2.5 min-w-0">
              <button
                type="button"
                onClick={async () => {
                  await onCopySettlementSummary();
                  setCopiedSummary(true);
                  setTimeout(() => setCopiedSummary(false), 2500);
                }}
                className="min-h-[42px] min-w-0 px-3 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                title="کپی خلاصه تسویه"
              >
                {copiedSummary ? (
                  <Check className="w-4 h-4 shrink-0" />
                ) : (
                  <Copy className="w-4 h-4 shrink-0" />
                )}
                <span className="truncate">خلاصه</span>
              </button>

              <button
                type="button"
                onClick={onExportCsv}
                className="min-h-[42px] min-w-0 px-3 py-2 rounded-xl bg-stone-100 dark:bg-slate-800 hover:bg-stone-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span className="truncate">CSV</span>
              </button>
            </div>
          </div>

          {/* Activity Log & Trash */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 p-4 space-y-3.5 min-w-0 overflow-hidden">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <History className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                <span>سابقه</span>
              </h2>

              <div className="flex items-center gap-1 p-1 bg-stone-100 dark:bg-slate-800 rounded-xl">
                <button
                  type="button"
                  onClick={() => setHistorySubTab('history')}
                  className={`min-h-[34px] px-2.5 py-1 text-xs font-semibold rounded-lg flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer ${
                    historySubTab === 'history'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <History className="w-3.5 h-3.5 shrink-0" />
                  <span>{toPersianDigits(activityLogs.length)}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setHistorySubTab('trash')}
                  className={`min-h-[34px] px-2.5 py-1 text-xs font-semibold rounded-lg flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer ${
                    historySubTab === 'trash'
                      ? 'bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{toPersianDigits(deletedTransactions.length)}</span>
                </button>
              </div>
            </div>

            {historySubTab === 'history' ? (
              <div className="divide-y divide-stone-100 dark:divide-slate-800 max-h-96 overflow-y-auto">
                {activityLogs.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-400">
                    خالی
                  </div>
                ) : (
                  activityLogs.map((log) => (
                    <div
                      key={log.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 min-w-0"
                    >
                      <div className="space-y-1 text-xs min-w-0 break-words leading-relaxed">
                        <div className="text-slate-900 dark:text-slate-100">
                          <span className="font-bold text-teal-700 dark:text-teal-400">
                            {formatActorNameInGroup(
                              log.actorName,
                              log.actorTag,
                              group.members
                            )}
                          </span>{' '}
                          —{' '}
                          <span className="font-semibold">
                            «{stripDiscriminatorTag(log.targetTitle)}»
                          </span>
                          :{' '}
                          <span className="text-slate-600 dark:text-slate-300">
                            {stripDiscriminatorTag(log.description)}
                          </span>
                        </div>

                        {log.oldAmountBase !== undefined &&
                          log.newAmountBase !== undefined &&
                          log.oldAmountBase !== log.newAmountBase && (
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums">
                              <span className="line-through text-rose-500">
                                {formatCurrency(
                                  log.oldAmountBase,
                                  group.baseCurrency
                                )}
                              </span>
                              <ArrowLeft className="w-3 h-3 text-slate-400 shrink-0" />
                              <span className="font-bold text-emerald-700 dark:text-emerald-400">
                                {formatCurrency(
                                  log.newAmountBase,
                                  group.baseCurrency
                                )}
                              </span>
                            </div>
                          )}
                      </div>

                      <div className="text-[11px] text-slate-400 tabular-nums shrink-0">
                        {formatPersianDateTime(log.timestamp)}
                      </div>
                    </div>
                  ))
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                {deletedTransactions.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-500">
                    سطل زباله خالی است.
                  </div>
                ) : (
                  deletedTransactions.map((tx) => {
                    const canModify = canMemberModifyTransaction(group, tx);
                    return (
                      <div
                        key={tx.id}
                        className="p-3 rounded-xl bg-stone-50 dark:bg-slate-800/50 border border-stone-200 dark:border-slate-800 flex items-center justify-between gap-2.5 min-w-0"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-xs sm:text-sm text-slate-900 dark:text-slate-100 truncate">
                            {tx.title}
                          </div>
                          <div className="text-[11px] text-slate-500 tabular-nums mt-0.5 truncate">
                            {formatCurrency(tx.amount, tx.currency)} ·{' '}
                            {getCategoryMeta(tx.category, group).nameFa}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={!canModify}
                            onClick={() => onRestoreTransaction(tx.id)}
                            className="w-9 h-9 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white flex items-center justify-center transition-colors cursor-pointer"
                            aria-label="بازیابی تراکنش"
                            title="بازیابی تراکنش"
                          >
                            <RotateCcw className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            disabled={!canModify}
                            onClick={() => onPermanentDeleteTransaction(tx.id)}
                            className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 text-rose-700 dark:text-rose-300 disabled:opacity-40 flex items-center justify-center transition-colors cursor-pointer"
                            aria-label="حذف دائمی تراکنش"
                            title="حذف دائمی"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================================================================
          TAB 4: GROUP PERMISSIONS, CURRENCY & LIFECYCLE (گروه)
         ================================================================== */}
      {activeSettingsSection === 'group' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 p-4 space-y-3.5 min-w-0 overflow-hidden">
          {/* Group Notification Mute */}
          <div className="flex items-center justify-between gap-3 py-1 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <Bell className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
              <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                اعلان
              </span>
            </div>
            <button
              type="button"
              onClick={() => onToggleMuteGroup(group.id)}
              className={`min-h-[36px] px-3 py-1 rounded-xl text-xs font-semibold flex items-center gap-1.5 shrink-0 whitespace-nowrap transition-colors cursor-pointer ${
                isGroupMuted
                  ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                  : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {isGroupMuted ? (
                <>
                  <VolumeX className="w-3.5 h-3.5 shrink-0" />
                  <span>بی‌صدا</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-3.5 h-3.5 shrink-0" />
                  <span>فعال</span>
                </>
              )}
            </button>
          </div>

          {/* Permission Mode */}
          <div className="flex items-center justify-between gap-3 pt-3 border-t border-stone-100 dark:border-slate-800 min-w-0">
            <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
              <span>ویرایش</span>
            </span>
            <div className="grid grid-cols-2 gap-1 p-1 bg-stone-100 dark:bg-slate-800 rounded-xl">
              <button
                type="button"
                disabled={Boolean(group.isArchived)}
                onClick={() => handleChangePermissionMode('open')}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 transition-colors whitespace-nowrap cursor-pointer ${
                  group.permissionMode === 'open'
                    ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Unlock className="w-3.5 h-3.5 shrink-0" />
                <span>همه</span>
              </button>
              <button
                type="button"
                disabled={Boolean(group.isArchived)}
                onClick={() => handleChangePermissionMode('restricted')}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 transition-colors whitespace-nowrap cursor-pointer ${
                  group.permissionMode === 'restricted'
                    ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>مدیر</span>
              </button>
            </div>
          </div>

          {/* Base Currency */}
          <div className="flex items-center justify-between gap-3 pt-3 border-t border-stone-100 dark:border-slate-800 min-w-0">
            <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 shrink-0">
              ارز پایه
            </span>
            <div className="w-44 max-w-full">
              <CurrencySelect
                disabled={Boolean(group.isArchived)}
                value={group.baseCurrency}
                onChange={(nextCurr: CurrencyCode) =>
                  onUpdateGroup({
                    ...group,
                    baseCurrency: nextCurr,
                  })
                }
                ariaLabel="ارز پایه گروه"
                selectClassName="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Lifecycle Buttons: Archive & Lock, Leave, Permanent Delete */}
          <div className="pt-3 border-t border-stone-100 dark:border-slate-800 space-y-2">
            <button
              type="button"
              onClick={() => onToggleArchiveGroup(group)}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 hover:bg-amber-100 dark:hover:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-300 text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {group.isArchived ? (
                <>
                  <Unlock className="w-4 h-4 shrink-0" />
                  <span>خروج از آرشیو و باز کردن قفل</span>
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4 shrink-0" />
                  <span>آرشیو و قفل گروه</span>
                </>
              )}
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={group.creatorUserId === currentUser.userId}
                onClick={() => setShowLeaveConfirm(true)}
                className="min-h-[42px] px-2 py-2 rounded-xl bg-stone-100 dark:bg-slate-800 hover:bg-stone-200 disabled:opacity-40 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span>خروج از گروه</span>
              </button>

              <button
                type="button"
                disabled={!isGroupCreator}
                onClick={() => {
                  setConfirmGroupNameInput('');
                  setShowDeleteConfirmModal(true);
                }}
                className="min-h-[42px] px-2 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 border border-rose-200 dark:border-rose-800 disabled:opacity-40 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Trash2 className="w-4 h-4 shrink-0" />
                <span>حذف گروه</span>
              </button>
            </div>
          </div>

          {showLeaveConfirm && (
            <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 space-y-2.5">
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                آیا از خروج از گروه «{group.name}» اطمینان دارید؟ سوابق هزینه‌های قبلی حفظ می‌شود.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowLeaveConfirm(false)}
                  className="min-h-[36px] px-3 py-1 text-xs text-slate-500"
                >
                  انصراف
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowLeaveConfirm(false);
                    onLeaveGroup(group);
                  }}
                  className="min-h-[36px] px-4 py-1 rounded-lg bg-rose-600 text-white text-xs font-semibold"
                >
                  تایید خروج
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Permanent Delete Confirmation Modal */}
      {showDeleteConfirmModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          onClick={() => setShowDeleteConfirmModal(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h3 className="text-base font-extrabold">
                حذف دائمی و غیرقابل بازگشت گروه
              </h3>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              با حذف کامل گروه <strong>«{group.name}»</strong>، تمامی هزینه‌ها، تسویه‌ها و تاریخچه این گروه حذف خواهند شد. برای تایید، نام دقیق گروه را در کادر زیر بنویسید:
            </p>

            <input
              type="text"
              value={confirmGroupNameInput}
              onChange={(e) => setConfirmGroupNameInput(e.target.value)}
              placeholder={group.name}
              className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-stone-50 dark:bg-slate-800 border border-rose-300 dark:border-rose-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none"
            />

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowDeleteConfirmModal(false)}
                className="min-h-[40px] px-4 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                انصراف
              </button>
              <button
                type="button"
                disabled={confirmGroupNameInput.trim() !== group.name.trim()}
                onClick={() => {
                  setShowDeleteConfirmModal(false);
                  onPermanentDeleteGroup(group);
                }}
                className="min-h-[40px] px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white text-xs font-semibold"
              >
                حذف دائمی گروه
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
