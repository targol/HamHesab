import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  BellOff,
  Calendar,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Laptop,
  Link2,
  Lock,
  LogIn,
  LogOut,
  Moon,
  RefreshCw,
  Share2,
  Sun,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import { UserProfile } from '../types';
import {
  AVATAR_COLORS,
  decodeProfileSyncKey,
  formatPersianDate,
  generateDiscriminatorTag,
  generateUUID,
  toPersianDigits,
} from '../utils/formatters';
import { notificationService } from '../services/notificationService';
import { storageService } from '../services/storageService';
import { ANIMATED_AVATARS, UserAvatar } from './UserAvatar';
import { DeveloperCredit } from './DeveloperCredit';
import { PWAInstallButton } from './PWAInstallButton';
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
  onSignOut?: () => void;
}

type ModalTab = 'profile' | 'sync';
type OnboardingTab = 'create' | 'login';
type LoginMethod = 'password' | 'code';

const LINK_CODE_STORAGE_PREFIX = 'hamhesab_device_link_code_';

function readStoredLinkCode(
  userId: string
): { code: string; expiresAt: string } | null {
  if (!userId) return null;
  try {
    const raw = sessionStorage.getItem(`${LINK_CODE_STORAGE_PREFIX}${userId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { code?: unknown; expiresAt?: unknown };
    if (
      typeof parsed?.code !== 'string' ||
      typeof parsed?.expiresAt !== 'string'
    ) {
      return null;
    }
    const expMs = Date.parse(parsed.expiresAt);
    if (!Number.isFinite(expMs) || expMs <= Date.now()) {
      sessionStorage.removeItem(`${LINK_CODE_STORAGE_PREFIX}${userId}`);
      return null;
    }
    return { code: parsed.code, expiresAt: parsed.expiresAt };
  } catch {
    return null;
  }
}

function saveStoredLinkCode(
  userId: string,
  code: string,
  expiresAt: string
): void {
  if (!userId) return;
  try {
    sessionStorage.setItem(
      `${LINK_CODE_STORAGE_PREFIX}${userId}`,
      JSON.stringify({ code, expiresAt })
    );
  } catch {
    // ignore storage quota/privacy restrictions
  }
}

function clearStoredLinkCode(userId: string): void {
  if (!userId) return;
  try {
    sessionStorage.removeItem(`${LINK_CODE_STORAGE_PREFIX}${userId}`);
  } catch {
    // ignore storage restrictions
  }
}

function formatCountdownPersian(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return toPersianDigits(
    `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
  );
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
  onSignOut,
}) => {
  const [modalTab, setModalTab] = useState<ModalTab>('profile');
  const [onboardingTab, setOnboardingTab] = useState<OnboardingTab>('create');
  const [loginMethod, setLoginMethod] = useState<LoginMethod>('code');

  const [displayName, setDisplayName] = useState('');
  const [avatarColor, setAvatarColor] = useState(AVATAR_COLORS[0].hex);
  const [previewTag, setPreviewTag] = useState('');
  const [previewId, setPreviewId] = useState('');
  const [browserNotifEnabled, setBrowserNotifEnabled] = useState(false);

  // Cross-device login (incoming) state
  const [loginIdentifierInput, setLoginIdentifierInput] = useState('');
  const [loginPasswordInput, setLoginPasswordInput] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [linkCodeInput, setLinkCodeInput] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState('');

  // Outgoing device link code state (persisted in sessionStorage until user dismisses or it expires)
  const [generatedCode, setGeneratedCode] = useState('');
  const [generatedExpiresAt, setGeneratedExpiresAt] = useState('');
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [generatingCode, setGeneratingCode] = useState(false);
  const [linkCodeError, setLinkCodeError] = useState('');
  const [copiedType, setCopiedType] = useState<
    'code' | 'link' | 'recovery' | 'resetRecovery' | null
  >(null);

  // Set/update credentials state
  const [credIdentifier, setCredIdentifier] = useState('');
  const [credPassword, setCredPassword] = useState('');
  const [credCurrentPassword, setCredCurrentPassword] = useState('');
  const [showCredPassword, setShowCredPassword] = useState(false);
  const [credBusy, setCredBusy] = useState(false);
  const [credError, setCredError] = useState('');
  const [credSaved, setCredSaved] = useState(false);
  const [issuedRecoveryCode, setIssuedRecoveryCode] = useState('');

  // Forgot-password recovery flow state
  const [isForgotPasswordMode, setIsForgotPasswordMode] = useState(false);
  const [resetIdentifierInput, setResetIdentifierInput] = useState('');
  const [resetCodeInput, setResetCodeInput] = useState('');
  const [resetNewPasswordInput, setResetNewPasswordInput] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetError, setResetError] = useState('');
  const [resetSuccess, setResetSuccess] = useState<{
    recoveryCode: string;
    user: UserProfile;
  } | null>(null);

  // Switch account / Sign out state
  const [showSwitchLogin, setShowSwitchLogin] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);

  // Guard initialization per open session + userId so background polling / window focus /
  // profile updates NEVER reset the active tab or wipe the generated transfer code.
  const initializedSessionRef = useRef<string | null>(null);
  const currentUserId = currentUser?.userId || '';

  useEffect(() => {
    if (!isOpen) {
      initializedSessionRef.current = null;
      return;
    }

    const sessionKey = `${isInitialOnboarding ? 'onboarding' : 'edit'}|${
      currentUserId || 'none'
    }`;
    if (initializedSessionRef.current === sessionKey) {
      return;
    }
    initializedSessionRef.current = sessionKey;

    setModalTab('profile');
    setOnboardingTab('create');
    setLoginMethod('code');
    setLoginIdentifierInput('');
    setLoginPasswordInput('');
    setShowLoginPassword(false);
    setLinkCodeInput('');
    setLoginError('');
    setLinkCodeError('');
    setCopiedType(null);
    setCredPassword('');
    setCredCurrentPassword('');
    setShowCredPassword(false);
    setCredError('');
    setCredSaved(false);
    setIssuedRecoveryCode('');
    setIsForgotPasswordMode(false);
    setResetIdentifierInput('');
    setResetCodeInput('');
    setResetNewPasswordInput('');
    setShowResetPassword(false);
    setResetBusy(false);
    setResetError('');
    setResetSuccess(null);
    setShowSwitchLogin(false);
    setConfirmSignOut(false);

    if (!isInitialOnboarding && currentUser) {
      setDisplayName(currentUser.displayName);
      setAvatarColor(currentUser.avatarColor);
      setPreviewTag(currentUser.tag);
      setPreviewId(currentUser.userId);
      setBrowserNotifEnabled(Boolean(currentUser.browserNotificationsEnabled));
      setCredIdentifier(currentUser.loginIdentifier || '');

      // Restore any still-valid device transfer code from sessionStorage
      const stored = readStoredLinkCode(currentUser.userId);
      if (stored) {
        setGeneratedCode(stored.code);
        setGeneratedExpiresAt(stored.expiresAt);
      } else {
        setGeneratedCode('');
        setGeneratedExpiresAt('');
      }
    } else {
      setDisplayName('');
      setAvatarColor(AVATAR_COLORS[0].hex);
      setPreviewTag(generateDiscriminatorTag());
      setPreviewId(generateUUID());
      setBrowserNotifEnabled(false);
      setCredIdentifier('');
      setGeneratedCode('');
      setGeneratedExpiresAt('');
    }
  }, [isOpen, isInitialOnboarding, currentUserId, currentUser]);

  // Live expiration countdown for the active transfer code; clears automatically only when expired
  useEffect(() => {
    if (!generatedCode || !generatedExpiresAt) {
      setRemainingSeconds(null);
      return;
    }

    const updateRemaining = () => {
      const expMs = Date.parse(generatedExpiresAt);
      if (!Number.isFinite(expMs)) {
        setRemainingSeconds(null);
        return;
      }
      const diffSec = Math.ceil((expMs - Date.now()) / 1000);
      if (diffSec <= 0) {
        setGeneratedCode('');
        setGeneratedExpiresAt('');
        setRemainingSeconds(null);
        if (currentUserId) {
          clearStoredLinkCode(currentUserId);
        }
      } else {
        setRemainingSeconds(diffSec);
      }
    };

    updateRemaining();
    const timer = window.setInterval(updateRemaining, 1000);
    return () => window.clearInterval(timer);
  }, [generatedCode, generatedExpiresAt, currentUserId]);

  if (!isOpen) return null;

  const quickLoginUrl = generatedCode
    ? `${window.location.origin}${window.location.pathname}?link=${encodeURIComponent(
        generatedCode
      )}`
    : '';

  const handleGenerateLinkCode = async () => {
    if (!currentUser) return;
    setGeneratingCode(true);
    setLinkCodeError('');
    const res = await storageService.createDeviceLinkCode({
      ...currentUser,
      displayName: displayName.trim() || currentUser.displayName,
      avatarColor,
    });
    setGeneratingCode(false);

    if (res.ok && res.mode === 'd1' && res.data?.code) {
      const expiresAt =
        res.data.expiresAt || new Date(Date.now() + 10 * 60 * 1000).toISOString();
      setGeneratedCode(res.data.code);
      setGeneratedExpiresAt(expiresAt);
      saveStoredLinkCode(currentUser.userId, res.data.code, expiresAt);
    } else if (res.mode === 'local') {
      setLinkCodeError('برای همگام‌سازی بین دستگاه‌ها اتصال به سرور لازم است.');
    } else {
      setLinkCodeError(res.error || 'خطا در ساخت کد اتصال.');
    }
  };

  const handleDismissLinkCode = () => {
    setGeneratedCode('');
    setGeneratedExpiresAt('');
    setRemainingSeconds(null);
    setCopiedType(null);
    if (currentUserId) {
      clearStoredLinkCode(currentUserId);
    }
  };

  const handleCopyText = async (
    text: string,
    type: 'code' | 'link' | 'recovery' | 'resetRecovery'
  ) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(type);
      setTimeout(() => setCopiedType(null), 2200);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleShareQuickLink = async () => {
    if (!quickLoginUrl) return;
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'ورود به هم‌حساب',
          text: `کد اتصال هم‌حساب: ${generatedCode}`,
          url: quickLoginUrl,
        });
        return;
      } catch {
        // fallback to clipboard
      }
    }
    await handleCopyText(quickLoginUrl, 'link');
  };

  const handleSaveCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setCredError('');
    setCredSaved(false);

    if (!credIdentifier.trim() || !credPassword) {
      setCredError('شناسه ورود و رمز عبور را وارد کنید.');
      return;
    }

    setCredBusy(true);
    const activeProfile: UserProfile = {
      ...currentUser,
      displayName: displayName.trim() || currentUser.displayName,
      avatarColor,
    };
    const res = await storageService.setUserCredentials(
      activeProfile,
      credIdentifier.trim(),
      credPassword,
      currentUser.loginIdentifier ? credCurrentPassword : undefined
    );
    setCredBusy(false);

    if (res.ok && res.mode === 'd1' && res.data?.loginIdentifier) {
      setCredIdentifier(res.data.loginIdentifier);
      setCredPassword('');
      setCredCurrentPassword('');
      setCredSaved(true);
      if (res.data.recoveryCode) {
        setIssuedRecoveryCode(res.data.recoveryCode);
      }
      onSaveProfile(
        {
          ...activeProfile,
          loginIdentifier: res.data.loginIdentifier,
          mustChangePassword: false,
        },
        false
      );
      setTimeout(() => setCredSaved(false), 3000);
    } else if (res.mode === 'local') {
      setCredError('برای ثبت رمز ورود، اتصال به سرور لازم است.');
    } else {
      setCredError(res.error || 'خطا در ذخیره اطلاعات ورود.');
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError('');

    if (
      !resetIdentifierInput.trim() ||
      !resetCodeInput.trim() ||
      !resetNewPasswordInput
    ) {
      setResetError('لطفاً شناسه ورود، کد بازیابی و رمز عبور جدید را وارد کنید.');
      return;
    }

    if (resetNewPasswordInput.length < 6) {
      setResetError('رمز عبور جدید باید حداقل ۶ کاراکتر باشد.');
      return;
    }

    setResetBusy(true);
    const res = await storageService.resetPasswordWithRecoveryCode(
      resetIdentifierInput.trim(),
      resetCodeInput.trim(),
      resetNewPasswordInput
    );
    setResetBusy(false);

    if (res.ok && res.mode === 'd1' && res.data?.user) {
      if (res.data.recoveryCode) {
        setResetSuccess({
          recoveryCode: res.data.recoveryCode,
          user: res.data.user,
        });
      } else {
        onSaveProfile(res.data.user, true);
        if (!isInitialOnboarding) onClose();
      }
    } else if (res.mode === 'local') {
      setResetError('اتصال به سرور برقرار نیست.');
    } else {
      setResetError(res.error || 'شناسه ورود یا کد بازیابی نادرست است.');
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');

    if (loginMethod === 'code') {
      const trimmed = linkCodeInput.trim();
      if (!trimmed) return;

      // Backward-compatible offline fallback for legacy HAMHESAB-ID-... keys
      if (trimmed.startsWith('HAMHESAB-ID-')) {
        const decoded = decodeProfileSyncKey(trimmed);
        if (!decoded) {
          setLoginError('کد بازیابی معتبر نیست.');
          return;
        }
        onSaveProfile(decoded, true);
        if (!isInitialOnboarding) onClose();
        return;
      }

      // Allow pasting either a ?link=XXXX-XXXX URL or raw code
      let extractedCode = trimmed;
      try {
        if (trimmed.includes('link=')) {
          const parsedUrl = new URL(trimmed);
          const param = parsedUrl.searchParams.get('link');
          if (param) extractedCode = param;
        }
      } catch {
        // treat as raw code
      }

      setLoginBusy(true);
      const res = await storageService.redeemDeviceLinkCode(extractedCode);
      setLoginBusy(false);

      if (res.ok && res.mode === 'd1' && res.data?.user) {
        onSaveProfile(res.data.user, true);
        if (!isInitialOnboarding) onClose();
      } else if (res.mode === 'local') {
        setLoginError('اتصال به سرور برقرار نیست.');
      } else {
        setLoginError(res.error || 'کد اتصال نامعتبر یا منقضی است.');
      }
      return;
    }

    // Password login
    if (!loginIdentifierInput.trim() || !loginPasswordInput) {
      setLoginError('شناسه ورود و رمز عبور را وارد کنید.');
      return;
    }

    setLoginBusy(true);
    const res = await storageService.loginWithCredentials(
      loginIdentifierInput.trim(),
      loginPasswordInput
    );
    setLoginBusy(false);

    if (res.ok && res.mode === 'd1' && res.data?.user) {
      onSaveProfile(res.data.user, true);
      if (!isInitialOnboarding) onClose();
    } else if (res.mode === 'local') {
      setLoginError('اتصال به سرور برقرار نیست.');
    } else {
      setLoginError(res.error || 'شناسه ورود یا رمز عبور نادرست است.');
    }
  };

  const handleToggleBrowserNotifications = async () => {
    const nextEnabled = !browserNotifEnabled;
    if (nextEnabled) {
      await notificationService.requestBrowserPermission();
    }
    setBrowserNotifEnabled(nextEnabled);

    if (!isInitialOnboarding && currentUser) {
      onSaveProfile(
        {
          ...currentUser,
          displayName: displayName.trim() || currentUser.displayName,
          avatarColor,
          browserNotificationsEnabled: nextEnabled,
        },
        false
      );
    }
  };

  const handleSubmitProfile = (e: React.FormEvent) => {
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
      loginIdentifier:
        !isInitialOnboarding && currentUser
          ? currentUser.loginIdentifier
          : undefined,
      mustChangePassword:
        !isInitialOnboarding && currentUser
          ? currentUser.mustChangePassword
          : undefined,
    };

    onSaveProfile(profile, false);
    if (!isInitialOnboarding) {
      onClose();
    }
  };

  const renderLoginPanel = () => {
    if (isForgotPasswordMode) {
      if (resetSuccess) {
        return (
          <div className="space-y-3.5">
            <div className="p-3.5 rounded-2xl bg-teal-50/80 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800/60 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-teal-800 dark:text-teal-300">
                  رمز عبور با موفقیت تغییر کرد
                </span>
                <span className="text-[10px] font-semibold text-teal-700 dark:text-teal-400">
                  کد بازیابی جدید
                </span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-5">
                کد قبلی باطل شد. کد بازیابی اضطراری جدید زیر را یادداشت کنید (فقط همین یک‌بار نمایش داده می‌شود):
              </p>
              <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-800">
                <span
                  className="font-mono font-extrabold text-sm sm:text-base tracking-wider text-slate-900 dark:text-slate-100 select-all"
                  dir="ltr"
                >
                  {resetSuccess.recoveryCode}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    handleCopyText(resetSuccess.recoveryCode, 'resetRecovery')
                  }
                  className="min-h-[32px] px-2.5 py-1 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                >
                  {copiedType === 'resetRecovery' ? (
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
            </div>

            <button
              type="button"
              onClick={() => {
                const recoveredUser = resetSuccess.user;
                setResetSuccess(null);
                setIsForgotPasswordMode(false);
                onSaveProfile(recoveredUser, true);
                if (!isInitialOnboarding) onClose();
              }}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-bold transition-colors cursor-pointer"
            >
              ذخیره کردم، ورود به پروفایل
            </button>
          </div>
        );
      }

      return (
        <form onSubmit={handleResetPasswordSubmit} className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
              بازیابی رمز عبور با کد اضطراری
            </span>
            <button
              type="button"
              onClick={() => {
                setIsForgotPasswordMode(false);
                setResetError('');
              }}
              className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
            >
              بازگشت به ورود
            </button>
          </div>

          <div className="space-y-2.5">
            <input
              type="text"
              value={resetIdentifierInput}
              onChange={(e) => setResetIdentifierInput(e.target.value)}
              placeholder="ایمیل، موبایل یا نام کاربری"
              dir="ltr"
              autoComplete="username"
              className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
            <input
              type="text"
              value={resetCodeInput}
              onChange={(e) => setResetCodeInput(e.target.value)}
              placeholder="کد بازیابی: XXXX-XXXX-XXXX"
              dir="ltr"
              autoComplete="off"
              className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-sm font-mono text-center tracking-wider text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
            <div className="relative">
              <input
                type={showResetPassword ? 'text' : 'password'}
                value={resetNewPasswordInput}
                onChange={(e) => setResetNewPasswordInput(e.target.value)}
                placeholder="رمز عبور جدید (حداقل ۶ کاراکتر)"
                dir="ltr"
                autoComplete="new-password"
                className="w-full min-h-[42px] pl-10 pr-3.5 py-2 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
              <button
                type="button"
                onClick={() => setShowResetPassword((prev) => !prev)}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                aria-label={showResetPassword ? 'مخفی کردن رمز' : 'نمایش رمز'}
              >
                {showResetPassword ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          {resetError && (
            <p className="text-xs text-rose-600 dark:text-rose-400">
              {resetError}
            </p>
          )}

          <button
            type="submit"
            disabled={
              resetBusy ||
              !resetIdentifierInput.trim() ||
              !resetCodeInput.trim() ||
              !resetNewPasswordInput
            }
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            {resetBusy ? 'در حال بررسی...' : 'تغییر رمز و ورود'}
          </button>

          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-5 text-center pt-1">
            کد بازیابی ندارید؟ برای دریافت رمز موقت به{' '}
            <a
              href="https://t.me/targolmasoud"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-teal-700 dark:text-teal-400 hover:underline"
            >
              پشتیبانی تلگرام
            </a>{' '}
            پیام دهید.
          </p>
        </form>
      );
    }

    return (
      <form onSubmit={handleLoginSubmit} className="space-y-3.5">
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-stone-100 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => {
              setLoginMethod('code');
              setLoginError('');
            }}
            className={`min-h-[36px] rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              loginMethod === 'code'
                ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-2xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>کد اتصال</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setLoginMethod('password');
              setLoginError('');
            }}
            className={`min-h-[36px] rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              loginMethod === 'password'
                ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-2xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Lock className="w-3.5 h-3.5" />
            <span>رمز عبور</span>
          </button>
        </div>

        {loginMethod === 'code' ? (
          <div>
            <input
              type="text"
              value={linkCodeInput}
              onChange={(e) => setLinkCodeInput(e.target.value)}
              placeholder="XXXX-XXXX"
              dir="ltr"
              autoComplete="one-time-code"
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-sm font-mono text-center tracking-widest text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>
        ) : (
          <div className="space-y-2.5">
            <input
              type="text"
              value={loginIdentifierInput}
              onChange={(e) => setLoginIdentifierInput(e.target.value)}
              placeholder="ایمیل، موبایل یا نام کاربری"
              dir="ltr"
              autoComplete="username"
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
            <div className="relative">
              <input
                type={showLoginPassword ? 'text' : 'password'}
                value={loginPasswordInput}
                onChange={(e) => setLoginPasswordInput(e.target.value)}
                placeholder="رمز عبور"
                dir="ltr"
                autoComplete="current-password"
                className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
              <button
                type="button"
                onClick={() => setShowLoginPassword((prev) => !prev)}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                aria-label={showLoginPassword ? 'مخفی کردن رمز' : 'نمایش رمز'}
              >
                {showLoginPassword ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setResetIdentifierInput(loginIdentifierInput.trim());
                  setResetCodeInput('');
                  setResetNewPasswordInput('');
                  setResetError('');
                  setResetSuccess(null);
                  setIsForgotPasswordMode(true);
                }}
                className="text-[11px] font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
              >
                رمز عبور را فراموش کرده‌اید؟
              </button>
            </div>
          </div>
        )}

        {loginError && (
          <p className="text-xs text-rose-600 dark:text-rose-400">
            {loginError}
          </p>
        )}

        <button
          type="submit"
          disabled={
            loginBusy ||
            (loginMethod === 'code'
              ? !linkCodeInput.trim()
              : !loginIdentifierInput.trim() || !loginPasswordInput)
          }
          className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <LogIn className="w-4 h-4" />
          <span>{loginBusy ? 'در حال ورود...' : 'ورود به پروفایل'}</span>
        </button>
      </form>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
      onClick={() => {
        if (!isInitialOnboarding) onClose();
      }}
    >
      <div
        className="w-full max-w-md max-h-[92vh] overflow-y-auto overflow-x-hidden rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 shadow-2xl pb-[env(safe-area-inset-bottom)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200 dark:border-slate-800">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            {isInitialOnboarding ? (
              <>
                <UserPlus className="w-5 h-5 text-teal-600 dark:text-teal-400" />
                <span>هم‌حساب</span>
              </>
            ) : (
              <>
                <User className="w-5 h-5 text-teal-600 dark:text-teal-400" />
                <span>پروفایل</span>
              </>
            )}
          </h2>
          {!isInitialOnboarding && (
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 flex items-center justify-center rounded-xl text-slate-500 hover:bg-stone-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="بستن"
              title="بستن"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Mode Switcher Tabs */}
        <div className="px-5 pt-4">
          {isInitialOnboarding ? (
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-stone-100 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setOnboardingTab('create')}
                className={`min-h-[38px] rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  onboardingTab === 'create'
                    ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <UserPlus className="w-4 h-4" />
                <span>پروفایل جدید</span>
              </button>
              <button
                type="button"
                onClick={() => setOnboardingTab('login')}
                className={`min-h-[38px] rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  onboardingTab === 'login'
                    ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <LogIn className="w-4 h-4" />
                <span>ورود</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-stone-100 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setModalTab('profile')}
                className={`min-h-[38px] rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  modalTab === 'profile'
                    ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <User className="w-4 h-4" />
                <span>پروفایل</span>
              </button>
              <button
                type="button"
                onClick={() => setModalTab('sync')}
                className={`min-h-[38px] rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  modalTab === 'sync'
                    ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Laptop className="w-4 h-4" />
                <span>دستگاه دیگر</span>
              </button>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {isInitialOnboarding && onboardingTab === 'login' ? (
            renderLoginPanel()
          ) : !isInitialOnboarding && modalTab === 'sync' && currentUser ? (
            <div className="space-y-4">
              {/* Instant Cross-Device Link Code */}
              <div className="p-3.5 rounded-2xl bg-stone-50 dark:bg-slate-800/60 border border-stone-200 dark:border-slate-700 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100">
                    <Laptop className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                    <span>ورود سریع در گوشی یا لپ‌تاپ</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleGenerateLinkCode}
                    disabled={generatingCode}
                    className="min-h-[34px] px-3 py-1 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${
                        generatingCode ? 'animate-spin' : ''
                      }`}
                    />
                    <span>{generatedCode ? 'کد جدید' : 'ساخت کد'}</span>
                  </button>
                </div>

                {generatedCode && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700">
                      <span
                        className="font-mono font-extrabold text-lg tracking-widest text-slate-900 dark:text-slate-100"
                        dir="ltr"
                      >
                        {generatedCode}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleCopyText(generatedCode, 'code')}
                          className="w-8 h-8 rounded-lg bg-stone-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center hover:bg-stone-200 dark:hover:bg-slate-700 cursor-pointer"
                          title="کپی کد"
                          aria-label="کپی کد"
                        >
                          {copiedType === 'code' ? (
                            <Check className="w-4 h-4 text-teal-600" />
                          ) : (
                            <Copy className="w-4 h-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyText(quickLoginUrl, 'link')}
                          className="w-8 h-8 rounded-lg bg-stone-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center hover:bg-stone-200 dark:hover:bg-slate-700 cursor-pointer"
                          title="کپی لینک ورود"
                          aria-label="کپی لینک ورود"
                        >
                          {copiedType === 'link' ? (
                            <Check className="w-4 h-4 text-teal-600" />
                          ) : (
                            <Link2 className="w-4 h-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={handleShareQuickLink}
                          className="w-8 h-8 rounded-lg bg-teal-600 text-white flex items-center justify-center hover:bg-teal-700 cursor-pointer"
                          title="ارسال لینک ورود"
                          aria-label="ارسال لینک ورود"
                        >
                          <Share2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={handleDismissLinkCode}
                          className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-stone-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
                          title="بستن کد"
                          aria-label="بستن کد"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    {generatedExpiresAt && (
                      <div className="text-[11px] text-slate-400 text-center tabular-nums">
                        {remainingSeconds !== null
                          ? `یک‌بارمصرف · ${formatCountdownPersian(
                              remainingSeconds
                            )} باقی‌مانده`
                          : 'یک‌بارمصرف · اعتبار ۱۰ دقیقه'}
                      </div>
                    )}
                  </div>
                )}

                {linkCodeError && (
                  <p className="text-xs text-rose-600 dark:text-rose-400">
                    {linkCodeError}
                  </p>
                )}
              </div>

              {/* Permanent Username/Email + Password Setup */}
              <form
                onSubmit={handleSaveCredentials}
                className="p-3.5 rounded-2xl bg-stone-50 dark:bg-slate-800/60 border border-stone-200 dark:border-slate-700 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100">
                    <Lock className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                    <span>ورود دائمی با رمز</span>
                  </div>
                  {currentUser.loginIdentifier && (
                    <span
                      className="text-[11px] font-mono text-teal-700 dark:text-teal-400 truncate max-w-[160px]"
                      dir="ltr"
                    >
                      {currentUser.loginIdentifier}
                    </span>
                  )}
                </div>

                {currentUser.loginIdentifier && (
                  <input
                    type="password"
                    value={credCurrentPassword}
                    onChange={(e) => setCredCurrentPassword(e.target.value)}
                    placeholder="رمز عبور فعلی"
                    dir="ltr"
                    autoComplete="current-password"
                    className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                )}

                <input
                  type="text"
                  value={credIdentifier}
                  onChange={(e) => setCredIdentifier(e.target.value)}
                  placeholder="ایمیل، موبایل یا نام کاربری"
                  dir="ltr"
                  autoComplete="username"
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                />

                <div className="relative">
                  <input
                    type={showCredPassword ? 'text' : 'password'}
                    value={credPassword}
                    onChange={(e) => setCredPassword(e.target.value)}
                    placeholder={
                      currentUser.loginIdentifier
                        ? 'رمز عبور جدید (حداقل ۶ کاراکتر)'
                        : 'رمز عبور (حداقل ۶ کاراکتر)'
                    }
                    dir="ltr"
                    autoComplete="new-password"
                    className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCredPassword((prev) => !prev)}
                    className="absolute left-2 top-1/2 -translate-y-1/2 w-7 h-7 flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    aria-label={showCredPassword ? 'مخفی کردن رمز' : 'نمایش رمز'}
                  >
                    {showCredPassword ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>

                {credError && (
                  <p className="text-[11px] text-rose-600 dark:text-rose-400">
                    {credError}
                  </p>
                )}
                {credSaved && (
                  <p className="text-[11px] text-teal-700 dark:text-teal-400">
                    اطلاعات ورود ذخیره شد.
                  </p>
                )}

                <button
                  type="submit"
                  disabled={credBusy || !credIdentifier.trim() || !credPassword}
                  className="w-full min-h-[38px] px-3 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 disabled:opacity-40 text-xs font-semibold cursor-pointer"
                >
                  {credBusy
                    ? 'در حال ذخیره...'
                    : currentUser.loginIdentifier
                    ? 'به‌روزرسانی رمز ورود'
                    : 'فعال‌سازی ورود با رمز'}
                </button>

                {issuedRecoveryCode && (
                  <div className="p-3 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-amber-800 dark:text-amber-300">
                        کد بازیابی اضطراری (یک‌بار نمایش)
                      </span>
                      <button
                        type="button"
                        onClick={() => setIssuedRecoveryCode('')}
                        className="w-6 h-6 rounded-md flex items-center justify-center text-amber-700/70 hover:text-amber-900 dark:text-amber-300/70 dark:hover:text-amber-200 cursor-pointer"
                        aria-label="بستن کد بازیابی"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-amber-800/70">
                      <span
                        className="font-mono font-extrabold text-sm tracking-wider text-slate-900 dark:text-slate-100 select-all"
                        dir="ltr"
                      >
                        {issuedRecoveryCode}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyText(issuedRecoveryCode, 'recovery')
                        }
                        className="min-h-[30px] px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        {copiedType === 'recovery' ? (
                          <>
                            <Check className="w-3 h-3" />
                            <span>کپی شد</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>کپی</span>
                          </>
                        )}
                      </button>
                    </div>
                    <p className="text-[11px] text-amber-900/80 dark:text-amber-200/80 leading-5">
                      این کد را جای امنی ذخیره کنید تا در صورت فراموشی رمز عبور بدون نیاز به پشتیبانی رمز جدید بسازید.
                    </p>
                  </div>
                )}
              </form>

              {/* Switch Account / Sign Out */}
              <div className="pt-2 border-t border-stone-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setShowSwitchLogin((prev) => !prev)}
                    className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline flex items-center gap-1.5 cursor-pointer"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>ورود به حساب دیگر</span>
                  </button>

                  {onSignOut && !confirmSignOut && (
                    <button
                      type="button"
                      onClick={() => setConfirmSignOut(true)}
                      className="text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>خروج</span>
                    </button>
                  )}

                  {onSignOut && confirmSignOut && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          handleDismissLinkCode();
                          onSignOut();
                        }}
                        className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-semibold cursor-pointer"
                      >
                        تایید خروج
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmSignOut(false)}
                        className="px-2 py-1 rounded-lg bg-stone-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] cursor-pointer"
                      >
                        لغو
                      </button>
                    </div>
                  )}
                </div>

                {showSwitchLogin && (
                  <div className="p-3 rounded-xl bg-stone-50 dark:bg-slate-800/60 border border-stone-200 dark:border-slate-700">
                    {renderLoginPanel()}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmitProfile} className="space-y-4">
              {/* Identity Card Preview */}
              <div className="p-3.5 rounded-2xl bg-stone-50 dark:bg-slate-800/60 border border-stone-200 dark:border-slate-700 flex items-center gap-3 min-w-0">
                <UserAvatar
                  name={displayName.trim() || 'ک'}
                  avatarValue={avatarColor}
                  size="lg"
                  className="shadow-xs"
                />
                <div className="space-y-0.5 min-w-0 flex-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-extrabold text-base text-slate-900 dark:text-slate-100 truncate">
                      {displayName.trim() || 'نام شما'}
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
                  {!isInitialOnboarding && currentUser?.createdAt && (
                    <div className="flex items-center gap-1 text-[11px] text-slate-400">
                      <Calendar className="w-3 h-3 shrink-0" />
                      <span>{formatPersianDate(currentUser.createdAt)}</span>
                    </div>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  نام نمایشی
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
                    رنگ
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
                    آواتار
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

              {/* Compact Inline Theme & Notifications Controls */}
              <div
                className={`grid ${
                  onToggleTheme ? 'grid-cols-2' : 'grid-cols-1'
                } gap-2`}
              >
                {onToggleTheme && (
                  <button
                    type="button"
                    onClick={onToggleTheme}
                    aria-label="تغییر پوسته"
                    aria-pressed={isDark}
                    className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                      isDark
                        ? 'bg-slate-800 border-slate-700 text-amber-300'
                        : 'bg-stone-50 border-stone-200 text-slate-700 hover:bg-stone-100'
                    }`}
                  >
                    {isDark ? (
                      <Sun className="w-4 h-4 shrink-0" />
                    ) : (
                      <Moon className="w-4 h-4 shrink-0" />
                    )}
                    <span>{isDark ? 'پوسته تیره' : 'پوسته روشن'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleToggleBrowserNotifications}
                  aria-label="اعلان‌ها"
                  aria-pressed={browserNotifEnabled}
                  className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                    browserNotifEnabled
                      ? 'bg-teal-50 dark:bg-teal-950/40 border-teal-500/70 text-teal-700 dark:text-teal-300'
                      : 'bg-stone-50 dark:bg-slate-800/60 border-stone-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                  }`}
                >
                  {browserNotifEnabled ? (
                    <Bell className="w-4 h-4 shrink-0" />
                  ) : (
                    <BellOff className="w-4 h-4 shrink-0" />
                  )}
                  <span>{browserNotifEnabled ? 'اعلان فعال' : 'اعلان خاموش'}</span>
                </button>
              </div>

              {!isInitialOnboarding && <PWAInstallButton />}

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-stone-200 dark:border-slate-800">
                {!isInitialOnboarding && (
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[42px] px-4 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    انصراف
                  </button>
                )}
                <button
                  type="submit"
                  disabled={!displayName.trim()}
                  className="min-h-[42px] px-6 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white text-xs sm:text-sm font-semibold w-full sm:w-auto cursor-pointer"
                >
                  {isInitialOnboarding ? 'ثبت' : 'ذخیره'}
                </button>
              </div>
            </form>
          )}

          {/* App Version & Developer Credit Footer */}
          <div className="pt-3 border-t border-stone-100 dark:border-slate-800/80 space-y-2">
            <DeveloperCredit compact />
            <div className="flex items-center justify-between text-[11px] text-slate-400 dark:text-slate-500">
              <span>هم‌حساب</span>
              <span className="font-mono font-semibold">
                {toPersianVersionText(APP_VERSION_NAME, APP_VERSION_CODE)}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
