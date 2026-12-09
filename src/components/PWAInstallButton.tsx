import React, { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleTrigger = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuideModal(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleTrigger}
        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-teal-50 dark:bg-teal-950/40 hover:bg-teal-100 dark:hover:bg-teal-900/60 border border-teal-200 dark:border-teal-800 text-teal-800 dark:text-teal-300 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
        title="نصب اپلیکیشن هم‌حساب روی صفحه اصلی موبایل یا دسکتاپ"
      >
        <Download className="w-3.5 h-3.5" />
        <span>نصب اپلیکیشن (PWA)</span>
      </button>

      {showGuideModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
          onClick={() => setShowGuideModal(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-stone-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Smartphone className="w-5 h-5 text-teal-600 dark:text-teal-400" />
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  نصب «هم‌حساب» روی صفحه اصلی گوشی
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {isIOS ? (
                <>
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    راهنمای نصب در آیفون و آیپد (Safari):
                  </p>
                  <ol className="list-decimal list-inside space-y-2">
                    <li>
                      در نوار پایین مرورگر سافاری، روی دکمه{' '}
                      <strong className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400">
                        <Share className="w-3.5 h-3.5 inline" /> Share
                      </strong>{' '}
                      بزنید.
                    </li>
                    <li>
                      منو را به بالا بکشید و گزینه{' '}
                      <strong>Add to Home Screen</strong> را انتخاب کنید.
                    </li>
                    <li>
                      در بالا روی دکمه <strong>Add</strong> بزنید تا آیکون «هم‌حساب» به صفحه اصلی اضافه شود.
                    </li>
                  </ol>
                </>
              ) : (
                <>
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    راهنمای نصب در اندروید و دسکتاپ (Chrome / Edge):
                  </p>
                  <ol className="list-decimal list-inside space-y-2">
                    <li>
                      از منوی مرورگر (سه نقطه بالا)، گزینه{' '}
                      <strong>Install App</strong> یا{' '}
                      <strong>Add to Home screen</strong> را انتخاب کنید.
                    </li>
                    <li>
                      یا در نوار آدرس مرورگر روی آیکون نصب کلیک نمایید تا هم‌حساب به صورت تمام‌صفحه و مستقل نصب شود.
                    </li>
                  </ol>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              className="w-full min-h-[42px] rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold transition-colors"
            >
              متوجه شدم
            </button>
          </div>
        </div>
      )}
    </>
  );
};
