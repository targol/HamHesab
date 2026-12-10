import React, { useEffect, useState } from 'react';
import { AlertCircle, X } from 'lucide-react';
import { CurrencyCode, Group, Member, UserProfile } from '../types';
import {
  generateInviteCode,
  getDefaultGroupCategories,
} from '../utils/formatters';
import { CurrencySelect } from './CurrencySelect';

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
  const [name, setName] = useState('');
  const [baseCurrency, setBaseCurrency] = useState<CurrencyCode>('IRT');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setName('');
    setBaseCurrency('IRT');
    setFormError(null);
    setIsSubmitting(false);
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedGroupName = name.trim();
    if (!trimmedGroupName) {
      setFormError('لطفاً نام گروه را وارد کنید.');
      return;
    }

    const nowTs = Date.now();
    const nowIso = new Date().toISOString();
    const groupId = `grp-${nowTs}`;

    const creatorMember: Member = {
      id: `m-${nowTs}-0`,
      name: currentUser.displayName || 'سازنده گروه',
      linkedUserId: currentUser.userId,
      linkedUserTag: currentUser.tag,
      avatarColor: currentUser.avatarColor,
      isAdmin: true,
      defaultPercentage: 100,
      defaultShares: 1,
      joinedAt: nowIso,
    };

    // Silently default type to 'trip' to preserve Cloudflare D1 CHECK (type IN ('trip', 'household'))
    const newGroup: Group = {
      id: groupId,
      inviteCode: generateInviteCode('HAM'),
      name: trimmedGroupName,
      type: 'trip',
      baseCurrency,
      permissionMode: 'open',
      defaultSplitMethod: 'shares',
      creatorUserId: currentUser.userId,
      isArchived: false,
      createdAt: nowIso,
      activeMemberId: creatorMember.id,
      members: [creatorMember],
      customCategories: getDefaultGroupCategories(groupId),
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
        className="w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1.5 bg-stone-300 dark:bg-slate-700 rounded-full mx-auto mt-3 sm:hidden" />

        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-100 dark:border-slate-800">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
            ساخت گروه جدید
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 flex items-center justify-center rounded-xl text-slate-500 hover:bg-stone-100 dark:hover:bg-slate-800"
            aria-label="بستن"
            title="بستن"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-5 space-y-5">
          {formError && (
            <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* Group Name */}
          <div>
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
              placeholder="مثلاً: سفر کیش، هزینه‌های خانه، دورهمی..."
              className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          {/* Base Currency (with "+ افزودن ارز جدید") */}
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              ارز پایه گروه
            </label>
            <CurrencySelect
              value={baseCurrency}
              onChange={setBaseCurrency}
              ariaLabel="ارز پایه گروه"
              selectClassName="w-full min-h-[46px] px-3 py-2.5 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            پس از ساخت گروه، کد و لینک دعوت در تنظیمات گروه در اختیار شماست؛ دوستانتان با وارد کردن کد دعوت، مستقیماً با نام خودشان به گروه اضافه می‌شوند.
          </p>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-stone-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="min-h-[44px] px-6 py-2.5 rounded-xl text-sm font-semibold bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white transition-colors"
            >
              {isSubmitting ? 'در حال ثبت...' : 'ثبت'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
