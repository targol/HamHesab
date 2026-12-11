import React, { useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Image as ImageIcon,
  Loader2,
  Scale,
  Share2,
  Wallet,
  X,
} from 'lucide-react';
import { Group, MemberBalance, SuggestedSettlement } from '../types';
import { formatCurrency } from '../utils/formatters';
import { buildPersianShareSummaryText } from '../utils/financeEngine';
import { renderSettlementSummaryPng } from '../utils/settlementImageExport';

interface BalancesViewProps {
  group: Group;
  balances: MemberBalance[];
  settlements: SuggestedSettlement[];
  totalGroupExpenseBase: number;
  onMarkSettlementPaid: (settlement: SuggestedSettlement) => void;
}

export const BalancesView: React.FC<BalancesViewProps> = ({
  group,
  balances,
  settlements,
  totalGroupExpenseBase,
  onMarkSettlementPaid,
}) => {
  const [isShareSheetOpen, setIsShareSheetOpen] = useState(false);
  const [shareFeedback, setShareFeedback] = useState('');
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);

  const maxAbsBalance = Math.max(
    1,
    ...balances.map((b) => Math.abs(b.netBalanceBase))
  );

  const triggerFeedback = (message: string) => {
    setShareFeedback(message);
    setTimeout(() => setShareFeedback(''), 2500);
  };

  const getSummaryText = () =>
    buildPersianShareSummaryText(
      group,
      balances,
      settlements,
      totalGroupExpenseBase
    );

  const copyTextToClipboard = async (text: string): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      try {
        const area = document.createElement('textarea');
        area.value = text;
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(area);
        return ok;
      } catch {
        return false;
      }
    }
  };

  const handleCopyText = async () => {
    const ok = await copyTextToClipboard(getSummaryText());
    triggerFeedback(ok ? 'متن خلاصه کپی شد' : 'خطا در کپی متن');
  };

  const handleShareText = async () => {
    const text = getSummaryText();
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `خلاصه تسویه ${group.name}`,
          text,
        });
        setIsShareSheetOpen(false);
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }
    await handleCopyText();
  };

  const downloadPngBlob = (blob: Blob, fileName: string) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const handleShareOrSaveImage = async (forceDownload = false) => {
    if (isGeneratingImage) return;
    setIsGeneratingImage(true);
    try {
      const rendered = await renderSettlementSummaryPng(
        group,
        settlements,
        totalGroupExpenseBase
      );

      if (
        !forceDownload &&
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [rendered.file] })
      ) {
        try {
          await navigator.share({
            title: `خلاصه تسویه ${group.name}`,
            files: [rendered.file],
          });
          setIsShareSheetOpen(false);
          return;
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') return;
        }
      }

      downloadPngBlob(rendered.blob, rendered.fileName);
      triggerFeedback('تصویر خلاصه ذخیره شد');
    } catch {
      triggerFeedback('خطا در ساخت تصویر');
    } finally {
      setIsGeneratingImage(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start w-full max-w-full overflow-x-hidden">
      {/* Column 1: Visual Member Balance Bars */}
      <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 p-4 sm:p-6 space-y-4 min-w-0 overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-stone-100 dark:border-slate-800 pb-3 min-w-0">
          <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2 min-w-0">
            <Scale className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
            <span className="truncate">تراز اعضا</span>
          </h2>

          <button
            type="button"
            onClick={() => {
              setShareFeedback('');
              setIsShareSheetOpen(true);
            }}
            className="w-10 h-10 rounded-xl bg-stone-100 dark:bg-slate-800 hover:bg-stone-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
            aria-label="اشتراک‌گذاری خلاصه تسویه"
            title="اشتراک‌گذاری"
          >
            <Share2 className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3.5">
          {balances.map((b) => {
            const isCreditor = b.netBalanceBase > 0;
            const isDebtor = b.netBalanceBase < 0;
            const barWidthPercent = Math.min(
              100,
              Math.max(
                4,
                Math.round((Math.abs(b.netBalanceBase) / maxAbsBalance) * 100)
              )
            );
            const isMe = b.memberId === group.activeMemberId;

            return (
              <div
                key={b.memberId}
                className="p-3.5 rounded-xl bg-stone-50/80 dark:bg-slate-800/40 border border-stone-200/70 dark:border-slate-800 space-y-2.5 min-w-0"
              >
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-bold text-sm sm:text-base text-slate-900 dark:text-slate-100 truncate">
                      {b.memberName}
                    </span>
                    {isMe && (
                      <span className="text-xs text-teal-700 dark:text-teal-400 font-medium shrink-0">
                        (من)
                      </span>
                    )}
                    {b.isArchived && (
                      <span className="text-xs text-slate-400 shrink-0">
                        · بایگانی
                      </span>
                    )}
                  </div>

                  <div className="text-left shrink-0">
                    <span
                      className={`text-sm sm:text-base font-bold tabular-nums ${
                        isCreditor
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : isDebtor
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {isCreditor
                        ? `+${formatCurrency(b.netBalanceBase, group.baseCurrency)}`
                        : isDebtor
                        ? `-${formatCurrency(Math.abs(b.netBalanceBase), group.baseCurrency)}`
                        : '۰ (تسویه)'}
                    </span>
                  </div>
                </div>

                {/* Visual Balance Bar */}
                <div className="w-full h-2 bg-stone-200/80 dark:bg-slate-700/70 rounded-full overflow-hidden flex">
                  {b.netBalanceBase === 0 ? (
                    <div className="h-full w-1 bg-slate-400 rounded-full" />
                  ) : (
                    <div
                      style={{ width: `${barWidthPercent}%` }}
                      className={`h-full rounded-full transition-all duration-300 ${
                        isCreditor
                          ? 'bg-emerald-600 dark:bg-emerald-500'
                          : 'bg-rose-600 dark:bg-rose-500'
                      }`}
                    />
                  )}
                </div>

                {/* Paid vs Consumed Metadata */}
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  <span>
                    پرداختی: {formatCurrency(b.totalPaidBase, group.baseCurrency)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    سهم: {formatCurrency(b.totalShareBase, group.baseCurrency)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Column 2: Minimum Transactions Debt Simplification */}
      <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 p-4 sm:p-6 space-y-4 min-w-0 overflow-hidden">
        <div className="border-b border-stone-100 dark:border-slate-800 pb-3">
          <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Wallet className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
            <span className="truncate">پیشنهاد تسویه</span>
          </h2>
        </div>

        {settlements.length === 0 ? (
          <div className="py-8 text-center space-y-2">
            <CheckCircle2 className="w-9 h-9 text-emerald-600 dark:text-emerald-400 mx-auto" />
            <div className="text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200">
              تسویه است
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {settlements.map((s, idx) => (
              <div
                key={`${s.fromMemberId}-${s.toMemberId}-${idx}`}
                className="p-3.5 rounded-xl bg-stone-50 dark:bg-slate-800/50 border border-stone-200 dark:border-slate-800 space-y-2.5 min-w-0"
              >
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-slate-100 min-w-0">
                    <span className="text-rose-600 dark:text-rose-400 truncate">
                      {s.fromMemberName}
                    </span>
                    <ArrowLeft className="w-4 h-4 text-slate-400 shrink-0" />
                    <span className="text-emerald-700 dark:text-emerald-400 truncate">
                      {s.toMemberName}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1 min-w-0">
                  <div className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 tabular-nums truncate">
                    {formatCurrency(s.amountBase, group.baseCurrency)}
                  </div>

                  {!group.isArchived && (
                    <button
                      type="button"
                      onClick={() => onMarkSettlementPaid(s)}
                      className="min-h-[36px] px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold flex items-center gap-1 transition-colors shadow-xs whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>تسویه</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Minimalist Share Bottom Sheet */}
      {isShareSheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
          onClick={() => setIsShareSheetOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 shadow-2xl pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-4 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Mobile drag handle */}
            <div className="w-10 h-1 rounded-full bg-stone-300 dark:bg-slate-700 mx-auto mt-2.5 sm:hidden" />

            <div className="flex items-center justify-between px-4 py-3 border-b border-stone-100 dark:border-slate-800">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                <Share2 className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                <span>اشتراک‌گذاری خلاصه تسویه</span>
              </div>
              <button
                type="button"
                onClick={() => setIsShareSheetOpen(false)}
                className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-stone-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="بستن"
                title="بستن"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-2.5">
              {/* Option 1: Share / Copy Text */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleShareText}
                  className="flex-1 min-h-[48px] px-3.5 py-2.5 rounded-xl bg-stone-50 dark:bg-slate-800/70 hover:bg-stone-100 dark:hover:bg-slate-800 border border-stone-200 dark:border-slate-700 flex items-center gap-3 text-right transition-colors cursor-pointer"
                >
                  <span className="w-9 h-9 rounded-lg bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400 flex items-center justify-center shrink-0">
                    <FileText className="w-4 h-4" />
                  </span>
                  <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                    ارسال / کپی متن
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleCopyText}
                  className="w-12 h-12 rounded-xl bg-stone-100 dark:bg-slate-800 hover:bg-stone-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                  aria-label="کپی متن"
                  title="کپی متن"
                >
                  <Copy className="w-4 h-4" />
                </button>
              </div>

              {/* Option 2: Share / Save PNG Image */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isGeneratingImage}
                  onClick={() => handleShareOrSaveImage(false)}
                  className="flex-1 min-h-[48px] px-3.5 py-2.5 rounded-xl bg-stone-50 dark:bg-slate-800/70 hover:bg-stone-100 dark:hover:bg-slate-800 border border-stone-200 dark:border-slate-700 disabled:opacity-50 flex items-center gap-3 text-right transition-colors cursor-pointer"
                >
                  <span className="w-9 h-9 rounded-lg bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400 flex items-center justify-center shrink-0">
                    {isGeneratingImage ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <ImageIcon className="w-4 h-4" />
                    )}
                  </span>
                  <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                    {isGeneratingImage
                      ? 'در حال ساخت تصویر...'
                      : 'ارسال / ذخیره تصویر'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={isGeneratingImage}
                  onClick={() => handleShareOrSaveImage(true)}
                  className="w-12 h-12 rounded-xl bg-stone-100 dark:bg-slate-800 hover:bg-stone-200 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                  aria-label="ذخیره تصویر"
                  title="ذخیره تصویر"
                >
                  <Download className="w-4 h-4" />
                </button>
              </div>

              {shareFeedback && (
                <div className="pt-1 text-center text-xs font-semibold text-teal-700 dark:text-teal-400">
                  {shareFeedback}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
