import React from 'react';
import { Home, Send } from 'lucide-react';

interface DeveloperCreditProps {
  compact?: boolean;
}

export const DeveloperCredit: React.FC<DeveloperCreditProps> = ({
  compact = false,
}) => {
  return (
    <div
      className={
        compact
          ? 'flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-[11px] text-slate-500 dark:text-slate-400'
          : 'pt-6 pb-2 flex flex-col items-center justify-center gap-2 text-center text-[11px] text-slate-400 dark:text-slate-500'
      }
    >
      <span className="font-medium">
        توسعه‌یافته توسط{' '}
        <strong className="font-bold text-slate-600 dark:text-slate-300">
          ترگل مسعود
        </strong>
      </span>

      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
        <a
          href="https://t.me/targolmasoud"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400 hover:text-teal-800 dark:hover:text-teal-300 font-semibold transition-colors"
        >
          <Send className="w-3 h-3 shrink-0" />
          <span dir="ltr">@targolmasoud</span>
        </a>

        <span className="text-stone-300 dark:text-slate-700" aria-hidden="true">
          ·
        </span>

        <a
          href="https://t.me/barzokhouselodge"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400 hover:text-teal-800 dark:hover:text-teal-300 font-semibold transition-colors"
        >
          <Home className="w-3 h-3 shrink-0" />
          <span>خانه برزک</span>
        </a>
      </div>
    </div>
  );
};
