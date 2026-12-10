import React, { useState } from 'react';
import { Check, Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showFallbackHint, setShowFallbackHint] = useState(false);

  // 1. If already running in standalone/installed mode, show subtle badge
  if (isInstalled) {
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
        <Check className="w-3.5 h-3.5 shrink-0" />
        <span>اپلیکیشن نصب شده است</span>
      </span>
    );
  }

  const handleInstallClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowFallbackHint((prev) => !prev);
    }
  };

  return (
    <div className="space-y-2 w-full sm:w-auto">
      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={handleInstallClick}
          className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-2xs"
          title="نصب اپلیکیشن هم‌حساب"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>نصب اپلیکیشن</span>
        </button>
      </div>

      {showFallbackHint && (
        <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-teal-700 dark:text-teal-400">
              {isIOS ? 'راهنمای نصب در iOS (Safari):' : 'راهنمای نصب در مرورگر:'}
            </span>
            <button
              type="button"
              onClick={() => setShowFallbackHint(false)}
              className="w-6 h-6 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-stone-100 dark:hover:bg-slate-800"
              aria-label="بستن راهنما"
              title="بستن"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {isIOS ? (
            <div className="space-y-1.5 leading-relaxed">
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-teal-600">۱.</span>
                <span>
                  دکمه{' '}
                  <strong className="inline-flex items-center gap-0.5 text-teal-700 dark:text-teal-400">
                    <Share className="w-3 h-3 inline" /> Share
                  </strong>{' '}
                  پایین صفحه را بزنید
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-teal-600">۲.</span>
                <span>
                  گزینه <strong>Add to Home Screen</strong> را انتخاب کنید
                </span>
              </div>
            </div>
          ) : (
            <p className="leading-relaxed">
              از منوی سه‌نقطه مرورگر گزینه <strong>Install app</strong> یا{' '}
              <strong>Add to Home screen</strong> را بزنید.
            </p>
          )}
        </div>
      )}
    </div>
  );
};
