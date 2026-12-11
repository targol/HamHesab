import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Bell,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Edit3,
  FileSpreadsheet,
  History,
  KeyRound,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  RotateCcw,
  Share2,
  ShieldCheck,
  Tags,
  Trash2,
  Unlock,
  Upload,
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
  Member,
  PermissionMode,
  RecurringExpenseTemplate,
  Transaction,
  UserProfile,
} from '../types';
import {
  CATEGORY_COLOR_OPTIONS,
  CATEGORY_ICON_OPTIONS,
  formatActorNameInGroup,
  formatCurrency,
  formatMemberDisplayName,
  formatPersianDate,
  formatPersianDateTime,
  generateInviteCode,
  getCategoryMeta,
  getGroupCategories,
  normalizeNumericInput,
  parseFlexibleNumber,
  stripDiscriminatorTag,
  encodeGroupInviteToken,
} from '../utils/formatters';
import {
  canMemberModifyTransaction,
  doesMemberHaveTransactions,
  isCategoryUsedInGroup,
} from '../utils/financeEngine';
import { CurrencySelect } from './CurrencySelect';

interface MembersAndSettingsViewProps {
  group: Group;
  currentUser: UserProfile;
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
  onExportExcel: () => void;
  onExportCsv: () => void;
  onExportJson: () => Promise<string>;
  onImportJson: (jsonStr: string) => Promise<void>;
  onCopySettlementSummary: () => Promise<void>;
}

export const MembersAndSettingsView: React.FC<MembersAndSettingsViewProps> = ({
  group,
  currentUser,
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
  onExportExcel,
  onExportCsv,
  onExportJson,
  onImportJson,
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

  const [shareLinkOrJson, setShareLinkOrJson] = useState('');
  const [importText, setImportText] = useState('');
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [copiedCodeOnly, setCopiedCodeOnly] = useState(false);
  const [copiedInviteUrl, setCopiedInviteUrl] = useState(false);
  const [copiedShareCode, setCopiedShareCode] = useState(false);
  const [showRegenerateCodeConfirm, setShowRegenerateCodeConfirm] =
    useState(false);

  // Activity Log & Trash sub-tab
  const [historySubTab, setHistorySubTab] = useState<'history' | 'trash'>(
    'history'
  );

  // Category Manager state ("مدیریت دسته‌بندی‌ها")
  const groupCategories = useMemo(() => getGroupCategories(group), [group]);
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(
    null
  );
  const [catNameFa, setCatNameFa] = useState('');
  const [catColorHex, setCatColorHex] = useState(
    CATEGORY_COLOR_OPTIONS[0].hex
  );
  const [catIconName, setCatIconName] = useState(
    CATEGORY_ICON_OPTIONS[0].icon
  );
  const [categoryError, setCategoryError] = useState<string | null>(null);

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

  const groupInviteToken = useMemo(
    () => encodeGroupInviteToken(group),
    [group]
  );
  const fullInviteUrl = groupInviteToken
    ? `${window.location.origin}/?invite=${group.inviteCode}&g=${groupInviteToken}`
    : `${window.location.origin}/?invite=${group.inviteCode}`;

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
    const nextCode = generateInviteCode('HAM');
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

  // Category CRUD Handlers
  const handleStartEditCategory = (cat: CustomCategory) => {
    setCategoryError(null);
    setEditingCategoryId(cat.id);
    setCatNameFa(cat.nameFa);
    setCatColorHex(cat.colorHex);
    setCatIconName(cat.iconName);
  };

  const handleCancelEditCategory = () => {
    setCategoryError(null);
    setEditingCategoryId(null);
    setCatNameFa('');
    setCatColorHex(CATEGORY_COLOR_OPTIONS[0].hex);
    setCatIconName(CATEGORY_ICON_OPTIONS[0].icon);
  };

  const handleSubmitCategoryForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setCategoryError(null);
    const trimmed = catNameFa.trim();
    if (!trimmed) {
      setCategoryError('لطفاً نام فارسی دسته‌بندی را وارد کنید.');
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
        colorHex: catColorHex,
        iconName: catIconName,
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
        `دسته‌بندی «${trimmed}» ویرایش شد و در تمام تراکنش‌ها، نمودارها و خروجی اکسل اعمال گردید.`
      );
    } else {
      const newCat: CustomCategory = {
        id: `cat-${Date.now()}`,
        groupId: group.id,
        nameFa: trimmed,
        colorHex: catColorHex,
        iconName: catIconName,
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

    const nextActiveCount =
      group.members.filter((m) => !m.isArchived).length + 1;
    const equalPct = Number((100 / Math.max(1, nextActiveCount)).toFixed(2));
    let runningPct = 0;
    const activeAddedIndex = nextActiveCount - 1;
    let activeIdx = 0;

    const nextMembers = [...group.members, newMember].map((m) => {
      if (m.isArchived) return m;
      const isLastActive = activeIdx === activeAddedIndex;
      const pct = isLastActive
        ? Number((100 - runningPct).toFixed(2))
        : equalPct;
      runningPct += pct;
      activeIdx++;
      return { ...m, defaultPercentage: pct };
    });

    onUpdateGroup(
      { ...group, members: nextMembers },
      `عضو دستی «${newMember.name}» با سهم پیش‌فرض ${parsedShares} را به گروه اضافه کرد.`
    );
    setNewMemberName('');
    setNewMemberShares('1');
    setShowManualMemberForm(false);
    showNotice('success', `«${newMember.name}» به فهرست اعضای گروه اضافه شد.`);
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
      const nextMembers = group.members.map((m) =>
        m.id === member.id ? { ...m, isArchived: toggledArchive } : m
      );
      const nextActiveId =
        toggledArchive && group.activeMemberId === member.id
          ? nextMembers.find((m) => !m.isArchived)?.id || group.activeMemberId
          : group.activeMemberId;

      onUpdateGroup(
        {
          ...group,
          members: nextMembers,
          activeMemberId: nextActiveId,
        },
        toggledArchive
          ? `عضو «${member.name}» را به دلیل داشتن تراکنش فعال بایگانی کرد.`
          : `عضو «${member.name}» را از بایگانی خارج کرد.`
      );
      showNotice(
        'success',
        toggledArchive
          ? `«${member.name}» دارای سابقه تراکنش است؛ بنابراین حذف نشد و به وضعیت بایگانی منتقل گردید.`
          : `«${member.name}» مجدداً فعال شد.`
      );
    } else {
      const nextMembers = group.members.filter((m) => m.id !== member.id);
      const nextActiveId =
        group.activeMemberId === member.id
          ? nextMembers[0]?.id || ''
          : group.activeMemberId;
      onUpdateGroup(
        {
          ...group,
          members: nextMembers,
          activeMemberId: nextActiveId,
        },
        `عضو «${member.name}» (بدون سابقه تراکنش) را حذف کرد.`
      );
      showNotice('success', `عضو «${member.name}» حذف شد.`);
    }
  };

  const activeGroupMembers = useMemo(
    () => group.members.filter((m) => !m.isArchived),
    [group.members]
  );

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
    onUpdateGroup({ ...group, members: nextMembers });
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

    if (cleaned.trim() === '') {
      setPercentageDrafts((prev) => {
        const next = { ...prev, [memberId]: '' };
        if (otherMember) {
          next[otherMember.id] = '100';
        }
        return next;
      });
      if (otherMember) {
        const nextMembers = group.members.map((m) => {
          if (m.id === memberId) return { ...m, defaultPercentage: 0 };
          if (m.id === otherMember.id) return { ...m, defaultPercentage: 100 };
          return m;
        });
        onUpdateGroup({ ...group, members: nextMembers });
      }
      return;
    }

    if (Number.isNaN(parsed)) {
      setPercentageDrafts((prev) => ({ ...prev, [memberId]: cleaned }));
      return;
    }

    const clampedPct = Math.max(0, Math.min(100, Number(parsed.toFixed(2))));
    const otherPct = otherMember
      ? Math.max(0, Math.min(100, Number((100 - clampedPct).toFixed(2))))
      : undefined;

    setPercentageDrafts((prev) => {
      const next = { ...prev, [memberId]: cleaned };
      if (otherMember && otherPct !== undefined) {
        next[otherMember.id] = String(otherPct);
      }
      return next;
    });

    const nextMembers = group.members.map((m) => {
      if (m.id === memberId) {
        return { ...m, defaultPercentage: clampedPct };
      }
      if (otherMember && m.id === otherMember.id && otherPct !== undefined) {
        return { ...m, defaultPercentage: otherPct };
      }
      return m;
    });

    onUpdateGroup({ ...group, members: nextMembers });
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

  const handleGenerateBackupAndLink = async () => {
    try {
      const json = await onExportJson();
      setShareLinkOrJson(json);
      await navigator.clipboard.writeText(json);
      setCopiedShareCode(true);
      setTimeout(() => setCopiedShareCode(false), 2500);
    } catch {
      showNotice('error', 'خطا در تولید فایل پشتیبان');
    }
  };

  const handleDownloadJsonFile = async () => {
    const json = await onExportJson();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hamhesab-${group.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRunImport = async () => {
    if (!importText.trim()) return;
    try {
      await onImportJson(importText.trim());
      setImportText('');
      showNotice('success', 'اطلاعات گروه با موفقیت بازیابی و همگام‌سازی شد!');
    } catch {
      showNotice('error', 'کد یا ساختار JSON وارد شده معتبر نیست.');
    }
  };

  const isGroupMuted = currentUser.mutedGroupIds?.includes(group.id);

  return (
    <div className="space-y-6 w-full max-w-full overflow-x-hidden">
      {statusMessage && (
        <div
          className={`p-3.5 rounded-xl text-xs font-semibold flex items-center justify-between border ${
            statusMessage.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
              : 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800'
          }`}
        >
          <span>{statusMessage.text}</span>
        </div>
      )}

      {/* 1. Always-Visible Invite Code & Link (کد و لینک دعوت گروه) */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 p-4 sm:p-6 space-y-4 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-teal-600 dark:text-teal-400 shrink-0" />
              <span>کد و لینک دعوت گروه</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              با ارسال این کد یا لینک دعوت، دوستانتان با پروفایل خودشان وارد گروه می‌شوند.
            </p>
          </div>

          <span className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1 bg-stone-50 dark:bg-slate-800 px-3 py-1.5 rounded-xl shrink-0">
            <Calendar className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
            <span>ایجاد: {formatPersianDate(group.createdAt)}</span>
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 p-3.5 rounded-xl bg-stone-50 dark:bg-slate-800/60 border border-stone-200 dark:border-slate-700 items-center">
          {/* Readable Invite Code + Icon-Only Copy Button */}
          <div className="md:col-span-4 flex items-center justify-between gap-2 p-3 rounded-xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 min-w-0">
            <div className="min-w-0">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                کد دعوت:
              </div>
              <div
                className="text-base sm:text-lg font-mono font-extrabold text-teal-700 dark:text-teal-400 tracking-wider mt-0.5 truncate"
                dir="ltr"
              >
                {group.inviteCode}
              </div>
            </div>
            <button
              type="button"
              onClick={handleCopyCodeOnly}
              className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-950/50 hover:bg-teal-100 dark:hover:bg-teal-900/60 text-teal-700 dark:text-teal-300 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              aria-label="کپی کد دعوت"
              title="کپی کد دعوت"
            >
              {copiedCodeOnly ? (
                <Check className="w-4 h-4" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
            </button>
          </div>

          {/* Full Shareable Invite URL + Icon-Only Copy Link & Share Buttons */}
          <div className="md:col-span-8 flex items-center justify-between gap-2 p-3 rounded-xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 min-w-0">
            <div className="min-w-0 flex-1">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                لینک مستقیم دعوت:
              </div>
              <div
                className="text-xs font-mono text-slate-700 dark:text-slate-300 truncate mt-0.5"
                dir="ltr"
              >
                {fullInviteUrl}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleCopyInviteLink}
                className="w-9 h-9 rounded-xl bg-teal-600 hover:bg-teal-700 text-white flex items-center justify-center transition-colors cursor-pointer"
                aria-label="کپی لینک دعوت"
                title="کپی لینک دعوت"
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
                className="w-9 h-9 rounded-xl bg-stone-100 dark:bg-slate-800 hover:bg-stone-200 dark:hover:bg-slate-700 text-teal-700 dark:text-teal-400 flex items-center justify-center transition-colors cursor-pointer"
                aria-label="اشتراک‌گذاری لینک دعوت"
                title="اشتراک‌گذاری لینک دعوت"
              >
                <Share2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Regenerate Invite Code with Confirmation */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            در صورت نیاز می‌توانید کد دعوت قبلی را باطل کرده و کد جدید بسازید.
          </span>

          {!showRegenerateCodeConfirm ? (
            <button
              type="button"
              disabled={Boolean(group.isArchived)}
              onClick={() => setShowRegenerateCodeConfirm(true)}
              className="min-h-[34px] px-3 py-1 rounded-xl bg-stone-100 dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-rose-600 disabled:opacity-40 flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>ساخت کد جدید</span>
            </button>
          ) : (
            <div className="flex items-center gap-2 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-3 py-1.5 rounded-xl">
              <span className="text-xs font-semibold text-rose-800 dark:text-rose-300">
                کد قبلی باطل شود؟
              </span>
              <button
                type="button"
                onClick={handleConfirmRegenerateInviteCode}
                className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
              >
                بله
              </button>
              <button
                type="button"
                onClick={() => setShowRegenerateCodeConfirm(false)}
                className="px-2 py-1 text-xs text-slate-600 dark:text-slate-300"
              >
                انصراف
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 2. Members List & Default Member Share (اعضای گروه و سهم پیش‌فرض) */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 p-4 sm:p-6 space-y-4 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 dark:border-slate-800 pb-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Users className="w-5 h-5 text-teal-600 dark:text-teal-400 shrink-0" />
              <span>اعضای گروه و سهم پیش‌فرض ({group.members.length} نفر)</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              سهم پیش‌فرض هر عضو (مثلاً ۱، ۱.۵ یا ۲) هنگام ثبت تراکنش جدید به صورت خودکار اعمال می‌شود.
            </p>
          </div>

          {!group.isArchived && (
            <button
              type="button"
              onClick={() => setShowManualMemberForm((prev) => !prev)}
              className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-teal-700 dark:hover:text-teal-400 flex items-center gap-1 transition-colors"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>افزودن عضو دستی</span>
              {showManualMemberForm ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>

        {/* Optional subtle secondary form for offline members who don't use the app */}
        {showManualMemberForm && !group.isArchived && (
          <form
            onSubmit={handleAddManualMember}
            className="p-3.5 rounded-xl bg-stone-50 dark:bg-slate-800/60 border border-stone-200 dark:border-slate-700 space-y-2.5"
          >
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              برای افرادی که خودشان با لینک دعوت وارد اپلیکیشن نمی‌شوند، نام و سهم پیش‌فرض آن‌ها را وارد کنید:
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={newMemberName}
                onChange={(e) => setNewMemberName(e.target.value)}
                placeholder="نام عضو دستی..."
                className="flex-1 min-w-[150px] min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-xs"
              />
              <div className="flex items-center gap-1 bg-white dark:bg-slate-900 px-2.5 py-1 rounded-xl border border-stone-200 dark:border-slate-700 min-h-[38px]">
                <span className="text-[11px] text-slate-500">سهم پیش‌فرض:</span>
                <input
                  type="text"
                  inputMode="decimal"
                  dir="ltr"
                  value={newMemberShares}
                  onChange={(e) =>
                    setNewMemberShares(normalizeNumericInput(e.target.value))
                  }
                  className="w-12 text-xs font-bold tabular-nums text-center bg-transparent focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>افزودن</span>
              </button>
            </div>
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
            const joinedDateLabel = formatPersianDate(
              m.joinedAt || group.createdAt
            );

            return (
              <div
                key={m.id}
                className={`py-3 flex flex-wrap items-center justify-between gap-2.5 ${
                  m.isArchived ? 'opacity-60' : ''
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <div
                    className="w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0"
                    style={{
                      backgroundColor: m.avatarColor || '#0d9488',
                    }}
                  >
                    {(m.name || 'ک')[0]}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                        {displayLabel}
                      </span>
                      {isMe && (
                        <span className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                          (شما)
                        </span>
                      )}
                      {m.isAdmin && (
                        <span className="text-[11px] text-amber-700 dark:text-amber-400">
                          · مدیر
                        </span>
                      )}
                      {!isClaimed && (
                        <span className="text-[11px] text-slate-400">
                          · دستی
                        </span>
                      )}
                      {m.isArchived && (
                        <span className="text-[11px] text-rose-600 dark:text-rose-400">
                          · بایگانی
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400 dark:text-slate-500">
                      عضویت: {joinedDateLabel}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {!m.isArchived && (
                    <>
                      <div
                        className="flex items-center gap-1 bg-stone-50 dark:bg-slate-800 px-2.5 py-1 rounded-xl border border-stone-200 dark:border-slate-700 min-h-[34px]"
                        title="سهم پیش‌فرض این عضو در تقسیم هزینه‌ها (مثلاً ۱، ۱.۵، ۲)"
                      >
                        <span className="text-[11px] text-slate-500">
                          سهم:
                        </span>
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
                            handleUpdateMemberDefaultShares(
                              m.id,
                              e.target.value
                            )
                          }
                          onBlur={() =>
                            setShareDrafts((prev) => {
                              const copy = { ...prev };
                              delete copy[m.id];
                              return copy;
                            })
                          }
                          aria-label={`سهم پیش‌فرض ${displayLabel}`}
                          className="w-11 text-xs font-bold tabular-nums text-center bg-transparent focus:outline-none text-teal-700 dark:text-teal-400"
                        />
                      </div>

                      <div
                        className="flex items-center gap-1 bg-stone-50 dark:bg-slate-800 px-2.5 py-1 rounded-xl border border-stone-200 dark:border-slate-700 min-h-[34px]"
                        title="درصد پیش‌فرض این عضو در تقسیم درصدی (۰ تا ۱۰۰٪)"
                      >
                        <span className="text-[11px] text-slate-500">
                          درصد:
                        </span>
                        <input
                          type="text"
                          inputMode="decimal"
                          dir="ltr"
                          disabled={Boolean(group.isArchived)}
                          value={
                            percentageDrafts[m.id] !== undefined
                              ? percentageDrafts[m.id]
                              : String(
                                  m.defaultPercentage !== undefined &&
                                    m.defaultPercentage > 0
                                    ? m.defaultPercentage
                                    : Number(
                                        (
                                          100 /
                                          Math.max(1, activeGroupMembers.length)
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
                          onBlur={() =>
                            setPercentageDrafts((prev) => {
                              const copy = { ...prev };
                              delete copy[m.id];
                              return copy;
                            })
                          }
                          aria-label={`درصد پیش‌فرض ${displayLabel}`}
                          className="w-12 text-xs font-bold tabular-nums text-center bg-transparent focus:outline-none text-teal-700 dark:text-teal-400"
                        />
                        <span className="text-[11px] text-slate-400">٪</span>
                      </div>
                    </>
                  )}

                  <button
                    type="button"
                    disabled={Boolean(group.isArchived)}
                    onClick={() => handleToggleAdmin(m.id)}
                    className="min-h-[34px] px-2.5 py-1 rounded-xl bg-stone-100 dark:bg-slate-800 text-xs text-slate-600 dark:text-slate-300 hover:bg-stone-200 disabled:opacity-40"
                  >
                    {m.isAdmin ? 'لغو مدیر' : 'مدیر'}
                  </button>

                  <button
                    type="button"
                    disabled={Boolean(group.isArchived)}
                    onClick={() => handleRemoveOrArchiveMember(m)}
                    className={`w-8 h-8 rounded-xl flex items-center justify-center transition-colors disabled:opacity-40 cursor-pointer ${
                      m.isArchived
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                        : hasTx
                        ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                        : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                    }`}
                    aria-label={
                      m.isArchived
                        ? 'بازگردانی از بایگانی'
                        : hasTx
                        ? 'بایگانی عضو'
                        : 'حذف عضو'
                    }
                    title={
                      m.isArchived
                        ? 'بازگردانی از بایگانی'
                        : hasTx
                        ? 'بایگانی عضو (دارای سابقه تراکنش)'
                        : 'حذف عضو'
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

      {/* 3. Category Manager (مدیریت دسته‌بندی‌ها) */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 p-4 sm:p-6 space-y-4 overflow-hidden">
        <div className="border-b border-stone-100 dark:border-slate-800 pb-3">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Tags className="w-5 h-5 text-teal-600 dark:text-teal-400 shrink-0" />
            <span>مدیریت دسته‌بندی‌ها</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            ویرایش دسته‌بندی‌ها در تمام تراکنش‌ها و گزارش‌ها اعمال می‌شود. دسته‌بندی‌های دارای تراکنش قابل حذف نیستند.
          </p>
        </div>

        {categoryError && (
          <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{categoryError}</span>
          </div>
        )}

        {!group.isArchived && (
          <form
            onSubmit={handleSubmitCategoryForm}
            className="p-3.5 rounded-xl bg-stone-50 dark:bg-slate-800/60 border border-stone-200 dark:border-slate-700 space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                {editingCategoryId
                  ? 'ویرایش دسته‌بندی انتخاب‌شده'
                  : 'افزودن دسته‌بندی جدید'}
              </span>
              {editingCategoryId && (
                <button
                  type="button"
                  onClick={handleCancelEditCategory}
                  className="text-xs text-slate-500 hover:text-slate-800"
                >
                  انصراف
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
              <div className="sm:col-span-5">
                <input
                  type="text"
                  value={catNameFa}
                  onChange={(e) => setCatNameFa(e.target.value)}
                  placeholder="نام دسته‌بندی (مثلاً: کافه، دارو...)"
                  className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-xs"
                />
              </div>

              <div className="sm:col-span-3">
                <select
                  value={catIconName}
                  onChange={(e) => setCatIconName(e.target.value)}
                  aria-label="نماد دسته‌بندی"
                  className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-xs"
                >
                  {CATEGORY_ICON_OPTIONS.map((item) => (
                    <option key={item.icon} value={item.icon}>
                      {item.icon} {item.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <select
                  value={catColorHex}
                  onChange={(e) => setCatColorHex(e.target.value)}
                  aria-label="رنگ دسته‌بندی"
                  className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-xs font-semibold"
                >
                  {CATEGORY_COLOR_OPTIONS.map((c) => (
                    <option key={c.hex} value={c.hex}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <button
                  type="submit"
                  className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold flex items-center justify-center gap-1"
                >
                  <span>{editingCategoryId ? 'ذخیره' : 'ثبت'}</span>
                </button>
              </div>
            </div>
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
                className="py-2.5 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-3 h-3 rounded-xs shrink-0"
                    style={{ backgroundColor: cat.colorHex }}
                  />
                  <span className="text-base shrink-0">{cat.iconName}</span>
                  <div className="min-w-0">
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
                      className="w-8 h-8 rounded-xl bg-stone-100 dark:bg-slate-800 hover:bg-stone-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
                      aria-label={`ویرایش ${cat.nameFa}`}
                      title="ویرایش"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteCategoryClick(cat)}
                      className={`w-8 h-8 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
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
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 4. Activity Log & Trash (تاریخچه تغییرات و سطل زباله) */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 p-4 sm:p-6 space-y-4 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 dark:border-slate-800 pb-3">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <History className="w-5 h-5 text-teal-600 dark:text-teal-400 shrink-0" />
            <span>تاریخچه تغییرات و سطل زباله</span>
          </h2>

          <div className="flex items-center gap-1 p-1 bg-stone-100 dark:bg-slate-800 rounded-xl">
            <button
              type="button"
              onClick={() => setHistorySubTab('history')}
              className={`min-h-[34px] px-3 py-1 text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-colors ${
                historySubTab === 'history'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>تاریخچه ({activityLogs.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setHistorySubTab('trash')}
              className={`min-h-[34px] px-3 py-1 text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-colors ${
                historySubTab === 'trash'
                  ? 'bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>زباله ({deletedTransactions.length})</span>
            </button>
          </div>
        </div>

        {historySubTab === 'history' ? (
          <div className="divide-y divide-stone-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
            {activityLogs.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                هنوز هیچ تغییری در تاریخچه این گروه ثبت نشده است.
              </div>
            ) : (
              activityLogs.map((log) => (
                <div
                  key={log.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5"
                >
                  <div className="space-y-0.5 text-xs min-w-0">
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
                        <div className="flex items-center gap-1.5 text-[11px] tabular-nums">
                          <span className="line-through text-rose-500">
                            {formatCurrency(
                              log.oldAmountBase,
                              group.baseCurrency
                            )}
                          </span>
                          <ArrowLeft className="w-3 h-3 text-slate-400" />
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
                    className="p-3 rounded-xl bg-stone-50 dark:bg-slate-800/50 border border-stone-200 dark:border-slate-800 flex items-center justify-between gap-2"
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
                        className="w-8 h-8 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white flex items-center justify-center transition-colors cursor-pointer"
                        aria-label="بازیابی تراکنش"
                        title="بازیابی تراکنش"
                      >
                        <RotateCcw className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        disabled={!canModify}
                        onClick={() => onPermanentDeleteTransaction(tx.id)}
                        className="w-8 h-8 rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 text-rose-700 dark:text-rose-300 disabled:opacity-40 flex items-center justify-center transition-colors cursor-pointer"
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

      {/* 5. Excel Export, Permissions & Lifecycle Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Excel Export & Backup Card */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 p-4 sm:p-6 space-y-4 overflow-hidden">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>خروجی اکسل (Excel) و پشتیبان‌گیری</span>
          </h3>

          <button
            type="button"
            onClick={onExportExcel}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors shadow-xs"
          >
            <FileSpreadsheet className="w-4 h-4 shrink-0" />
            <span>خروجی اکسل (Excel)</span>
          </button>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={async () => {
                await onCopySettlementSummary();
                setCopiedSummary(true);
                setTimeout(() => setCopiedSummary(false), 2500);
              }}
              className="min-h-[40px] px-3 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
              title="کپی خلاصه تسویه"
            >
              {copiedSummary ? (
                <Check className="w-4 h-4 shrink-0" />
              ) : (
                <Copy className="w-4 h-4 shrink-0" />
              )}
              <span className="truncate">خلاصه تسویه</span>
            </button>

            <button
              type="button"
              onClick={onExportCsv}
              className="min-h-[40px] px-3 py-2 rounded-xl bg-stone-100 dark:bg-slate-800 hover:bg-stone-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>فایل CSV</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleGenerateBackupAndLink}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-stone-100 dark:bg-slate-800 hover:bg-stone-200 text-xs font-semibold flex items-center justify-center gap-1.5"
              title="کپی کد پشتیبان JSON"
            >
              {copiedShareCode ? (
                <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              ) : (
                <Copy className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="truncate">کد JSON</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadJsonFile}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-stone-100 dark:bg-slate-800 hover:bg-stone-200 text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">فایل JSON</span>
            </button>
          </div>

          {shareLinkOrJson && (
            <textarea
              readOnly
              rows={2}
              value={shareLinkOrJson}
              className="w-full p-2.5 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-[11px] font-mono text-left"
              dir="ltr"
            />
          )}

          <div className="pt-2 border-t border-stone-100 dark:border-slate-800 flex gap-2">
            <input
              type="text"
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder="بازیابی گروه از کد JSON..."
              className="flex-1 min-w-0 min-h-[38px] px-3 py-1.5 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-xs"
            />
            <button
              type="button"
              onClick={handleRunImport}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold flex items-center gap-1 shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>بازیابی</span>
            </button>
          </div>
        </div>

        {/* Group Permissions, Notifications & Archive/Delete Card */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 p-4 sm:p-6 space-y-4 overflow-hidden">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-teal-600 dark:text-teal-400 shrink-0" />
            <span>تنظیمات دسترسی و وضعیت گروه</span>
          </h3>

          {/* Group Notification Mute */}
          <div className="p-3 rounded-xl bg-stone-50 dark:bg-slate-800/50 border border-stone-200 dark:border-slate-700 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
              <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                اعلان‌های این گروه
              </span>
            </div>
            <button
              type="button"
              onClick={() => onToggleMuteGroup(group.id)}
              className={`min-h-[34px] px-3 py-1 rounded-xl text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-colors ${
                isGroupMuted
                  ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                  : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {isGroupMuted ? (
                <>
                  <VolumeX className="w-3.5 h-3.5" />
                  <span>بی‌صدا</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>فعال</span>
                </>
              )}
            </button>
          </div>

          {/* Permission Mode */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={Boolean(group.isArchived)}
              onClick={() => handleChangePermissionMode('open')}
              className={`p-3 rounded-xl border text-right flex items-center gap-2.5 transition-all ${
                group.permissionMode === 'open'
                  ? 'border-teal-600 bg-teal-50/40 dark:bg-teal-950/30 dark:border-teal-500'
                  : 'border-stone-200 dark:border-slate-800'
              }`}
            >
              <Unlock className="w-4 h-4 text-teal-600 shrink-0" />
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                ویرایش آزاد برای همه اعضا
              </div>
            </button>

            <button
              type="button"
              disabled={Boolean(group.isArchived)}
              onClick={() => handleChangePermissionMode('restricted')}
              className={`p-3 rounded-xl border text-right flex items-center gap-2.5 transition-all ${
                group.permissionMode === 'restricted'
                  ? 'border-teal-600 bg-teal-50/40 dark:bg-teal-950/30 dark:border-teal-500'
                  : 'border-stone-200 dark:border-slate-800'
              }`}
            >
              <Lock className="w-4 h-4 text-teal-600 shrink-0" />
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                فقط ثبت‌کننده یا مدیر گروه
              </div>
            </button>
          </div>

          {/* Base Currency */}
          <div className="space-y-1.5 pt-1">
            <span className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              ارز پایه گروه:
            </span>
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
              selectClassName="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-slate-100"
            />
          </div>

          {/* Lifecycle Buttons: Archive, Leave, Permanent Delete */}
          <div className="pt-3 border-t border-stone-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => onToggleArchiveGroup(group)}
              className="min-h-[40px] px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/30 hover:bg-amber-100 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-300 text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              {group.isArchived ? (
                <>
                  <ArchiveRestore className="w-3.5 h-3.5" />
                  <span>خروج از آرشیو</span>
                </>
              ) : (
                <>
                  <Archive className="w-3.5 h-3.5" />
                  <span>آرشیو گروه</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={group.creatorUserId === currentUser.userId}
              onClick={() => setShowLeaveConfirm(true)}
              className="min-h-[40px] px-3 py-2 rounded-xl bg-stone-100 dark:bg-slate-800 hover:bg-stone-200 disabled:opacity-40 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>خروج از گروه</span>
            </button>

            <button
              type="button"
              disabled={!isGroupCreator}
              onClick={() => {
                setConfirmGroupNameInput('');
                setShowDeleteConfirmModal(true);
              }}
              className="min-h-[40px] px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 border border-rose-200 dark:border-rose-800 disabled:opacity-40 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>حذف کامل گروه</span>
            </button>
          </div>

          {showLeaveConfirm && (
            <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 space-y-2.5">
              <p className="text-xs text-slate-700 dark:text-slate-300">
                آیا از خروج از گروه «{group.name}» اطمینان دارید؟ سوابق هزینه‌های قبلی حفظ می‌شود.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowLeaveConfirm(false)}
                  className="px-3 py-1 text-xs text-slate-500"
                >
                  انصراف
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowLeaveConfirm(false);
                    onLeaveGroup(group);
                  }}
                  className="px-3.5 py-1 rounded-lg bg-rose-600 text-white text-xs font-semibold"
                >
                  تایید خروج
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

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
