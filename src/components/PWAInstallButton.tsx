import React, { useState } from 'react';
import { Download, Smartphone } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { IOSInstallGuideModal } from './IOSInstallGuideModal';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, isIOSNonSafari, install } =
    usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  // Hide automatically when already running as an installed standalone PWA
  if (isInstalled) {
    return null;
  }

  return (
    <>
      {isInstallable ? (
        <button
          type="button"
          onClick={install}
          className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-teal-50 dark:bg-teal-950/40 hover:bg-teal-100/80 dark:hover:bg-teal-950/70 border border-teal-500/50 text-teal-800 dark:text-teal-300 text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          title="نصب اپلیکیشن هم‌حساب"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>نصب اپلیکیشن</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-stone-50 dark:bg-slate-800/70 hover:bg-stone-100 dark:hover:bg-slate-800 border border-stone-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          title="راهنمای نصب هم‌حساب روی آیفون (Safari)"
        >
          <Smartphone className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
          <span>{isIOS ? 'نصب روی آیفون (Safari)' : 'راهنمای نصب روی آیفون'}</span>
        </button>
      )}

      <IOSInstallGuideModal
        isOpen={showIOSGuide}
        onClose={() => setShowIOSGuide(false)}
        isIOSNonSafari={isIOSNonSafari}
      />
    </>
  );
};
