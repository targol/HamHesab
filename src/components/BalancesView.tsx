import React, { useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Scale,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { Group, MemberBalance, SuggestedSettlement } from '../types';
import { formatCurrency } from '../utils/formatters';
import { buildPersianShareSummaryText } from '../utils/financeEngine';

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
  const [copiedSummary, setCopiedSummary] = useState(false);

  const maxAbsBalance = Math.max(
    1,
    ...balances.map((b) => Math.abs(b.netBalanceBase))
  );

  const handleCopySummary = async () => {
    const text = buildPersianShareSummaryText(
      group,
      balances,
      settlements,
      totalGroupExpenseBase
    );
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2500);
    } catch {
      // Fallback
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Column 1: Visual Member Balance Bars (7 cols on desktop) */}
      <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 dark:border-slate-800 pb-4">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Scale className="w-5 h-5 text-teal-600 dark:text-teal-400" />
              <span>تراز مالی اعضا (طلبکار و بدهکار)</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              محاسبه شده بر اساس مجموع پرداختی‌ها منهای سهم مصرفی هر عضو در ارز پایه (
              {group.baseCurrency})
            </p>
          </div>

          <button
            type="button"
            onClick={handleCopySummary}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-stone-100 dark:bg-slate-800 hover:bg-stone-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            {copiedSummary ? (
              <>
                <Check className="w-4 h-4 text-emerald-600" />
                <span>کپی شد! آماده ارسال در تلگرام/واتساپ</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                <span>کپی متن خلاصه صورت‌حساب</span>
              </>
            )}
          </button>
        </div>

        <div className="space-y-4">
          {balances.map((b) => {
            const isCreditor = b.netBalanceBase > 0;
            const isDebtor = b.netBalanceBase < 0;
            const barWidthPercent = Math.min(
              100,
              Math.max(4, Math.round((Math.abs(b.netBalanceBase) / maxAbsBalance) * 100))
            );
            const isMe = b.memberId === group.activeMemberId;

            return (
              <div
                key={b.memberId}
                className="p-4 rounded-xl bg-stone-50/80 dark:bg-slate-800/40 border border-stone-200/70 dark:border-slate-800 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm sm:text-base text-slate-900 dark:text-slate-100">
                      {b.memberName}
                    </span>
                    {isMe && (
                      <span className="text-xs text-teal-700 dark:text-teal-400 font-medium">
                        · حساب من
                      </span>
                    )}
                    {b.isArchived && (
                      <span className="text-xs text-slate-400">· بایگانی‌شده</span>
                    )}
                  </div>

                  <div className="text-left">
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
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {isCreditor
                        ? 'طلبکار از گروه'
                        : isDebtor
                        ? 'بدهکار به گروه'
                        : 'بی‌حساب'}
                    </div>
                  </div>
                </div>

                {/* Visual Balance Bar (Green = Creditor, Red = Debtor) */}
                <div className="w-full h-2.5 bg-stone-200/80 dark:bg-slate-700/70 rounded-full overflow-hidden flex">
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

                {/* Paid vs Consumed Metadata (Clean Unboxed Text with · Separator) */}
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  <span>
                    پرداختی از جیب: {formatCurrency(b.totalPaidBase, group.baseCurrency)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    سهم مصرفی کل: {formatCurrency(b.totalShareBase, group.baseCurrency)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Column 2: Minimum Transactions Debt Simplification (5 cols on desktop) */}
      <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
        <div className="border-b border-stone-100 dark:border-slate-800 pb-4">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Wallet className="w-5 h-5 text-teal-600 dark:text-teal-400" />
            <span>ساده‌سازی بدهی‌ها (کمترین تراکنش)</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            الگوریتم بهینه‌سازی هم‌حساب، پیچیده‌ترین بدهی‌های گروهی را با کمترین تعداد کارت‌به‌کارت تسویه می‌کند.
          </p>
        </div>

        {settlements.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <CheckCircle2 className="w-10 h-10 text-emerald-600 dark:text-emerald-400 mx-auto" />
            <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
              همه حساب‌های گروه کاملاً تسویه شده است!
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              هیچ عضوی به عضو دیگر بدهی ندارد.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {settlements.map((s, idx) => (
              <div
                key={`${s.fromMemberId}-${s.toMemberId}-${idx}`}
                className="p-4 rounded-xl bg-stone-50 dark:bg-slate-800/50 border border-stone-200 dark:border-slate-800 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                    <span className="text-rose-600 dark:text-rose-400">{s.fromMemberName}</span>
                    <ArrowLeft className="w-4 h-4 text-slate-400 shrink-0" />
                    <span className="text-emerald-700 dark:text-emerald-400">
                      {s.toMemberName}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    انتقال پیشنهادی #{idx + 1}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">مبلغ قابل پرداخت:</div>
                    <div className="text-base font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                      {formatCurrency(s.amountBase, group.baseCurrency)}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onMarkSettlementPaid(s)}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-xs whitespace-nowrap shrink-0"
                  >
                    <Check className="w-4 h-4" />
                    <span>ثبت به عنوان تسویه‌شده</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
