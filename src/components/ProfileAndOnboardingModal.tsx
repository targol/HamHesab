import React, { useEffect, useState } from 'react';
import {
  Bell,
  Calendar,
  Check,
  Copy,
  Fingerprint,
  KeyRound,
  RotateCcw,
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
import { APP_VERSION_CODE, APP_VERSION_NAME, toPersianVersionText } from '../version';

interface ProfileAndOnboardingModalProps {
  isOpen: boolean;
  isInitialOnboarding?: boolean;
  currentUser?: UserProfile | null;
  onClose: () => void;
  onSaveProfile: (updatedUser: UserProfile, isRestored?: boolean) => void;
}

export const ProfileAndOnboardingModal: React.FC<
  ProfileAndOnboardingModalProps
> = ({
  isOpen,
  isInitialOnboarding = false,
  currentUser,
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
        className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200 dark:border-slate-800">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            {isInitialOnboarding ? (
              <>
                <UserPlus className="w-5 h-5 text-teal-600 dark:text-teal-400" />
                <span>خوش آمدید به هم‌حساب — ساخت سریع پروفایل</span>
              </>
            ) : (
              <>
                <User className="w-5 h-5 text-teal-600 dark:text-teal-400" />
                <span>پروفایل من و کد بازیابی هویت</span>
              </>
            )}
          </h2>
          {!isInitialOnboarding && (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-stone-100 dark:hover:bg-slate-800"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-5">
          {/* Identity Card Preview */}
          <div className="p-4 rounded-2xl bg-stone-50 dark:bg-slate-800/60 border border-stone-200 dark:border-slate-700 flex items-center gap-3.5">
            <div
              className="w-12 h-12 rounded-2xl flex items-center justify-center text-white font-extrabold text-lg shrink-0 shadow-xs"
              style={{ backgroundColor: avatarColor }}
            >
              {(displayName.trim() || 'ک')[0]}
            </div>
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-base text-slate-900 dark:text-slate-100 truncate">
                  {displayName.trim() || 'نام نمایشی شما'}
                </span>
                {!isInitialOnboarding && (
                  <span
                    className="text-[11px] font-mono text-slate-400 dark:text-slate-500"
                    dir="ltr"
                    title="کد تفکیک تشابه اسمی داخلی"
                  >
                    #{previewTag}
                  </span>
                )}
              </div>
              {!isInitialOnboarding && (
                <>
                  <div className="flex items-center gap-1 text-[11px] text-slate-400 dark:text-slate-500">
                    <Fingerprint className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate font-mono" dir="ltr">
                      {previewId}
                    </span>
                  </div>
                  {currentUser?.createdAt && (
                    <div className="flex items-center gap-1 text-[11px] text-teal-700 dark:text-teal-400 font-medium pt-0.5">
                      <Calendar className="w-3 h-3 shrink-0" />
                      <span>
                        تاریخ عضویت در هم‌حساب:{' '}
                        {formatPersianDate(currentUser.createdAt)}
                      </span>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            {isInitialOnboarding
              ? 'برای شروع فقط نام نمایشی خود را وارد کنید. هویت یکتای شما به صورت خودکار ساخته و همگام‌سازی می‌شود.'
              : 'می‌توانید نام نمایشی و رنگ نماد خود را در هر زمان تغییر دهید تا در تمام گروه‌های متصل بروزرسانی شود.'}
          </p>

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
              placeholder="مثلاً: مسعود، ترانه، علی رضایی..."
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
              رنگ نماد پروفایل (اختیاری)
            </label>
            <div className="flex items-center gap-2.5">
              {AVATAR_COLORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setAvatarColor(c.hex)}
                  className="w-9 h-9 rounded-xl flex items-center justify-center text-white transition-transform active:scale-95"
                  style={{ backgroundColor: c.hex }}
                  title={c.label}
                >
                  {avatarColor === c.hex && <Check className="w-4 h-4" />}
                </button>
              ))}
            </div>
          </div>

          {/* Profile Sync Key ("کد بازیابی پروفایل") */}
          {!isInitialOnboarding && currentUser && (
            <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-slate-800/50 border border-stone-200 dark:border-slate-700 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
                  <KeyRound className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                  <span>کد بازیابی پروفایل (همگام‌سازی بین دستگاه‌ها)</span>
                </div>
                <button
                  type="button"
                  onClick={handleCopySyncKey}
                  className="px-2.5 py-1 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-[11px] font-semibold flex items-center gap-1"
                >
                  {copiedSyncKey ? (
                    <>
                      <Check className="w-3 h-3" />
                      <span>کپی شد</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>کپی کد بازیابی</span>
                    </>
                  )}
                </button>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                این کد را نزد خود نگه دارید تا در صورت تعویض گوشی یا پاک شدن حافظه مرورگر، بتوانید دقیقاً همین هویت و گروه‌های متصل خود را بازیابی کنید.
              </p>
              <input
                type="text"
                readOnly
                value={activeSyncKey}
                dir="ltr"
                className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-[11px] font-mono text-slate-600 dark:text-slate-300"
              />
            </div>
          )}

          {/* Browser Web Notification API Toggle */}
          <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-slate-800/50 border border-stone-200 dark:border-slate-700 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    دریافت اعلان‌های مرورگر (Web Notification API)
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    نمایش هشدار آنی هنگام ثبت هزینه یا تسویه جدید در گروه‌ها
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleToggleBrowserNotifications}
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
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
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  کد بازیابی پروفایل (`HAMHESAB-ID-...`) را وارد کنید:
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={syncKeyInput}
                    onChange={(e) => setSyncKeyInput(e.target.value)}
                    placeholder="HAMHESAB-ID-..."
                    dir="ltr"
                    className="flex-1 min-h-[38px] px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-xs font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleRestoreFromSyncKey}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold shrink-0"
                  >
                    بازیابی هویت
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
              {isInitialOnboarding
                ? 'شروع استفاده از هم‌حساب'
                : 'ذخیره و بروزرسانی در تمام گروه‌ها'}
            </button>
          </div>

          {/* App Version Footer (Synced with package.json & Google Play TWA) */}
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
