import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Check,
  Copy,
  Download,
  Globe,
  KeyRound,
  Layers,
  Lock,
  LogOut,
  Moon,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  formatPersianDateTime,
  formatPersianNumericDate,
  toPersianDigits,
} from '../utils/formatters';

const ADMIN_PASSWORD_SESSION_KEY = 'hamhesab_admin_password';

interface PlatformStat {
  count: number;
  percent: number;
}

interface DownloadCounter {
  key: string;
  value: number;
  updatedAt: string;
}

interface DailyTrendItem {
  date: string;
  newGroups: number;
  transactions: number;
  activeDevices: number;
}

interface AdminStatsResponse {
  generatedAt: string;
  groups: {
    total: number;
    newLast7d: number;
    newLast30d: number;
    activeLast30d: number;
  };
  transactions: {
    total: number;
    last24h: number;
    last7d: number;
    last30d: number;
  };
  devices: {
    total: number;
    dau: number;
    wau: number;
    mau: number;
  };
  platforms: {
    twa_apk: PlatformStat;
    pwa: PlatformStat;
    web: PlatformStat;
  };
  downloads: DownloadCounter[];
  dailyTrend: DailyTrendItem[];
}

const DOWNLOAD_LABELS: Record<string, string> = {
  direct: 'دانلود مستقیم (APK)',
  download_direct: 'دانلود مستقیم (APK)',
  bazaar: 'کافه‌بازار',
  download_bazaar: 'کافه‌بازار',
  google_play: 'گوگل‌پلی',
  download_google_play: 'گوگل‌پلی',
  myket: 'مایکت',
  download_myket: 'مایکت',
};

function formatCount(n: number): string {
  return toPersianDigits(new Intl.NumberFormat('en-US').format(Math.round(n || 0)));
}

function formatPercentFa(p: number): string {
  return `${toPersianDigits(p.toFixed(1))}٪`;
}

export const AdminDashboard: React.FC = () => {
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem('hamhesab_theme') === 'dark';
    } catch {
      return false;
    }
  });

  const [storedPassword, setStoredPassword] = useState<string>(() => {
    try {
      return sessionStorage.getItem(ADMIN_PASSWORD_SESSION_KEY) || '';
    } catch {
      return '';
    }
  });

  const [passwordInput, setPasswordInput] = useState('');
  const [stats, setStats] = useState<AdminStatsResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [isResettingDb, setIsResettingDb] = useState(false);
  const [resetFeedback, setResetFeedback] = useState<{
    text: string;
    isError?: boolean;
  } | null>(null);

  // User temporary password reset state
  const [targetIdentifier, setTargetIdentifier] = useState('');
  const [isIssuingTempPassword, setIsIssuingTempPassword] = useState(false);
  const [tempPasswordResult, setTempPasswordResult] = useState<{
    identifier: string;
    temporaryPassword: string;
  } | null>(null);
  const [tempPasswordError, setTempPasswordError] = useState('');
  const [copiedTempType, setCopiedTempType] = useState<'pass' | 'msg' | null>(
    null
  );

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('hamhesab_theme', isDark ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [isDark]);

  const fetchStats = useCallback(async (password: string, saveToSession: boolean) => {
    setIsLoading(true);
    setErrorMessage('');
    try {
      const response = await fetch('/api/admin/stats', {
        method: 'GET',
        headers: {
          'X-Admin-Password': password,
          Accept: 'application/json',
        },
        cache: 'no-store',
      });

      const contentType = response.headers.get('content-type') || '';
      const payload = contentType.includes('application/json')
        ? ((await response.json()) as AdminStatsResponse & { error?: string })
        : null;

      if (response.status === 401) {
        try {
          sessionStorage.removeItem(ADMIN_PASSWORD_SESSION_KEY);
        } catch {
          // ignore
        }
        setStoredPassword('');
        setStats(null);
        setErrorMessage(
          payload?.error ||
            'رمز عبور اشتباه است یا متغیر محیطی ADMIN_PASSWORD در سرور تنظیم نشده است.'
        );
        return;
      }

      if (!response.ok || !payload) {
        setErrorMessage(
          payload?.error ||
            'امکان دریافت آمار از سرور وجود ندارد (در محیط توسعه محلی، APIهای Cloudflare Pages فعال نیستند).'
        );
        return;
      }

      if (saveToSession) {
        try {
          sessionStorage.setItem(ADMIN_PASSWORD_SESSION_KEY, password);
        } catch {
          // ignore
        }
        setStoredPassword(password);
      }

      setStats(payload);
    } catch {
      setErrorMessage('خطا در برقراری ارتباط با سرور. لطفاً اتصال اینترنت را بررسی کنید.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (storedPassword) {
      void fetchStats(storedPassword, false);
    }
  }, [storedPassword, fetchStats]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = passwordInput.trim();
    if (!trimmed) {
      setErrorMessage('لطفاً رمز عبور مدیریت را وارد کنید.');
      return;
    }
    await fetchStats(trimmed, true);
  };

  const handleLogout = () => {
    try {
      sessionStorage.removeItem(ADMIN_PASSWORD_SESSION_KEY);
    } catch {
      // ignore
    }
    setStoredPassword('');
    setPasswordInput('');
    setStats(null);
    setErrorMessage('');
    setTempPasswordResult(null);
    setTempPasswordError('');
  };

  const handleIssueTemporaryPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storedPassword) return;
    const trimmed = targetIdentifier.trim();
    if (!trimmed) {
      setTempPasswordError('لطفاً شناسه ورود کاربر (ایمیل، موبایل یا نام کاربری) را وارد کنید.');
      return;
    }

    setIsIssuingTempPassword(true);
    setTempPasswordError('');
    setTempPasswordResult(null);
    setCopiedTempType(null);

    try {
      const response = await fetch('/api/admin/reset-user-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Admin-Password': storedPassword,
          Accept: 'application/json',
        },
        body: JSON.stringify({ identifier: trimmed }),
        cache: 'no-store',
      });

      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        identifier?: string;
        temporaryPassword?: string;
        error?: string;
      } | null;

      if (response.status === 401) {
        setTempPasswordError(payload?.error || 'دسترسی مدیر نامعتبر است.');
        return;
      }

      if (!response.ok || !payload?.ok || !payload.temporaryPassword) {
        setTempPasswordError(
          payload?.error || 'خطا در صدور رمز عبور موقت برای کاربر.'
        );
        return;
      }

      setTempPasswordResult({
        identifier: payload.identifier || trimmed,
        temporaryPassword: payload.temporaryPassword,
      });
      setTargetIdentifier('');
    } catch {
      setTempPasswordError('خطا در برقراری ارتباط با سرور.');
    } finally {
      setIsIssuingTempPassword(false);
    }
  };

  const handleCopyTempValue = async (text: string, type: 'pass' | 'msg') => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTempType(type);
      setTimeout(() => setCopiedTempType(null), 2200);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleResetDatabase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storedPassword) return;
    if (resetConfirmText.trim().toUpperCase() !== 'RESET') {
      setResetFeedback({
        text: 'برای تأیید، عبارت RESET را دقیقاً وارد کنید.',
        isError: true,
      });
      return;
    }

    setIsResettingDb(true);
    setResetFeedback(null);
    try {
      const response = await fetch('/api/admin/reset-db', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Admin-Password': storedPassword,
          Accept: 'application/json',
        },
        body: JSON.stringify({ confirm: 'RESET_ALL_DATA' }),
        cache: 'no-store',
      });

      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        dbEpoch?: string;
        error?: string;
      } | null;

      if (!response.ok || !payload?.ok) {
        setResetFeedback({
          text: payload?.error || 'خطا در پاک‌سازی دیتابیس.',
          isError: true,
        });
        return;
      }

      // Also wipe current browser cache and record new dbEpoch
      try {
        localStorage.removeItem('hamhesab_production_v1');
        localStorage.removeItem('hamhesab_offline_tx_queue_v1');
        localStorage.removeItem('hamhesab_last_synced_at_v1');
        if (payload.dbEpoch) {
          localStorage.setItem('hamhesab_db_epoch_v1', String(payload.dbEpoch));
        }
      } catch {
        // ignore
      }

      setResetConfirmText('');
      setResetFeedback({
        text: 'دیتابیس D1 با موفقیت به‌طور کامل پاک و با ساختار جدید بازسازی شد.',
      });
      await fetchStats(storedPassword, false);
    } catch {
      setResetFeedback({
        text: 'خطا در برقراری ارتباط با سرور.',
        isError: true,
      });
    } finally {
      setIsResettingDb(false);
    }
  };

  const handleRefresh = () => {
    if (!storedPassword || isLoading) return;
    void fetchStats(storedPassword, false);
  };

  // Login View
  if (!stats) {
    return (
      <div
        dir="rtl"
        className="min-h-screen bg-stone-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex items-center justify-center p-4"
      >
        <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 shadow-sm p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-teal-50 dark:bg-teal-950/50 border border-teal-100 dark:border-teal-900 flex items-center justify-center text-teal-600 dark:text-teal-400">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                  پنل آمار هم‌حساب
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  ورود خصوصی مدیر
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsDark((prev) => !prev)}
              className="w-9 h-9 rounded-xl bg-stone-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center hover:bg-stone-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              aria-label="تغییر حالت روشن و تیره"
              title="تغییر حالت نمایش"
            >
              {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>

          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="admin-password"
                className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5"
              >
                رمز عبور مدیریت
              </label>
              <input
                id="admin-password"
                type="password"
                autoComplete="current-password"
                autoFocus
                dir="ltr"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="••••••••••••"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            {errorMessage && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-700 dark:text-rose-300 leading-relaxed">
                {errorMessage}
              </div>
            )}

            <button
              type="submit"
              disabled={isLoading || !passwordInput.trim()}
              className="w-full min-h-[44px] rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {isLoading ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>در حال بررسی...</span>
                </>
              ) : (
                <span>ورود به پنل آمار</span>
              )}
            </button>
          </form>

          <p className="text-[11px] text-slate-400 dark:text-slate-500 text-center leading-relaxed">
            آمار این صفحه کاملاً تجمیعی و ناشناس است و هیچ اطلاعات شخصی یا جزئیات تراکنش‌ها نمایش داده نمی‌شود.
          </p>
        </div>
      </div>
    );
  }

  const totalDownloadClicks = stats.downloads.reduce((sum, item) => sum + item.value, 0);

  const platformRows = [
    {
      id: 'twa_apk',
      label: 'اپلیکیشن اندروید (APK / TWA)',
      icon: Smartphone,
      stat: stats.platforms.twa_apk,
      barColor: 'bg-teal-600',
    },
    {
      id: 'pwa',
      label: 'وب‌اپ نصب‌شده (PWA)',
      icon: Layers,
      stat: stats.platforms.pwa,
      barColor: 'bg-sky-600',
    },
    {
      id: 'web',
      label: 'مرورگر وب (Web)',
      icon: Globe,
      stat: stats.platforms.web,
      barColor: 'bg-slate-500 dark:bg-slate-400',
    },
  ];

  return (
    <div
      dir="rtl"
      className="min-h-screen bg-stone-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-10"
    >
      {/* Header */}
      <header className="sticky top-0 z-20 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-stone-200 dark:border-slate-800">
        <div className="max-w-5xl mx-auto px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-teal-600 text-white flex items-center justify-center shrink-0">
              <BarChart3 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 truncate">
                پنل آمار هم‌حساب
              </h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                بروزرسانی: {formatPersianDateTime(stats.generatedAt)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsDark((prev) => !prev)}
              className="w-9 h-9 rounded-xl bg-stone-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center hover:bg-stone-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              aria-label="تغییر حالت نمایش"
              title="تغییر حالت نمایش"
            >
              {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={handleRefresh}
              disabled={isLoading}
              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>بروزرسانی</span>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-stone-100 dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-slate-700 dark:text-slate-200 hover:text-rose-600 dark:hover:text-rose-400 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>خروج</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 pt-5 space-y-5">
        {errorMessage && (
          <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-700 dark:text-rose-300">
            {errorMessage}
          </div>
        )}

        {/* Privacy notice */}
        <div className="px-4 py-2.5 rounded-xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200/70 dark:border-teal-900/50 flex items-center gap-2 text-xs text-teal-800 dark:text-teal-300">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>
            حریم خصوصی محفوظ است: تمام شاخص‌های زیر صرفاً آمار عددی تجمیعی بدون نام گروه، عنوان هزینه یا مشخصات افراد هستند.
          </span>
        </div>

        {/* KPI Cards */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {/* Groups KPI */}
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                گروه‌ها
              </span>
              <Users className="w-4 h-4 text-teal-600 dark:text-teal-400" />
            </div>
            <div className="text-2xl font-extrabold text-slate-900 dark:text-slate-100">
              {formatCount(stats.groups.total)}
            </div>
            <div className="pt-2 border-t border-stone-100 dark:border-slate-800 space-y-1 text-xs text-slate-600 dark:text-slate-300">
              <div className="flex justify-between">
                <span>فعال (۳۰ روز اخیر):</span>
                <strong className="text-teal-700 dark:text-teal-400">
                  {formatCount(stats.groups.activeLast30d)}
                </strong>
              </div>
              <div className="flex justify-between">
                <span>جدید ۷ روز اخیر:</span>
                <strong>{formatCount(stats.groups.newLast7d)}</strong>
              </div>
              <div className="flex justify-between">
                <span>جدید ۳۰ روز اخیر:</span>
                <strong>{formatCount(stats.groups.newLast30d)}</strong>
              </div>
            </div>
          </div>

          {/* Transactions KPI */}
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                تراکنش‌ها (غیرحذفی)
              </span>
              <Activity className="w-4 h-4 text-teal-600 dark:text-teal-400" />
            </div>
            <div className="text-2xl font-extrabold text-slate-900 dark:text-slate-100">
              {formatCount(stats.transactions.total)}
            </div>
            <div className="pt-2 border-t border-stone-100 dark:border-slate-800 space-y-1 text-xs text-slate-600 dark:text-slate-300">
              <div className="flex justify-between">
                <span>۲۴ ساعت اخیر:</span>
                <strong className="text-teal-700 dark:text-teal-400">
                  {formatCount(stats.transactions.last24h)}
                </strong>
              </div>
              <div className="flex justify-between">
                <span>۷ روز اخیر:</span>
                <strong>{formatCount(stats.transactions.last7d)}</strong>
              </div>
              <div className="flex justify-between">
                <span>۳۰ روز اخیر:</span>
                <strong>{formatCount(stats.transactions.last30d)}</strong>
              </div>
            </div>
          </div>

          {/* Active Devices KPI */}
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                دستگاه‌های فعال
              </span>
              <Smartphone className="w-4 h-4 text-teal-600 dark:text-teal-400" />
            </div>
            <div className="text-2xl font-extrabold text-slate-900 dark:text-slate-100">
              {formatCount(stats.devices.total)}
              <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500 mr-1.5">
                یکتا
              </span>
            </div>
            <div className="pt-2 border-t border-stone-100 dark:border-slate-800 space-y-1 text-xs text-slate-600 dark:text-slate-300">
              <div className="flex justify-between">
                <span>روزانه (DAU):</span>
                <strong className="text-teal-700 dark:text-teal-400">
                  {formatCount(stats.devices.dau)}
                </strong>
              </div>
              <div className="flex justify-between">
                <span>هفتگی (WAU):</span>
                <strong>{formatCount(stats.devices.wau)}</strong>
              </div>
              <div className="flex justify-between">
                <span>ماهانه (MAU):</span>
                <strong>{formatCount(stats.devices.mau)}</strong>
              </div>
            </div>
          </div>

          {/* Download Counters KPI */}
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                کلیک‌های دانلود
              </span>
              <Download className="w-4 h-4 text-teal-600 dark:text-teal-400" />
            </div>
            <div className="text-2xl font-extrabold text-slate-900 dark:text-slate-100">
              {formatCount(totalDownloadClicks)}
            </div>
            <div className="pt-2 border-t border-stone-100 dark:border-slate-800 space-y-1 text-xs text-slate-600 dark:text-slate-300">
              {stats.downloads.length === 0 ? (
                <p className="text-[11px] text-slate-400 dark:text-slate-500">
                  هنوز کلیکی در شمارنده دانلود ثبت نشده است.
                </p>
              ) : (
                stats.downloads.map((item) => (
                  <div key={item.key} className="flex justify-between gap-2">
                    <span className="truncate">
                      {DOWNLOAD_LABELS[item.key] || item.key}:
                    </span>
                    <strong className="shrink-0">{formatCount(item.value)}</strong>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>

        {/* Platform Breakdown */}
        <section className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
              تفکیک پلتفرم کاربران
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              بر اساس {formatCount(stats.devices.total)} دستگاه یکتا
            </span>
          </div>

          <div className="space-y-3.5">
            {platformRows.map((row) => {
              const Icon = row.icon;
              return (
                <div key={row.id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200">
                      <Icon className="w-4 h-4 text-slate-400" />
                      <span>{row.label}</span>
                    </div>
                    <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                      <span className="font-bold">{formatCount(row.stat.count)} دستگاه</span>
                      <span className="text-slate-400">({formatPercentFa(row.stat.percent)})</span>
                    </div>
                  </div>
                  <div className="h-2 w-full rounded-full bg-stone-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${row.barColor}`}
                      style={{ width: `${Math.min(100, Math.max(0, row.stat.percent))}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 14-Day Trend Table */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-stone-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
              روند ۱۴ روز اخیر
            </h2>
            <span className="text-[11px] text-slate-400 dark:text-slate-500">
              تاریخ شمسی (روزانه)
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right">
              <thead>
                <tr className="bg-stone-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 border-b border-stone-200 dark:border-slate-800">
                  <th className="py-2.5 px-4 font-semibold">تاریخ</th>
                  <th className="py-2.5 px-4 font-semibold text-center">گروه جدید</th>
                  <th className="py-2.5 px-4 font-semibold text-center">تراکنش ثبت‌شده</th>
                  <th className="py-2.5 px-4 font-semibold text-center">دستگاه فعال</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-slate-800/80">
                {stats.dailyTrend.map((day, idx) => (
                  <tr
                    key={day.date}
                    className={
                      idx === 0
                        ? 'bg-teal-50/40 dark:bg-teal-950/20 font-semibold'
                        : 'hover:bg-stone-50/70 dark:hover:bg-slate-800/40'
                    }
                  >
                    <td className="py-2.5 px-4 whitespace-nowrap text-slate-800 dark:text-slate-200">
                      <span>{formatPersianNumericDate(day.date)}</span>
                      {idx === 0 && (
                        <span className="mr-1.5 text-[10px] font-bold text-teal-700 dark:text-teal-400">
                          (امروز)
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-center text-slate-700 dark:text-slate-300">
                      {formatCount(day.newGroups)}
                    </td>
                    <td className="py-2.5 px-4 text-center text-slate-700 dark:text-slate-300">
                      {formatCount(day.transactions)}
                    </td>
                    <td className="py-2.5 px-4 text-center text-slate-700 dark:text-slate-300">
                      {formatCount(day.activeDevices)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* User Password Recovery Support Card (Admin-Issued Temporary Password) */}
        <section className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 space-y-3.5">
          <div className="flex items-center gap-2 text-teal-700 dark:text-teal-400">
            <KeyRound className="w-4 h-4 shrink-0" />
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
              بازنشانی رمز عبور کاربر (صدور رمز موقت)
            </h2>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            اگر کاربری هم رمز عبور و هم کد بازیابی اضطراری خود را فراموش کرده است، شناسه ورود او (ایمیل، موبایل یا نام کاربری) را وارد کنید تا رمز موقت صادر شود. کاربر پس از ورود با این رمز ملزم به تعیین رمز جدید خواهد بود.
          </p>

          <form
            onSubmit={handleIssueTemporaryPassword}
            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
          >
            <input
              type="text"
              dir="ltr"
              value={targetIdentifier}
              onChange={(e) => setTargetIdentifier(e.target.value)}
              placeholder="ایمیل، موبایل یا نام کاربری کاربر"
              disabled={isIssuingTempPassword}
              className="flex-1 min-h-[42px] px-3.5 py-2 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-sm text-left text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
            <button
              type="submit"
              disabled={isIssuingTempPassword || !targetIdentifier.trim()}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-45 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0"
            >
              <KeyRound className="w-4 h-4" />
              <span>
                {isIssuingTempPassword ? 'در حال صدور...' : 'صدور رمز موقت'}
              </span>
            </button>
          </form>

          {tempPasswordError && (
            <div className="text-xs font-semibold px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300">
              {tempPasswordError}
            </div>
          )}

          {tempPasswordResult && (
            <div className="p-3.5 rounded-xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800/60 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-teal-800 dark:text-teal-300">
                  رمز موقت برای{' '}
                  <span className="font-mono" dir="ltr">
                    {tempPasswordResult.identifier}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setTempPasswordResult(null)}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-white/60 dark:hover:bg-slate-800 cursor-pointer"
                  aria-label="بستن"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-teal-200/80 dark:border-teal-800/70">
                <span
                  className="font-mono font-extrabold text-base tracking-wider text-slate-900 dark:text-slate-100 select-all"
                  dir="ltr"
                >
                  {tempPasswordResult.temporaryPassword}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyTempValue(
                        tempPasswordResult.temporaryPassword,
                        'pass'
                      )
                    }
                    className="min-h-[34px] px-2.5 py-1 rounded-lg bg-stone-100 dark:bg-slate-800 hover:bg-stone-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedTempType === 'pass' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-teal-600" />
                        <span>کپی شد</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>کپی رمز</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyTempValue(
                        `سلام!\nرمز عبور موقت شما در «هم‌حساب» برای شناسه ${tempPasswordResult.identifier}:\n\n${tempPasswordResult.temporaryPassword}\n\nپس از ورود با این رمز، برنامه از شما می‌خواهد رمز عبور جدید خودتان را انتخاب کنید.`,
                        'msg'
                      )
                    }
                    className="min-h-[34px] px-2.5 py-1 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedTempType === 'msg' ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>پیام کپی شد</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>کپی پیام ارسال</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                این رمز فقط همین یک‌بار نمایش داده می‌شود و در سرور به‌صورت رمزنگاری‌شده ذخیره شده است.
              </p>
            </div>
          )}
        </section>

        {/* Danger Zone: Full Database Wipe & Fresh Schema Rebuild */}
        <section className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/60 space-y-3.5">
          <div className="flex items-center gap-2 text-rose-700 dark:text-rose-400">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <h2 className="text-sm font-extrabold">
              پاک‌سازی کامل دیتابیس (شروع از صفر)
            </h2>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            تمام کاربران، گروه‌ها، تراکنش‌ها، اعلان‌ها و آمار دیتابیس D1 حذف و جداول با ساختار تازه ساخته می‌شوند. برای تأیید عبارت <strong dir="ltr" className="font-mono text-rose-600 dark:text-rose-400">RESET</strong> را وارد کنید.
          </p>

          <form
            onSubmit={handleResetDatabase}
            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
          >
            <input
              type="text"
              dir="ltr"
              value={resetConfirmText}
              onChange={(e) => setResetConfirmText(e.target.value)}
              placeholder="RESET"
              disabled={isResettingDb}
              className="flex-1 min-h-[42px] px-3.5 py-2 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-sm font-mono text-left"
            />
            <button
              type="submit"
              disabled={
                isResettingDb ||
                resetConfirmText.trim().toUpperCase() !== 'RESET'
              }
              className="min-h-[42px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-45 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0"
            >
              <Trash2 className="w-4 h-4" />
              <span>
                {isResettingDb ? 'در حال پاک‌سازی...' : 'پاک‌سازی کامل DB'}
              </span>
            </button>
          </form>

          {resetFeedback && (
            <div
              className={`text-xs font-semibold px-3 py-2 rounded-xl ${
                resetFeedback.isError
                  ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                  : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {resetFeedback.text}
            </div>
          )}
        </section>
      </main>
    </div>
  );
};
