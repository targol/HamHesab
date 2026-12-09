import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  Link2,
  Search,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { Group, UserProfile } from '../types';
import { storageService } from '../services/storageService';

interface JoinGroupByInviteModalProps {
  isOpen: boolean;
  initialInviteCode?: string;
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
  onClose,
  currentUser,
  allGroups,
  onClaimOrJoinGroup,
}) => {
  const [inviteCodeInput, setInviteCodeInput] = useState(initialInviteCode);
  const [matchedGroup, setMatchedGroup] = useState<Group | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [searchedOnce, setSearchedOnce] = useState(false);
  const [selectedSlotId, setSelectedSlotId] = useState<string>('');
  const [joinMode, setJoinMode] = useState<'claim_existing' | 'join_as_new'>(
    'claim_existing'
  );

  useEffect(() => {
    if (!isOpen) return;
    if (initialInviteCode) {
      setInviteCodeInput(initialInviteCode);
      handleLookupCode(initialInviteCode);
    } else {
      setInviteCodeInput('');
      setMatchedGroup(null);
      setSearchedOnce(false);
    }
  }, [isOpen, initialInviteCode]);

  if (!isOpen) return null;

  const handleLookupCode = async (codeToSearch?: string) => {
    const raw = (codeToSearch ?? inviteCodeInput).trim().toUpperCase();
    if (!raw) return;

    setIsSearching(true);
    setSearchedOnce(true);

    // First check local visible/cached groups, then query Cloudflare D1 via storageService
    const localFound = allGroups.find(
      (g) => g.inviteCode.toUpperCase() === raw
    );
    const group =
      localFound || (await storageService.lookupGroupByInviteCode(raw));

    setMatchedGroup(group);
    setIsSearching(false);

    if (group) {
      const firstUnclaimed = group.members.find(
        (m) => !m.linkedUserId && !m.isArchived
      );
      setSelectedSlotId(firstUnclaimed?.id || '');
      setJoinMode(firstUnclaimed ? 'claim_existing' : 'join_as_new');
    }
  };

  const alreadyMemberSlot = matchedGroup?.members.find(
    (m) => m.linkedUserId === currentUser.userId
  );

  const unclaimedSlots =
    matchedGroup?.members.filter((m) => !m.linkedUserId && !m.isArchived) || [];

  const handleConfirmJoin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!matchedGroup) return;

    if (alreadyMemberSlot) {
      onClaimOrJoinGroup(
        matchedGroup,
        'claim_existing',
        alreadyMemberSlot.id
      );
      onClose();
      return;
    }

    if (joinMode === 'claim_existing') {
      const slotToClaim = selectedSlotId || unclaimedSlots[0]?.id;
      if (!slotToClaim) return;
      onClaimOrJoinGroup(matchedGroup, 'claim_existing', slotToClaim);
    } else {
      onClaimOrJoinGroup(matchedGroup, 'join_as_new');
    }
    setInviteCodeInput('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-0 sm:p-4">
      <div
        className="w-full max-w-lg rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200 dark:border-slate-800">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-teal-600 dark:text-teal-400" />
            <span>پیوستن به گروه با کد دعوت</span>
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-stone-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleConfirmJoin} className="p-5 space-y-5">
          {/* Active User Banner */}
          <div className="p-3 rounded-xl bg-stone-50 dark:bg-slate-800/60 border border-stone-200 dark:border-slate-700 flex items-center justify-between text-xs">
            <span className="text-slate-500 dark:text-slate-400">
              هویت شما هنگام اتصال:
            </span>
            <span className="font-bold text-slate-900 dark:text-slate-100">
              {currentUser.displayName}{' '}
              <span
                className="font-mono text-teal-700 dark:text-teal-400"
                dir="ltr"
              >
                #{currentUser.tag}
              </span>
            </span>
          </div>

          {/* Invite Code Input + Lookup Button */}
          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              کد دعوت دریافتی از مدیر یا دوستان را وارد کنید
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={inviteCodeInput}
                onChange={(e) => {
                  setInviteCodeInput(e.target.value);
                  setSearchedOnce(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleLookupCode();
                  }
                }}
                placeholder="مثلاً: TRIP-4829"
                dir="ltr"
                className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-sm font-mono font-bold text-center uppercase tracking-wider text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
              <button
                type="button"
                onClick={() => handleLookupCode()}
                disabled={!inviteCodeInput.trim() || isSearching}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold flex items-center gap-1.5 shrink-0 disabled:opacity-40"
              >
                <Search className="w-4 h-4" />
                <span>{isSearching ? 'در حال بررسی...' : 'بررسی کد'}</span>
              </button>
            </div>
          </div>

          {searchedOnce && !isSearching && !matchedGroup && (
            <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
              گروهی با کد دعوت «{inviteCodeInput.trim().toUpperCase()}» یافت نشد. لطفاً صحت کد را بررسی کنید.
            </div>
          )}

          {matchedGroup && (
            <div className="p-4 rounded-2xl bg-teal-50/50 dark:bg-teal-950/20 border border-teal-200/80 dark:border-teal-800/70 space-y-4">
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
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    شما قبلاً با جایگاه «{alreadyMemberSlot.name}» در این گروه عضو هستید.
                  </span>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    انتخاب نحوه اتصال به گروه:
                  </div>

                  {/* Option 1: Claim an existing Unclaimed/Offline slot */}
                  {unclaimedSlots.length > 0 && (
                    <div
                      onClick={() => setJoinMode('claim_existing')}
                      className={`p-3.5 rounded-xl border cursor-pointer transition-all space-y-2.5 ${
                        joinMode === 'claim_existing'
                          ? 'border-teal-600 bg-white dark:bg-slate-900 shadow-xs'
                          : 'border-stone-200 dark:border-slate-800 opacity-75'
                      }`}
                    >
                      <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100">
                        <UserCheck className="w-4 h-4 text-teal-600" />
                        <span>انتخاب نام از لیست اعضای آفلاین گروه («من این شخص هستم»)</span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {unclaimedSlots.map((slot) => {
                          const isSelected =
                            (selectedSlotId || unclaimedSlots[0]?.id) ===
                            slot.id;
                          return (
                            <button
                              key={slot.id}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setJoinMode('claim_existing');
                                setSelectedSlotId(slot.id);
                              }}
                              className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-right text-xs font-semibold flex items-center justify-between transition-colors ${
                                isSelected && joinMode === 'claim_existing'
                                  ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-200'
                                  : 'border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              <span>من «{slot.name}» هستم</span>
                              <span className="text-[10px] text-slate-400">
                                ⚪ آفلاین
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Option 2: Join as a brand new member */}
                  <div
                    onClick={() => setJoinMode('join_as_new')}
                    className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                      joinMode === 'join_as_new'
                        ? 'border-teal-600 bg-white dark:bg-slate-900 shadow-xs'
                        : 'border-stone-200 dark:border-slate-800 opacity-75'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100">
                      <UserPlus className="w-4 h-4 text-teal-600" />
                      <span>
                        پیوستن به عنوان عضو جدید با نام «{currentUser.displayName} #
                        {currentUser.tag}»
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      یک جایگاه جدید با نام و تگ شما به لیست اعضای این گروه اضافه می‌شود.
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-stone-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-4 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={!matchedGroup}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white text-xs sm:text-sm font-semibold flex items-center gap-1.5"
            >
              <Link2 className="w-4 h-4" />
              <span>
                {alreadyMemberSlot
                  ? 'ورود به گروه'
                  : 'اتصال هویت و پیوستن به گروه'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
