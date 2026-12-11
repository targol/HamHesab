import React, { useEffect, useState } from 'react';
import { CheckCircle2, KeyRound, UserPlus, Users, X } from 'lucide-react';
import { Group, UserProfile } from '../types';
import { storageService } from '../services/storageService';
import {
  decodeGroupInviteToken,
  getDefaultGroupCategories,
  parseInviteInput,
} from '../utils/formatters';

interface JoinGroupByInviteModalProps {
  isOpen: boolean;
  initialInviteCode?: string;
  initialGroupToken?: string;
  onClose: () => void;
  currentUser: UserProfile;
  allGroups: Group[];
  onClaimOrJoinGroup: (
    group: Group,
    mode: 'claim_existing' | 'join_as_new',
    targetParticipantId?: string
  ) => void;
}

export const JoinGroupByInviteModal: React.FC<JoinGroupByInviteModalProps> = ({
  isOpen,
  initialInviteCode = '',
  initialGroupToken = '',
  onClose,
  currentUser,
  allGroups,
  onClaimOrJoinGroup,
}) => {
  const [inviteCodeInput, setInviteCodeInput] = useState(initialInviteCode);
  const [matchedGroup, setMatchedGroup] = useState<Group | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [claimOfflineSlotId, setClaimOfflineSlotId] = useState<string>('');

  useEffect(() => {
    if (!isOpen) return;
    setErrorText(null);
    setClaimOfflineSlotId('');
    if (initialInviteCode) {
      setInviteCodeInput(initialInviteCode);
      lookupGroup(initialInviteCode, initialGroupToken);
    } else {
      setInviteCodeInput('');
      setMatchedGroup(null);
    }
  }, [isOpen, initialInviteCode, initialGroupToken]);

  if (!isOpen) return null;

  const normalizeCodeForMatch = (code: string): string =>
    code.replace(/[^A-Z0-9]/gi, '').toUpperCase();

  const lookupGroup = async (
    rawInputStr: string,
    explicitToken?: string
  ): Promise<Group | null> => {
    const { inviteCode: code, embeddedGroupToken: groupToken } =
      parseInviteInput(rawInputStr);
    if (!code) return null;

    setIsSearching(true);
    setErrorText(null);

    const normalizedTarget = normalizeCodeForMatch(code);
    const localFound = allGroups.find(
      (g) => normalizeCodeForMatch(g.inviteCode) === normalizedTarget
    );

    let group =
      localFound || (await storageService.lookupGroupByInviteCode(code));

    if (!group) {
      const fallback = decodeGroupInviteToken(explicitToken || groupToken);
      if (fallback) {
        group = fallback;
      }
    }

    setMatchedGroup(group);
    setIsSearching(false);

    if (!group) {
      setErrorText(
        `گروهی با کد دعوت «${code}» یافت نشد. در صورتی که سازنده گروه آن را در دستگاه دیگری ساخته، از او بخواهید «لینک مستقیم دعوت» را از بخش تنظیمات گروه کپی و برایتان ارسال کند.`
      );
    }
    return group;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const { inviteCode: code, embeddedGroupToken: groupToken } =
      parseInviteInput(inviteCodeInput);
    if (!code) return;

    let targetGroup = matchedGroup;
    if (
      !targetGroup ||
      normalizeCodeForMatch(targetGroup.inviteCode) !==
        normalizeCodeForMatch(code)
    ) {
      targetGroup = await lookupGroup(
        inviteCodeInput,
        groupToken || initialGroupToken
      );
    }
    if (!targetGroup) return;

    const alreadyMemberSlot = targetGroup.members.find(
      (m) => m.linkedUserId === currentUser.userId
    );
    if (alreadyMemberSlot) {
      onClaimOrJoinGroup(
        targetGroup,
        'claim_existing',
        alreadyMemberSlot.id
      );
      onClose();
      return;
    }

    if (claimOfflineSlotId) {
      onClaimOrJoinGroup(targetGroup, 'claim_existing', claimOfflineSlotId);
    } else {
      // Frictionless default: immediately add the user with their own displayName & userId
      onClaimOrJoinGroup(targetGroup, 'join_as_new');
    }

    setInviteCodeInput('');
    onClose();
  };

  const alreadyMemberSlot = matchedGroup?.members.find(
    (m) => m.linkedUserId === currentUser.userId
  );

  const unclaimedSlots =
    matchedGroup?.members.filter((m) => !m.linkedUserId && !m.isArchived) || [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1.5 bg-stone-300 dark:bg-slate-700 rounded-full mx-auto mt-3 sm:hidden" />

        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-100 dark:border-slate-800">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-teal-600 dark:text-teal-400" />
            <span>ورود به گروه با کد یا لینک دعوت</span>
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-stone-100 dark:hover:bg-slate-800"
            aria-label="بستن"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-5">
          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              کد دعوت (مثلاً H050920-7K3) یا لینک دعوت را وارد کنید
            </label>
            <input
              type="text"
              autoFocus
              value={inviteCodeInput}
              onChange={(e) => {
                const rawVal = e.target.value;
                setInviteCodeInput(rawVal);
                setErrorText(null);
                const { inviteCode: code } = parseInviteInput(rawVal);
                if (
                  matchedGroup &&
                  normalizeCodeForMatch(matchedGroup.inviteCode) !==
                    normalizeCodeForMatch(code)
                ) {
                  setMatchedGroup(null);
                }
              }}
              placeholder="H050920-7K3 یا لینک دعوت..."
              dir="ltr"
              className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-sm sm:text-base font-mono font-bold text-center text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          {errorText && (
            <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 leading-relaxed">
              {errorText}
            </div>
          )}

          {matchedGroup && (
            <div className="p-4 rounded-2xl bg-stone-50 dark:bg-slate-800/60 border border-stone-200 dark:border-slate-700 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                    {matchedGroup.name}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {matchedGroup.members.length} عضو · ارز پایه:{' '}
                    {matchedGroup.baseCurrency}
                  </div>
                </div>
                <Users className="w-5 h-5 text-teal-600 dark:text-teal-400" />
              </div>

              {alreadyMemberSlot ? (
                <div className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>شما قبلاً عضو این گروه هستید.</span>
                </div>
              ) : (
                <div className="space-y-2.5 pt-1 border-t border-stone-200/70 dark:border-slate-700">
                  <div className="text-xs text-teal-800 dark:text-teal-300 font-semibold flex items-center gap-1.5">
                    <UserPlus className="w-4 h-4 shrink-0" />
                    <span>
                      شما با نام «{currentUser.displayName}» به گروه اضافه خواهید شد.
                    </span>
                  </div>

                  {unclaimedSlots.length > 0 && (
                    <div className="pt-1">
                      <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                        یا در صورت تمایل، جایگزین یکی از اعضای دستی قبلی شوید (اختیاری):
                      </label>
                      <select
                        value={claimOfflineSlotId}
                        onChange={(e) => setClaimOfflineSlotId(e.target.value)}
                        className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-xs"
                      >
                        <option value="">
                          ورود مستقیم به عنوان عضو جدید ({currentUser.displayName})
                        </option>
                        {unclaimedSlots.map((slot) => (
                          <option key={slot.id} value={slot.id}>
                            من همان «{slot.name}» هستم
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {!matchedGroup && (
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              با وارد کردن کد دعوت یا چسباندن لینک دعوت، به صورت خودکار با نام پروفایل خودتان («
              {currentUser.displayName}») به اعضای گروه اضافه می‌شوید.
            </p>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-stone-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={!inviteCodeInput.trim() || isSearching}
              className="min-h-[44px] px-6 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white text-xs sm:text-sm font-semibold transition-colors"
            >
              {isSearching
                ? 'در حال بررسی...'
                : alreadyMemberSlot
                ? 'ورود به گروه'
                : 'پیوستن به گروه'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
