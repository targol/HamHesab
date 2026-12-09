import React, { useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  Bell,
  Check,
  Copy,
  Download,
  KeyRound,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Unlock,
  Upload,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  CurrencyCode,
  Group,
  Member,
  PermissionMode,
  Transaction,
  UserProfile,
} from '../types';
import {
  CURRENCIES,
  formatMemberDisplayName,
  generateInviteCode,
} from '../utils/formatters';
import { doesMemberHaveTransactions } from '../utils/financeEngine';
import { notificationService } from '../services/notificationService';

interface MembersAndSettingsViewProps {
  group: Group;
  currentUser: UserProfile;
  transactions: Transaction[];
  onUpdateGroup: (updated: Group, logDesc?: string) => void;
  onToggleArchiveGroup: (group: Group) => void;
  onLeaveGroup: (group: Group) => void;
  onPermanentDeleteGroup: (group: Group) => void;
  onToggleMuteGroup: (groupId: string) => void;
  onToggleBrowserNotifications: () => void;
  onOpenJoinInviteModal: () => void;
  onExportCsv: () => void;
  onExportJson: () => Promise<string>;
  onImportJson: (jsonStr: string) => Promise<void>;
  onCopySettlementSummary: () => Promise<void>;
}

export const MembersAndSettingsView: React.FC<MembersAndSettingsViewProps> = ({
  group,
  currentUser,
  transactions,
  onUpdateGroup,
  onToggleArchiveGroup,
  onLeaveGroup,
  onPermanentDeleteGroup,
  onToggleMuteGroup,
  onToggleBrowserNotifications,
  onOpenJoinInviteModal,
  onExportCsv,
  onExportJson,
  onImportJson,
  onCopySettlementSummary,
}) => {
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberPercent, setNewMemberPercent] = useState('');
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [shareLinkOrJson, setShareLinkOrJson] = useState('');
  const [importText, setImportText] = useState('');
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [copiedShareCode, setCopiedShareCode] = useState(false);

  // Permanent Delete Group Confirmation Modal State
  const [showDeleteConfirmModal, setShowDeleteConfirmModal] = useState(false);
  const [confirmGroupNameInput, setConfirmGroupNameInput] = useState('');
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);

  const isGroupCreator =
    group.creatorUserId === currentUser.userId ||
    group.members.find((m) => m.linkedUserId === currentUser.userId)?.isAdmin;

  const showNotice = (type: 'success' | 'error', text: string) => {
    setStatusMessage({ type, text });
    setTimeout(() => setStatusMessage(null), 4000);
  };

  const handleCopyInviteLink = async () => {
    const inviteText = `دعوت به گروه «${group.name}» در هم‌حساب\nکد دعوت: ${group.inviteCode}\nلینک اتصال: ${window.location.origin}/?invite=${group.inviteCode}`;
    try {
      await navigator.clipboard.writeText(inviteText);
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 2500);
    } catch {
      // Fallback
    }
  };

  const handleRegenerateInviteCode = () => {
    if (group.isArchived) return;
    const prefix = group.type === 'trip' ? 'TRIP' : 'HOME';
    const nextCode = generateInviteCode(prefix);
    onUpdateGroup(
      { ...group, inviteCode: nextCode },
      `کد دعوت قبلی گروه را باطل کرد و کد جدید «${nextCode}» ساخت.`
    );
    showNotice(
      'success',
      `کد دعوت قبلی باطل شد. کد دعوت جدید گروه: ${nextCode}`
    );
  };

  const handleAddMember = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemberName.trim() || group.isArchived) return;

    const newMember: Member = {
      id: `m-${Date.now()}`,
      name: newMemberName.trim(),
      linkedUserId: undefined,
      linkedUserTag: undefined,
      isAdmin: false,
      defaultPercentage: Number(newMemberPercent) || 0,
      defaultShares: 1,
    };

    const nextMembers = [...group.members, newMember];
    onUpdateGroup(
      { ...group, members: nextMembers },
      `عضو جدید «${newMember.name}» (آفلاین - در انتظار اتصال) را به گروه اضافه کرد.`
    );
    setNewMemberName('');
    setNewMemberPercent('');
    showNotice(
      'success',
      `«${newMember.name}» به عنوان عضو آفلاین اضافه شد. او می‌تواند با کد دعوت ${group.inviteCode} به جایگاه خود متصل شود.`
    );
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

  const handleUpdateMemberPercent = (memberId: string, pct: number) => {
    if (group.isArchived) return;
    const nextMembers = group.members.map((m) =>
      m.id === memberId ? { ...m, defaultPercentage: pct } : m
    );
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

  const activePercentageSum = group.members
    .filter((m) => !m.isArchived)
    .reduce((acc, m) => acc + (Number(m.defaultPercentage) || 0), 0);

  const isGroupMuted = currentUser.mutedGroupIds?.includes(group.id);

  return (
    <div className="space-y-6">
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

      {/* Invite Link & Group Isolation Banner */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-teal-600 dark:text-teal-400" />
              <span>لینک و کد دعوت اختصاصی گروه</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              این گروه کاملاً خصوصی است و فقط کاربرانی که با این کد دعوت عضو شوند به آن دسترسی دارند.
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenJoinInviteModal}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-stone-100 dark:bg-slate-800 hover:bg-stone-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 whitespace-nowrap"
          >
            <KeyRound className="w-3.5 h-3.5 text-teal-600" />
            <span>پیوستن به گروه دیگر با کد دعوت</span>
          </button>
        </div>

        <div className="p-4 rounded-xl bg-stone-50 dark:bg-slate-800/60 border border-stone-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              کد دعوت فعال گروه «{group.name}»:
            </div>
            <div
              className="text-lg sm:text-xl font-mono font-extrabold text-teal-700 dark:text-teal-400 tracking-wider"
              dir="ltr"
            >
              {group.inviteCode}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyInviteLink}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              {copiedInvite ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>لینک و کد دعوت کپی شد!</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  <span>کپی لینک و کد دعوت</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={Boolean(group.isArchived)}
              onClick={handleRegenerateInviteCode}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 hover:bg-rose-50 dark:hover:bg-rose-950/30 border border-stone-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-rose-600 disabled:opacity-40 flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>ساخت لینک جدید / باطل کردن قبلی</span>
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Column 1: Participants, Claiming Status (🟢 متصل vs ⚪ آفلاین) & Lifecycle Actions (7 cols) */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
            <div className="border-b border-stone-100 dark:border-slate-800 pb-4">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Users className="w-5 h-5 text-teal-600 dark:text-teal-400" />
                <span>اشتراک‌گذاری و اعضای گروه (وضعیت اتصال هویت)</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                اعضای جدید ابتدا به صورت «⚪ آفلاین» ثبت می‌شوند تا زمانی که با کد دعوت وارد شده و جایگاه خود را متصل («🟢 متصل + #تگ») کنند.
              </p>
            </div>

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
                const displayLabel = formatMemberDisplayName(
                  m,
                  group.members,
                  true
                );

                return (
                  <div
                    key={m.id}
                    className={`py-3.5 flex flex-wrap items-center justify-between gap-3 ${
                      m.isArchived ? 'opacity-60' : ''
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-sm text-slate-900 dark:text-slate-100">
                          {displayLabel}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        {isClaimed ? (
                          <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                            🟢 متصل (#{m.linkedUserTag || 'USER'})
                          </span>
                        ) : (
                          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                            ⚪ آفلاین (در انتظار اتصال)
                          </span>
                        )}
                        {isMe && (
                          <span className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                            · جایگاه شما
                          </span>
                        )}
                        {m.isAdmin && (
                          <span className="text-xs text-amber-700 dark:text-amber-400">
                            · مدیر گروه
                          </span>
                        )}
                        {m.isArchived && (
                          <span className="text-xs text-rose-600 dark:text-rose-400">
                            · بایگانی‌شده
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {hasTx
                          ? 'دارای سابقه تراکنش (فقط قابل بایگانی)'
                          : 'بدون تراکنش (قابل حذف)'}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {!m.isArchived && (
                        <div className="flex items-center gap-1 bg-stone-50 dark:bg-slate-800 px-2.5 py-1 rounded-xl border border-stone-200 dark:border-slate-700">
                          <span className="text-[11px] text-slate-500">
                            سهم پیش‌فرض:
                          </span>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            disabled={Boolean(group.isArchived)}
                            value={m.defaultPercentage ?? 0}
                            onChange={(e) =>
                              handleUpdateMemberPercent(
                                m.id,
                                Number(e.target.value)
                              )
                            }
                            className="w-12 text-xs font-bold tabular-nums text-center bg-transparent focus:outline-none"
                          />
                          <span className="text-xs text-slate-500">٪</span>
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={Boolean(group.isArchived)}
                        onClick={() => handleToggleAdmin(m.id)}
                        className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-stone-100 dark:bg-slate-800 text-xs text-slate-600 dark:text-slate-300 hover:bg-stone-200 disabled:opacity-40"
                      >
                        {m.isAdmin ? 'لغو مدیریت' : 'ارتقا به مدیر'}
                      </button>

                      <button
                        type="button"
                        disabled={Boolean(group.isArchived)}
                        onClick={() => handleRemoveOrArchiveMember(m)}
                        className={`min-h-[36px] px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1 transition-colors disabled:opacity-40 ${
                          m.isArchived
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                            : hasTx
                            ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                            : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {m.isArchived ? (
                          <>
                            <ArchiveRestore className="w-3.5 h-3.5" />
                            <span>فعال‌سازی</span>
                          </>
                        ) : hasTx ? (
                          <>
                            <Archive className="w-3.5 h-3.5" />
                            <span>بایگانی</span>
                          </>
                        ) : (
                          <>
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>حذف</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {Math.abs(activePercentageSum - 100) > 0.5 && (
              <div className="p-3 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300">
                توجه: مجموع درصدهای پیش‌فرض اعضای فعال فعلاً {activePercentageSum}٪ است (برای استفاده خودکار در حالت درصدی، مجموع را روی ۱۰۰٪ تنظیم کنید).
              </div>
            )}

            {!group.isArchived && (
              <form
                onSubmit={handleAddMember}
                className="pt-4 border-t border-stone-100 dark:border-slate-800 flex flex-wrap items-center gap-2"
              >
                <input
                  type="text"
                  value={newMemberName}
                  onChange={(e) => setNewMemberName(e.target.value)}
                  placeholder="افزودن نام عضو جدید (ابتدا به صورت ⚪ آفلاین)..."
                  className="flex-1 min-w-[200px] min-h-[42px] px-3.5 py-2 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-sm"
                />
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={newMemberPercent}
                  onChange={(e) => setNewMemberPercent(e.target.value)}
                  placeholder="درصد پیش‌فرض"
                  className="w-32 min-h-[42px] px-3 py-2 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-xs tabular-nums"
                />
                <button
                  type="submit"
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>افزودن عضو</span>
                </button>
              </form>
            )}
          </div>

          {/* Group Archive, Leave Group & Permanent Delete Card */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 p-5 sm:p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Archive className="w-5 h-5 text-amber-600 dark:text-amber-400" />
              <span>آرشیو، خروج یا حذف کامل گروه</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* 1. Archive / Unarchive Group */}
              <button
                type="button"
                onClick={() => onToggleArchiveGroup(group)}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 hover:bg-amber-100 dark:hover:bg-amber-900/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                {group.isArchived ? (
                  <>
                    <ArchiveRestore className="w-4 h-4" />
                    <span>خروج از آرشیو (فعال‌سازی)</span>
                  </>
                ) : (
                  <>
                    <Archive className="w-4 h-4" />
                    <span>آرشیو گروه (فقط‌خواندنی)</span>
                  </>
                )}
              </button>

              {/* 2. Leave Group (For non-creator members) */}
              <button
                type="button"
                disabled={group.creatorUserId === currentUser.userId}
                onClick={() => setShowLeaveConfirm(true)}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-stone-100 dark:bg-slate-800 hover:bg-stone-200 dark:hover:bg-slate-700 disabled:opacity-40 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                title={
                  group.creatorUserId === currentUser.userId
                    ? 'سازنده گروه نمی‌تواند از گروه خارج شود (می‌توانید گروه را آرشیو یا حذف کنید)'
                    : 'قطع اتصال حساب شما از این گروه با حفظ سوابق مالی'
                }
              >
                <LogOut className="w-4 h-4" />
                <span>خروج از گروه</span>
              </button>

              {/* 3. Permanent Delete Group (Creator only) */}
              <button
                type="button"
                disabled={!isGroupCreator}
                onClick={() => {
                  setConfirmGroupNameInput('');
                  setShowDeleteConfirmModal(true);
                }}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 border border-rose-200 dark:border-rose-800 disabled:opacity-40 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                title={
                  isGroupCreator
                    ? 'حذف دائمی کل گروه و تراکنش‌ها در دیتابیس'
                    : 'فقط سازنده گروه اجازه حذف دائمی گروه را دارد'
                }
              >
                <Trash2 className="w-4 h-4" />
                <span>حذف کامل گروه</span>
              </button>
            </div>

            {showLeaveConfirm && (
              <div className="p-4 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 space-y-3">
                <p className="text-xs text-slate-700 dark:text-slate-300">
                  آیا از خروج از گروه «{group.name}» اطمینان دارید؟ هویت شما از جایگاه عضو جدا می‌شود اما سوابق هزینه‌های قبلی گروه دست‌نخورده باقی می‌ماند.
                </p>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowLeaveConfirm(false)}
                    className="px-3 py-1.5 text-xs text-slate-500"
                  >
                    انصراف
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowLeaveConfirm(false);
                      onLeaveGroup(group);
                    }}
                    className="px-4 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold"
                  >
                    تایید خروج از گروه
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Column 2: Notifications Settings, Permissions & Export (5 cols) */}
        <div className="lg:col-span-5 space-y-6">
          {/* Group Notification & Browser Alert Controls */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 p-5 sm:p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Bell className="w-5 h-5 text-teal-600 dark:text-teal-400" />
              <span>تنظیمات اعلان‌ها و هشدار مرورگر</span>
            </h3>

            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-slate-800/50 border border-stone-200 dark:border-slate-700 flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    اعلان‌های این گروه («{group.name}»)
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    در صورت بی‌صدا کردن، فعالیت‌های این گروه برای شما اعلان ایجاد نمی‌کند.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onToggleMuteGroup(group.id)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-colors ${
                    isGroupMuted
                      ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                      : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  {isGroupMuted ? (
                    <>
                      <VolumeX className="w-3.5 h-3.5" />
                      <span>بی‌صدا شده</span>
                    </>
                  ) : (
                    <>
                      <Volume2 className="w-3.5 h-3.5" />
                      <span>اعلان فعال</span>
                    </>
                  )}
                </button>
              </div>

              <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-slate-800/50 border border-stone-200 dark:border-slate-700 flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    اعلان‌های آنی مرورگر (Web Notification API)
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    نمایش نوتیفیکیشن سیستم‌عامل هنگام تغییر هزینه‌ها
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await notificationService.requestBrowserPermission();
                    onToggleBrowserNotifications();
                  }}
                  className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0 transition-colors ${
                    currentUser.browserNotificationsEnabled
                      ? 'bg-teal-600 text-white'
                      : 'bg-stone-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {currentUser.browserNotificationsEnabled ? 'فعال' : 'غیرفعال'}
                </button>
              </div>
            </div>
          </div>

          {/* Group Permissions & Base Currency Card */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 p-5 sm:p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-teal-600 dark:text-teal-400" />
              <span>امنیت همکاری و سطح دسترسی گروه</span>
            </h3>

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={Boolean(group.isArchived)}
                onClick={() => handleChangePermissionMode('open')}
                className={`w-full p-3.5 rounded-xl border text-right flex items-start gap-3 transition-all ${
                  group.permissionMode === 'open'
                    ? 'border-teal-600 bg-teal-50/40 dark:bg-teal-950/30 dark:border-teal-500'
                    : 'border-stone-200 dark:border-slate-800'
                }`}
              >
                <Unlock className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    همه اعضا می‌توانند اضافه و ویرایش کنند
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    سبک باز Tricount — مناسب سفرهای دوستانه با اعتماد کامل.
                  </div>
                </div>
              </button>

              <button
                type="button"
                disabled={Boolean(group.isArchived)}
                onClick={() => handleChangePermissionMode('restricted')}
                className={`w-full p-3.5 rounded-xl border text-right flex items-start gap-3 transition-all ${
                  group.permissionMode === 'restricted'
                    ? 'border-teal-600 bg-teal-50/40 dark:bg-teal-950/30 dark:border-teal-500'
                    : 'border-stone-200 dark:border-slate-800'
                }`}
              >
                <Lock className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    فقط ثبت‌کننده هزینه یا مدیر گروه اجازه ویرایش/حذف دارد
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    جلوگیری از تغییر ناخواسته هزینه‌ها توسط سایر اعضا.
                  </div>
                </div>
              </button>
            </div>

            <div className="pt-2 border-t border-stone-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                ارز پایه محاسبات گروه:
              </span>
              <select
                disabled={Boolean(group.isArchived)}
                value={group.baseCurrency}
                onChange={(e) =>
                  onUpdateGroup({
                    ...group,
                    baseCurrency: e.target.value as CurrencyCode,
                  })
                }
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-xs font-bold"
              >
                {Object.values(CURRENCIES).map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.nameFa} ({c.code})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Share, CSV Export & JSON Sync Card */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 p-5 sm:p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              اشتراک‌گذاری، خروجی اکسل (CSV) و پشتیبان‌گیری
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={async () => {
                  await onCopySettlementSummary();
                  setCopiedSummary(true);
                  setTimeout(() => setCopiedSummary(false), 2500);
                }}
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                {copiedSummary ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>متن تلگرام/واتساپ کپی شد</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>کپی خلاصه تسویه (تلگرام)</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onExportCsv}
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-stone-100 dark:bg-slate-800 hover:bg-stone-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>دانلود خروجی اکسل (CSV)</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleGenerateBackupAndLink}
                className="min-h-[40px] px-3 py-2 rounded-xl bg-stone-100 dark:bg-slate-800 hover:bg-stone-200 text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                {copiedShareCode ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span>کد JSON گروه کپی شد!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>کپی کد همگام‌سازی JSON</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleDownloadJsonFile}
                className="min-h-[40px] px-3 py-2 rounded-xl bg-stone-100 dark:bg-slate-800 hover:bg-stone-200 text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>دانلود فایل پشتیبان JSON</span>
              </button>
            </div>

            {shareLinkOrJson && (
              <textarea
                readOnly
                rows={3}
                value={shareLinkOrJson}
                className="w-full p-2.5 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-[11px] font-mono text-left"
                dir="ltr"
              />
            )}

            <div className="pt-3 border-t border-stone-100 dark:border-slate-800 space-y-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                ورود / بازیابی گروه از کد JSON
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  placeholder="کد JSON گروه را اینجا جای‌گذاری کنید..."
                  className="flex-1 min-h-[40px] px-3 py-1.5 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-xs"
                />
                <button
                  type="button"
                  onClick={handleRunImport}
                  className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold flex items-center gap-1 shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>بازیابی</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Permanent Delete Confirmation Modal (Requires typing exact group name) */}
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
              با حذف کامل گروه <strong>«{group.name}»</strong>، تمامی هزینه‌ها، تسویه‌ها، تاریخچه تغییرات و اعلان‌های مرتبط با این گروه از دیتابیس حذف خواهند شد. برای تایید، نام دقیق گروه را در کادر زیر بنویسید:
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
                حذف دائمی گروه و تمام داده‌ها
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
