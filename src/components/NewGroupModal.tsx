import React, { useEffect, useState } from 'react';
import { AlertCircle, Compass, Home, Plus, Trash2, X } from 'lucide-react';
import {
  CurrencyCode,
  Group,
  GroupType,
  Member,
  PermissionMode,
  UserProfile,
} from '../types';
import { CURRENCIES, generateInviteCode } from '../utils/formatters';

interface NewGroupModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: UserProfile;
  onCreateGroup: (newGroup: Group) => Promise<void> | void;
}

export const NewGroupModal: React.FC<NewGroupModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  onCreateGroup,
}) => {
  const [groupType, setGroupType] = useState<GroupType>('trip');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [baseCurrency, setBaseCurrency] = useState<CurrencyCode>('IRT');
  const [permissionMode, setPermissionMode] = useState<PermissionMode>('open');
  const [members, setMembers] = useState<
    { id: string; name: string; defaultPercentage: number; isCreator?: boolean }[]
  >([]);
  const [newMemberName, setNewMemberName] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setName('');
    setDescription('');
    setGroupType('trip');
    setBaseCurrency('IRT');
    setPermissionMode('open');
    setNewMemberName('');
    setFormError(null);
    setIsSubmitting(false);
    setMembers([
      {
        id: 'm-creator',
        name: currentUser.displayName || 'من',
        defaultPercentage: 50,
        isCreator: true,
      },
      {
        id: 'm-2',
        name: '',
        defaultPercentage: 50,
        isCreator: false,
      },
    ]);
  }, [isOpen, currentUser]);

  if (!isOpen) return null;

  const recalculateEqualPercentages = (
    list: { id: string; name: string; defaultPercentage: number; isCreator?: boolean }[],
    type: GroupType = groupType
  ) => {
    if (list.length === 0) return list;
    if (type === 'household' && list.length === 2) {
      return [
        { ...list[0], defaultPercentage: 60 },
        { ...list[1], defaultPercentage: 40 },
      ];
    }
    const eq = Math.round(100 / list.length);
    return list.map((m, idx) => ({
      ...m,
      defaultPercentage:
        idx === list.length - 1 ? 100 - eq * (list.length - 1) : eq,
    }));
  };

  const handleSelectTemplate = (type: GroupType) => {
    setGroupType(type);
    setFormError(null);
    setMembers((prev) => recalculateEqualPercentages(prev, type));
  };

  const handleAddMember = () => {
    const trimmed = newMemberName.trim();
    if (!trimmed) return;
    setFormError(null);

    // If the second default slot is still empty, fill it instead of creating an extra empty row
    const emptySlotIndex = members.findIndex(
      (m, idx) => idx > 0 && !m.name.trim()
    );
    if (emptySlotIndex !== -1) {
      const updated = members.map((m, idx) =>
        idx === emptySlotIndex ? { ...m, name: trimmed } : m
      );
      setMembers(recalculateEqualPercentages(updated));
      setNewMemberName('');
      return;
    }

    const nextList = [
      ...members,
      {
        id: `m-${Date.now()}-${members.length}`,
        name: trimmed,
        defaultPercentage: 0,
        isCreator: false,
      },
    ];
    setMembers(recalculateEqualPercentages(nextList));
    setNewMemberName('');
  };

  const handleRemoveMember = (id: string) => {
    if (members.length <= 1) return;
    const nextList = members.filter((m) => m.id !== id);
    setMembers(recalculateEqualPercentages(nextList));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedGroupName = name.trim();
    if (!trimmedGroupName) {
      setFormError('لطفاً نام گروه را وارد کنید.');
      return;
    }

    // Collect all valid participant rows, and also include `newMemberName` if the user typed a name without clicking "+ افزودن عضو"
    const workingList = [...members];
    if (newMemberName.trim()) {
      const pendingName = newMemberName.trim();
      const emptyIdx = workingList.findIndex(
        (m, idx) => idx > 0 && !m.name.trim()
      );
      if (emptyIdx !== -1) {
        workingList[emptyIdx] = { ...workingList[emptyIdx], name: pendingName };
      } else {
        workingList.push({
          id: `m-${Date.now()}-pending`,
          name: pendingName,
          defaultPercentage: 0,
          isCreator: false,
        });
      }
    }

    // Keep creator (index 0) plus any non-empty participant names
    const nonEmptyMembers = workingList.filter(
      (m, idx) => idx === 0 || m.name.trim().length > 0
    );

    if (groupType === 'household' && nonEmptyMembers.length > 1) {
      const sumPct = nonEmptyMembers.reduce(
        (acc, m) => acc + (Number(m.defaultPercentage) || 0),
        0
      );
      if (Math.abs(sumPct - 100) > 0.5) {
        setFormError(
          `مجموع درصدهای پیش‌فرض اعضا باید ۱۰۰٪ باشد (مجموع فعلی: ${sumPct}٪).`
        );
        return;
      }
    }

    const eqDefault = Math.round(100 / Math.max(1, nonEmptyMembers.length));
    const nowTs = Date.now();
    const nowIso = new Date().toISOString();
    const cleanMembers: Member[] = nonEmptyMembers.map((m, i) => ({
      id: `m-${nowTs}-${i}`,
      name:
        i === 0
          ? m.name.trim() || currentUser.displayName || 'سازنده گروه'
          : m.name.trim(),
      linkedUserId: i === 0 ? currentUser.userId : undefined,
      linkedUserTag: i === 0 ? currentUser.tag : undefined,
      avatarColor: i === 0 ? currentUser.avatarColor : undefined,
      isAdmin: i === 0,
      defaultPercentage:
        nonEmptyMembers.length === 1
          ? 100
          : Number(m.defaultPercentage) || eqDefault,
      defaultShares: 1,
      joinedAt: i === 0 ? nowIso : undefined,
    }));

    const prefix = groupType === 'trip' ? 'TRIP' : 'HOME';
    const groupId = `grp-${nowTs}`;
    const newGroup: Group = {
      id: groupId,
      inviteCode: generateInviteCode(prefix),
      name: trimmedGroupName,
      description: description.trim() || undefined,
      type: groupType,
      baseCurrency,
      permissionMode,
      defaultSplitMethod: groupType === 'household' ? 'percentage' : 'equal',
      creatorUserId: currentUser.userId,
      isArchived: false,
      createdAt: nowIso,
      activeMemberId: cleanMembers[0].id,
      members: cleanMembers,
    };

    try {
      setIsSubmitting(true);
      await onCreateGroup(newGroup);
      onClose();
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'خطا در ساخت گروه جدید. لطفاً دوباره تلاش کنید.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200 dark:border-slate-800">
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            ساخت گروه جدید
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-stone-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          noValidate
          className="p-5 space-y-5 overflow-y-auto"
        >
          {formError && (
            <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* Template Selection */}
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
              انتخاب الگوی گروه
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => handleSelectTemplate('trip')}
                className={`p-4 rounded-2xl border text-right transition-all ${
                  groupType === 'trip'
                    ? 'border-teal-600 bg-teal-50/50 dark:bg-teal-950/30 dark:border-teal-500'
                    : 'border-stone-200 dark:border-slate-800 hover:bg-stone-50 dark:hover:bg-slate-800/50'
                }`}
              >
                <div className="flex items-center gap-2.5 mb-1.5">
                  <Compass className="w-5 h-5 text-teal-600 dark:text-teal-400 shrink-0" />
                  <span className="font-bold text-sm text-slate-900 dark:text-slate-100">
                    سفر و دورهمی
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  مناسب سفر با دوستان، ثبت سریع هزینه‌های چندارزی و ساده‌سازی بدهی‌ها.
                </p>
              </button>

              <button
                type="button"
                onClick={() => handleSelectTemplate('household')}
                className={`p-4 rounded-2xl border text-right transition-all ${
                  groupType === 'household'
                    ? 'border-teal-600 bg-teal-50/50 dark:bg-teal-950/30 dark:border-teal-500'
                    : 'border-stone-200 dark:border-slate-800 hover:bg-stone-50 dark:hover:bg-slate-800/50'
                }`}
              >
                <div className="flex items-center gap-2.5 mb-1.5">
                  <Home className="w-5 h-5 text-teal-600 dark:text-teal-400 shrink-0" />
                  <span className="font-bold text-sm text-slate-900 dark:text-slate-100">
                    هزینه‌های خانه / زوج
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  دارای نسبت پیش‌فرض تقسیم (مثلاً ۶۰٪ / ۴۰٪)، قبوض ماهانه تکراری و گزارش مخارج.
                </p>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                نام گروه
              </label>
              <input
                type="text"
                autoFocus
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder={
                  groupType === 'trip'
                    ? 'مثلاً: سفر کیش، کمپینگ کویر...'
                    : 'مثلاً: خانه ما، هزینه‌های آپارتمان...'
                }
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                ارز پایه گروه
              </label>
              <select
                value={baseCurrency}
                onChange={(e) => setBaseCurrency(e.target.value as CurrencyCode)}
                className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-sm"
              >
                {Object.values(CURRENCIES).map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.nameFa} ({c.code})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              سطح دسترسی ویرایش و حذف هزینه‌ها
            </label>
            <select
              value={permissionMode}
              onChange={(e) =>
                setPermissionMode(e.target.value as PermissionMode)
              }
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-sm"
            >
              <option value="open">
                دسترسی آزاد (همه اعضا می‌توانند اضافه و ویرایش کنند)
              </option>
              <option value="restricted">
                فقط ثبت‌کننده هزینه یا مدیر گروه اجازه ویرایش/حذف دارد (ایمن)
              </option>
            </select>
          </div>

          {/* Initial Members & Claiming Status Info */}
          <div className="space-y-3">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              اعضای گروه (شما به صورت «🟢 متصل» و سایرین تا زمان ورود کد دعوت «⚪ آفلاین» خواهند بود)
            </label>

            <div className="space-y-2">
              {members.map((m, idx) => (
                <div key={m.id} className="flex items-center gap-2">
                  <div className="flex-1 flex items-center gap-2 min-h-[42px] px-3 py-1.5 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700">
                    <input
                      type="text"
                      disabled={idx === 0}
                      value={m.name}
                      onChange={(e) => {
                        const val = e.target.value;
                        setMembers((prev) =>
                          prev.map((item) =>
                            item.id === m.id ? { ...item, name: val } : item
                          )
                        );
                      }}
                      placeholder={
                        idx === 0
                          ? currentUser.displayName
                          : `نام هم‌گروهی ${idx + 1} (اختیاری - مثلاً: ترانه، علی)`
                      }
                      className="flex-1 bg-transparent text-sm focus:outline-none"
                    />
                    <span className="text-[11px] text-slate-500 shrink-0">
                      {idx === 0 ? '🟢 متصل (مدیر)' : '⚪ آفلاین'}
                    </span>
                  </div>

                  {groupType === 'household' && (
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        value={m.defaultPercentage}
                        onChange={(e) => {
                          const pct = Number(e.target.value);
                          setMembers((prev) =>
                            prev.map((item) =>
                              item.id === m.id
                                ? { ...item, defaultPercentage: pct }
                                : item
                            )
                          );
                        }}
                        className="w-20 min-h-[42px] px-2.5 py-2 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-sm font-bold tabular-nums text-center"
                      />
                      <span className="text-xs text-slate-500">٪</span>
                    </div>
                  )}

                  {idx > 0 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveMember(m.id)}
                      className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                      title="حذف ردیف"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                type="text"
                value={newMemberName}
                onChange={(e) => setNewMemberName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddMember();
                  }
                }}
                placeholder="افزودن عضو دیگر (مثلاً: ترانه، مسعود)..."
                className="flex-1 min-h-[42px] px-3 py-2 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-sm"
              />
              <button
                type="button"
                onClick={handleAddMember}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-stone-100 dark:bg-slate-800 hover:bg-stone-200 dark:hover:bg-slate-700 text-xs font-semibold flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>افزودن عضو</span>
              </button>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-stone-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-5 py-2.5 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="min-h-[44px] px-6 py-2.5 rounded-xl text-sm font-semibold bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white transition-colors shadow-xs"
            >
              {isSubmitting
                ? 'در حال ایجاد گروه...'
                : 'ایجاد گروه و دریافت کد دعوت'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
