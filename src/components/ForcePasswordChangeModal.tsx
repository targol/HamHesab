import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import { UserProfile } from '../types';
import { storageService } from '../services/storageService';

interface ForcePasswordChangeModalProps {
  isOpen: boolean;
  currentUser: UserProfile | null;
  onCompleted: (updatedUser: UserProfile) => void;
  onSignOut: () => void;
}

export const ForcePasswordChangeModal: React.FC<
  ForcePasswordChangeModalProps
> = ({ isOpen, currentUser, onCompleted, onSignOut }) => {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState('');

  const [newRecoveryCode, setNewRecoveryCode] = useState('');
  const [completedUser, setCompletedUser] = useState<UserProfile | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setShowCurrent(false);
      setShowNew(false);
      setIsBusy(false);
      setError('');
      setNewRecoveryCode('');
      setCompletedUser(null);
      setCopied(false);
    }
  }, [isOpen]);

  if (!isOpen || !currentUser) return null;

  const identifier = currentUser.loginIdentifier || '';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!identifier) {
      setError('شناسه ورود حساب مشخص نیست؛ لطفاً دوباره وارد شوید.');
      return;
    }
    if (!currentPassword) {
      setError('لطفاً رمز عبور موقت فعلی را وارد کنید.');
      return;
    }
    if (newPassword.length < 6) {
      setError('رمز عبور جدید باید حداقل ۶ کاراکتر باشد.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('رمز عبور جدید و تکرار آن یکسان نیستند.');
      return;
    }
    if (newPassword === currentPassword) {
      setError('رمز عبور جدید باید با رمز موقت فعلی متفاوت باشد.');
      return;
    }

    setIsBusy(true);
    const res = await storageService.setUserCredentials(
      currentUser,
      identifier,
      newPassword,
      currentPassword
    );
    setIsBusy(false);

    if (res.ok && res.mode === 'd1' && res.data?.loginIdentifier) {
      const updated: UserProfile = {
        ...currentUser,
        loginIdentifier: res.data.loginIdentifier,
        mustChangePassword: false,
      };
      if (res.data.recoveryCode) {
        setNewRecoveryCode(res.data.recoveryCode);
        setCompletedUser(updated);
      } else {
        onCompleted(updated);
      }
    } else if (res.mode === 'local') {
      setError('برای تغییر رمز عبور، اتصال به اینترنت و سرور لازم است.');
    } else {
      setError(res.error || 'خطا در ثبت رمز عبور جدید.');
    }
  };

  const handleCopyRecoveryCode = async () => {
    if (!newRecoveryCode) return;
    try {
      await navigator.clipboard.writeText(newRecoveryCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2400);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      className="fixed inset-0 z-[65] flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="force-password-change-title"
    >
      <div className="w-full sm:max-w-md max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 shadow-2xl pb-[env(safe-area-inset-bottom)]">
        {/* Header */}
        <div className="flex items-center gap-3 px-5 py-4 border-b border-stone-100 dark:border-slate-800">
          <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            {newRecoveryCode ? (
              <ShieldCheck className="w-5 h-5 text-teal-600 dark:text-teal-400" />
            ) : (
              <Lock className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <h2
              id="force-password-change-title"
              className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100"
            >
              {newRecoveryCode
                ? 'رمز جدید ثبت شد'
                : 'تعیین رمز عبور جدید'}
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {newRecoveryCode
                ? 'کد بازیابی اضطراری جدید را جای امنی ذخیره کنید'
                : 'با رمز موقت وارد شده‌اید؛ برای ادامه رمز شخصی خود را انتخاب کنید'}
            </p>
          </div>
        </div>

        {/* Body */}
        <div className="p-5">
          {newRecoveryCode && completedUser ? (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800/60 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-teal-800 dark:text-teal-300">
                    <KeyRound className="w-4 h-4" />
                    <span>کد بازیابی اضطراری</span>
                  </div>
                  <span className="text-[10px] font-semibold text-teal-700 dark:text-teal-400">
                    یک‌بار نمایش
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-teal-200/80 dark:border-teal-800/70">
                  <span
                    className="font-mono font-extrabold text-base sm:text-lg tracking-wider text-slate-900 dark:text-slate-100 select-all"
                    dir="ltr"
                  >
                    {newRecoveryCode}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyRecoveryCode}
                    className="min-h-[34px] px-2.5 py-1 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>کپی شد</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>کپی</span>
                      </>
                    )}
                  </button>
                </div>

                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-5">
                  این کد را جای امنی یادداشت کنید. اگر زمانی رمز عبورتان را فراموش کنید، با همین کد می‌توانید بدون نیاز به پشتیبانی رمز جدید بسازید.
                </p>
              </div>

              <button
                type="button"
                onClick={() => onCompleted(completedUser)}
                className="w-full min-h-[44px] rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-bold transition-colors cursor-pointer"
              >
                ذخیره کردم، ورود به برنامه
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              {identifier && (
                <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-stone-50 dark:bg-slate-800/70 border border-stone-200 dark:border-slate-700 text-xs">
                  <span className="text-slate-500 dark:text-slate-400">
                    شناسه حساب:
                  </span>
                  <span
                    className="font-mono font-bold text-slate-800 dark:text-slate-200 truncate"
                    dir="ltr"
                  >
                    {identifier}
                  </span>
                </div>
              )}

              <div className="space-y-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    رمز عبور موقت فعلی
                  </label>
                  <div className="relative">
                    <input
                      type={showCurrent ? 'text' : 'password'}
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="رمزی که از مدیر دریافت کرده‌اید"
                      dir="ltr"
                      autoComplete="current-password"
                      autoFocus
                      required
                      className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrent((prev) => !prev)}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                      aria-label={showCurrent ? 'مخفی کردن رمز' : 'نمایش رمز'}
                    >
                      {showCurrent ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    رمز عبور جدید
                  </label>
                  <div className="relative">
                    <input
                      type={showNew ? 'text' : 'password'}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="حداقل ۶ کاراکتر"
                      dir="ltr"
                      autoComplete="new-password"
                      required
                      className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNew((prev) => !prev)}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                      aria-label={showNew ? 'مخفی کردن رمز' : 'نمایش رمز'}
                    >
                      {showNew ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    تکرار رمز عبور جدید
                  </label>
                  <input
                    type={showNew ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="تکرار رمز جدید"
                    dir="ltr"
                    autoComplete="new-password"
                    required
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
              </div>

              {error && (
                <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={
                  isBusy || !currentPassword || !newPassword || !confirmPassword
                }
                className="w-full min-h-[44px] rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-45 text-white text-sm font-bold transition-colors cursor-pointer"
              >
                {isBusy ? 'در حال ثبت رمز جدید...' : 'ثبت رمز عبور جدید'}
              </button>

              <div className="pt-2 border-t border-stone-100 dark:border-slate-800 flex justify-center">
                <button
                  type="button"
                  onClick={onSignOut}
                  className="text-xs font-semibold text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 flex items-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>خروج از این حساب</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
