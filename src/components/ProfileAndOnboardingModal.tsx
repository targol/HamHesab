import React, { useEffect, useState } from 'react';
import {
  Bell,
  Calendar,
  Check,
  Copy,
  Fingerprint,
  KeyRound,
  Moon,
  RotateCcw,
  Sun,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import { UserProfile } from '../types';
import {
  AVATAR_COLORS,
  decodeProfileSyncKey,
  encodeProfileSyncKey,
  formatPersianDate,
  generateDiscriminatorTag,
  generateUUID,
} from '../utils/formatters';
import { notificationService } from '../services/notificationService';
import { ANIMATED_AVATARS, UserAvatar } from './UserAvatar';
import {
  APP_VERSION_CODE,
  APP_VERSION_NAME,
  toPersianVersionText,
} from '../version';

interface ProfileAndOnboardingModalProps {
  isOpen: boolean;
  isInitialOnboarding?: boolean;
  currentUser?: UserProfile | null;
  isDark?: boolean;
  onToggleTheme?: () => void;
  onClose: () => void;
  onSaveProfile: (updatedUser: UserProfile, isRestored?: boolean) => void;
}

export const ProfileAndOnboardingModal: React.FC<
  ProfileAndOnboardingModalProps
> = ({
  isOpen,
  isInitialOnboarding = false,
  currentUser,
  isDark = false,
  onToggleTheme,
  onClose,
  onSaveProfile,
}) => {
  const [displayName, setDisplayName] = useState('');
  const [avatarColor, setAvatarColor] = useState(AVATAR_COLORS[0].hex);
  const [previewTag, setPreviewTag] = useState('');
  const [previewId, setPreviewId] = useState('');
  const [browserNotifEnabled, setBrowserNotifEnabled] = useState(false);
  const [browserPermStatus, setBrowserPermStatus] = useState<string>('');

  // Profile Sync Key ("کد بازیابی پروفایل") state
  const [copiedSyncKey, setCopiedSyncKey] = useState(false);
  const [showRestoreBox, setShowRestoreBox] = useState(false);
  const [syncKeyInput, setSyncKeyInput] = useState('');
  const [restoreError, setRestoreError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setRestoreError('');
    setSyncKeyInput('');

    if (!isInitialOnboarding && currentUser) {
      setDisplayName(currentUser.displayName);
      setAvatarColor(currentUser.avatarColor);
      setPreviewTag(currentUser.tag);
      setPreviewId(currentUser.userId);
      setBrowserNotifEnabled(Boolean(currentUser.browserNotificationsEnabled));
      setShowRestoreBox(false);
    } else {
      setDisplayName('');
      setAvatarColor(AVATAR_COLORS[0].hex);
      setPreviewTag(generateDiscriminatorTag());
      setPreviewId(generateUUID());
      setBrowserNotifEnabled(false);
      setShowRestoreBox(false);
    }
  }, [isOpen, isInitialOnboarding, currentUser]);

  if (!isOpen) return null;

  const activeSyncKey =
    !isInitialOnboarding && currentUser
      ? encodeProfileSyncKey({
          ...currentUser,
          displayName: displayName.trim() || currentUser.displayName,
          avatarColor,
        })
      : '';

  const handleCopySyncKey = async () => {
    if (!activeSyncKey) return;
    try {
      await navigator.clipboard.writeText(activeSyncKey);
      setCopiedSyncKey(true);
      setTimeout(() => setCopiedSyncKey(false), 2500);
    } catch {
      // ignore
    }
  };

  const handleRestoreFromSyncKey = () => {
    setRestoreError('');
    const decoded = decodeProfileSyncKey(syncKeyInput);
    if (!decoded) {
      setRestoreError(
        'کد بازیابی پروفایل معتبر نیست. لطفاً کد کامل که با HAMHESAB-ID- شروع می‌شود را وارد کنید.'
      );
      return;
    }
    onSaveProfile(decoded, true);
    if (!isInitialOnboarding) {
      onClose();
    }
  };

  const handleToggleBrowserNotifications = async () => {
    if (!browserNotifEnabled) {
      const perm = await notificationService.requestBrowserPermission();
      setBrowserNotifEnabled(true);
      if (perm === 'granted') {
        setBrowserPermStatus('مجوز اعلان مرورگر فعال شد.');
      } else {
        setBrowserPermStatus('اعلان‌های آنی درون‌برنامه‌ای فعال شد.');
      }
    } else {
      setBrowserNotifEnabled(false);
      setBrowserPermStatus('');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) return;

    const profile: UserProfile = {
      userId:
        !isInitialOnboarding && currentUser ? currentUser.userId : previewId,
      displayName: displayName.trim(),
      tag: !isInitialOnboarding && currentUser ? currentUser.tag : previewTag,
      avatarColor,
      mutedGroupIds:
        !isInitialOnboarding && currentUser
          ? currentUser.mutedGroupIds || []
          : [],
      browserNotificationsEnabled: browserNotifEnabled,
      createdAt:
        !isInitialOnboarding && currentUser && currentUser.createdAt
          ? currentUser.createdAt
          : new Date().toISOString(),
    };

    onSaveProfile(profile, false);
    if (!isInitialOnboarding) {
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4">
      <div
        className="w-full max-w-md max-h-[92vh] overflow-y-auto overflow-x-hidden rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 shadow-2xl pb-[env(safe-area-inset-bottom)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200 dark:border-slate-800">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            {isInitialOnboarding ? (
              <>
                <UserPlus className="w-5 h-5 text-teal-600 dark:text-teal-400" />
                <span>خوش آمدید به هم‌حساب</span>
              </>
            ) : (
              <>
                <User className="w-5 h-5 text-teal-600 dark:text-teal-400" />
                <span>پروفایل و تنظیمات برنامه</span>
              </>
            )}
          </h2>
          {!isInitialOnboarding && (
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 flex items-center justify-center rounded-xl text-slate-500 hover:bg-stone-100 dark:hover:bg-slate-800"
              aria-label="بستن"
              title="بستن"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-5">
          {/* Identity Card Preview */}
          <div className="p-4 rounded-2xl bg-stone-50 dark:bg-slate-800/60 border border-stone-200 dark:border-slate-700 flex items-center gap-3.5 min-w-0">
            <UserAvatar
              name={displayName.trim() || 'ک'}
              avatarValue={avatarColor}
              size="lg"
              className="shadow-xs"
            />
            <div className="space-y-1 min-w-0 flex-1">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-extrabold text-base text-slate-900 dark:text-slate-100 truncate">
                  {displayName.trim() || 'نام نمایشی شما'}
                </span>
                {!isInitialOnboarding && (
                  <span
                    className="text-[11px] font-mono text-slate-400 dark:text-slate-500 shrink-0"
                    dir="ltr"
                  >
                    #{previewTag}
                  </span>
                )}
              </div>
              {!isInitialOnboarding && (
                <>
                  <div className="flex items-center gap-1 text-[11px] text-slate-400 dark:text-slate-500 min-w-0">
                    <Fingerprint className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate font-mono" dir="ltr">
                      {previewId}
                    </span>
                  </div>
                  {currentUser?.createdAt && (
                    <div className="flex items-center gap-1 text-[11px] text-teal-700 dark:text-teal-400 font-medium pt-0.5">
                      <Calendar className="w-3 h-3 shrink-0" />
                      <span>
                        عضویت: {formatPersianDate(currentUser.createdAt)}
                      </span>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              نام نمایشی شما
            </label>
            <input
              type="text"
              required
              autoFocus
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="مثلاً: مسعود، ترانه، علی..."
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <div className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
                رنگ نماد پروفایل
              </label>
              <div className="flex flex-wrap items-center gap-2.5">
                {AVATAR_COLORS.map((c) => {
                  const isSelected = avatarColor === c.hex;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setAvatarColor(c.hex)}
                      className={`w-9 h-9 rounded-full flex items-center justify-center text-white transition-transform active:scale-95 cursor-pointer ${
                        isSelected
                          ? 'ring-2 ring-offset-2 ring-teal-600 dark:ring-offset-slate-900 scale-105'
                          : 'hover:scale-105'
                      }`}
                      style={{ backgroundColor: c.hex }}
                      title={c.label}
                      aria-label={c.label}
                    >
                      {isSelected && <Check className="w-4 h-4" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
                آواتارهای انیمیشنی و آیکونیک
              </label>
              <div className="grid grid-cols-4 gap-2">
                {ANIMATED_AVATARS.map((item) => {
                  const isSelected = avatarColor === item.value;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setAvatarColor(item.value)}
                      className={`p-2 rounded-xl border flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-teal-50 dark:bg-teal-950/40 border-teal-600 dark:border-teal-500 ring-1 ring-teal-600'
                          : 'bg-stone-50 dark:bg-slate-800/60 border-stone-200 dark:border-slate-700 hover:border-teal-400'
                      }`}
                      title={item.label}
                      aria-label={`آواتار ${item.label}`}
                    >
                      <UserAvatar
                        name={displayName}
                        avatarValue={item.value}
                        size="md"
                        className="shadow-2xs"
                      />
                      <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-300 truncate max-w-full">
                        {item.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* App Settings: Theme Toggle & Browser Notifications */}
          <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-slate-800/50 border border-stone-200 dark:border-slate-700 space-y-3 min-w-0">
            {onToggleTheme && (
              <div className="flex items-center justify-between gap-3 min-w-0">
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                  حالت نمایش برنامه
                </div>
                <button
                  type="button"
                  onClick={onToggleTheme}
                  className="min-h-[36px] px-3 py-1 rounded-lg bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  {isDark ? (
                    <>
                      <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>حالت شب (تیره)</span>
                    </>
                  ) : (
                    <>
                      <Moon className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                      <span>حالت روز (روشن)</span>
                    </>
                  )}
                </button>
              </div>
            )}

            <div
              className={`${
                onToggleTheme
                  ? 'pt-2.5 border-t border-stone-200/70 dark:border-slate-700/70 '
                  : ''
              }flex items-center justify-between gap-3 min-w-0`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Bell className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                  اعلان‌های مرورگر
                </div>
              </div>
              <button
                type="button"
                onClick={handleToggleBrowserNotifications}
                className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  browserNotifEnabled
                    ? 'bg-teal-600 text-white'
                    : 'bg-stone-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                {browserNotifEnabled ? 'فعال' : 'غیرفعال'}
              </button>
            </div>
            {browserPermStatus && (
              <p className="text-[11px] text-teal-700 dark:text-teal-400">
                {browserPermStatus}
              </p>
            )}
          </div>

          {/* Profile Sync Key ("کد بازیابی پروفایل") */}
          {!isInitialOnboarding && currentUser && (
            <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-slate-800/50 border border-stone-200 dark:border-slate-700 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
                  <KeyRound className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                  <span>کد بازیابی پروفایل</span>
                </div>
                <button
                  type="button"
                  onClick={handleCopySyncKey}
                  className="w-8 h-8 rounded-lg bg-teal-600 hover:bg-teal-700 text-white flex items-center justify-center transition-colors cursor-pointer"
                  aria-label="کپی کد بازیابی پروفایل"
                  title="کپی کد بازیابی پروفایل"
                >
                  {copiedSyncKey ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </button>
              </div>
              <input
                type="text"
                readOnly
                value={activeSyncKey}
                dir="ltr"
                className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-[11px] font-mono text-slate-600 dark:text-slate-300"
              />
            </div>
          )}

          {/* Restore Profile from Sync Key Section */}
          <div className="pt-2 border-t border-stone-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setShowRestoreBox((prev) => !prev)}
              className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>
                {showRestoreBox
                  ? 'بستن بخش بازیابی پروفایل قبلی'
                  : 'قبلاً پروفایل داشته‌اید؟ بازیابی با کد همگام‌سازی'}
              </span>
            </button>

            {showRestoreBox && (
              <div className="mt-3 p-3.5 rounded-xl bg-stone-50 dark:bg-slate-800/70 border border-stone-200 dark:border-slate-700 space-y-2.5">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={syncKeyInput}
                    onChange={(e) => setSyncKeyInput(e.target.value)}
                    placeholder="HAMHESAB-ID-..."
                    dir="ltr"
                    className="flex-1 min-w-0 min-h-[38px] px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-xs font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleRestoreFromSyncKey}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold shrink-0"
                  >
                    بازیابی
                  </button>
                </div>
                {restoreError && (
                  <p className="text-[11px] text-rose-600 dark:text-rose-400">
                    {restoreError}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-stone-200 dark:border-slate-800">
            {!isInitialOnboarding && (
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] px-4 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                انصراف
              </button>
            )}
            <button
              type="submit"
              disabled={!displayName.trim()}
              className="min-h-[42px] px-6 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white text-xs sm:text-sm font-semibold w-full sm:w-auto"
            >
              {isInitialOnboarding ? 'ثبت' : 'ذخیره'}
            </button>
          </div>

          {/* App Version Footer */}
          <div className="pt-2 border-t border-stone-100 dark:border-slate-800/80 flex items-center justify-between text-[11px] text-slate-400 dark:text-slate-500">
            <span>اپلیکیشن هم‌حساب</span>
            <span className="font-mono font-semibold">
              {toPersianVersionText(APP_VERSION_NAME, APP_VERSION_CODE)}
            </span>
          </div>
        </form>
      </div>
    </div>
  );
};
