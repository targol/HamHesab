import React from 'react';
import {
  Check,
  Compass,
  PlusSquare,
  Share,
  Smartphone,
  X,
} from 'lucide-react';

interface IOSInstallGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  isIOSNonSafari?: boolean;
}

export const IOSInstallGuideModal: React.FC<IOSInstallGuideModalProps> = ({
  isOpen,
  onClose,
  isIOSNonSafari = false,
}) => {
  if (!isOpen) return null;

  const steps = [
    {
      num: '۱',
      icon: Share,
      iconBg:
        'bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 border-sky-200/70 dark:border-sky-800/60',
      title: 'دکمه اشتراک‌گذاری (Share) را بزنید',
      detail: 'آیکون مربع با فلش رو به بالا در نوار پایین مرورگر Safari',
    },
    {
      num: '۲',
      icon: PlusSquare,
      iconBg:
        'bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400 border-teal-200/70 dark:border-teal-800/60',
      title: 'گزینه Add to Home Screen را انتخاب کنید',
      detail: 'کمی به پایین اسکرول کنید تا گزینه «افزودن به صفحه اصلی» را ببینید',
    },
    {
      num: '۳',
      icon: Check,
      iconBg:
        'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border-emerald-200/70 dark:border-emerald-800/60',
      title: 'دکمه Add (افزودن) را بزنید',
      detail: 'آیکون هم‌حساب روی صفحه اصلی آیفون اضافه و تمام‌صفحه اجرا می‌شود',
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/55 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ios-install-guide-title"
        className="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-stone-200 dark:border-slate-800 shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Grab Handle (Mobile) */}
        <div className="sm:hidden flex justify-center pt-2.5">
          <span className="w-10 h-1 rounded-full bg-stone-200 dark:bg-slate-700" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-3.5 border-b border-stone-100 dark:border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/icon.svg"
              alt="هم‌حساب"
              className="w-11 h-11 rounded-2xl shadow-xs border border-stone-200/80 dark:border-slate-700 shrink-0"
            />
            <div className="min-w-0">
              <h2
                id="ios-install-guide-title"
                className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 truncate"
              >
                نصب هم‌حساب روی آیفون
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-0.5">
                <Compass className="w-3 h-3 text-teal-600 dark:text-teal-400 shrink-0" />
                <span>از طریق مرورگر Safari · رایگان و تمام‌صفحه</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-stone-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            aria-label="بستن راهنمای نصب آیفون"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Helpful Hint When Opened Inside Non-Safari iOS Browser (Telegram, Chrome, etc.) */}
          {isIOSNonSafari && (
            <div className="px-3.5 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-900/60 flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200 leading-relaxed">
              <Smartphone className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>
                برای نصب روی آیفون، ابتدا این لینک را در مرورگر{' '}
                <strong dir="ltr">Safari</strong> باز کنید.
              </span>
            </div>
          )}

          {/* 3 Clean Visual Steps */}
          <ol className="space-y-3">
            {steps.map((step) => {
              const Icon = step.icon;
              return (
                <li
                  key={step.num}
                  className="flex items-start gap-3 p-3 rounded-2xl bg-stone-50/90 dark:bg-slate-800/55 border border-stone-200/70 dark:border-slate-800"
                >
                  <div
                    className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${step.iconBg}`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                      <span className="text-teal-700 dark:text-teal-400 font-extrabold">
                        {step.num}.
                      </span>
                      <span>{step.title}</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      {step.detail}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>

          {/* Minimal Safari Toolbar Visual Cue */}
          <div className="rounded-2xl bg-stone-100/80 dark:bg-slate-800/70 border border-stone-200/70 dark:border-slate-700/70 px-4 py-2.5 flex items-center justify-between text-slate-400 dark:text-slate-500">
            <span className="text-[10px] font-medium">نوار پایین Safari</span>
            <div className="flex items-center gap-3" aria-hidden="true">
              <span className="w-1.5 h-1.5 rounded-full bg-stone-300 dark:bg-slate-600" />
              <span className="w-7 h-7 rounded-xl bg-sky-500/15 dark:bg-sky-400/15 text-sky-600 dark:text-sky-400 ring-1 ring-sky-500/40 flex items-center justify-center">
                <Share className="w-3.5 h-3.5" />
              </span>
              <span className="w-1.5 h-1.5 rounded-full bg-stone-300 dark:bg-slate-600" />
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[44px] rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer"
          >
            متوجه شدم
          </button>
        </div>
      </div>
    </div>
  );
};
