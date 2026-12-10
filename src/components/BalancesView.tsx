import React, { useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Scale,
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
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start w-full max-w-full overflow-x-hidden">
      {/* Column 1: Visual Member Balance Bars */}
      <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 p-4 sm:p-6 space-y-4 min-w-0 overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-stone-100 dark:border-slate-800 pb-3.5 min-w-0">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Scale className="w-5 h-5 text-teal-600 dark:text-teal-400 shrink-0" />
              <span className="truncate">تراز مالی اعضا</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              پرداختی‌ها منهای سهم مصرفی در ارز پایه ({group.baseCurrency})
            </p>
          </div>

          <button
            type="button"
            onClick={handleCopySummary}
            className="w-9 h-9 rounded-xl bg-stone-100 dark:bg-slate-800 hover:bg-stone-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
            aria-label="کپی متن خلاصه صورت‌حساب"
            title="کپی متن خلاصه صورت‌حساب"
          >
            {copiedSummary ? (
              <Check className="w-4 h-4 text-emerald-600" />
            ) : (
              <Copy className="w-4 h-4" />
            )}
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
        <div className="border-b border-stone-100 dark:border-slate-800 pb-3.5">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Wallet className="w-5 h-5 text-teal-600 dark:text-teal-400 shrink-0" />
            <span className="truncate">پیشنهاد تسویه (کمترین تراکنش)</span>
          </h2>
        </div>

        {settlements.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <CheckCircle2 className="w-10 h-10 text-emerald-600 dark:text-emerald-400 mx-auto" />
            <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
              همه حساب‌های گروه تسویه است!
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

                  <button
                    type="button"
                    onClick={() => onMarkSettlementPaid(s)}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold flex items-center gap-1 transition-colors shadow-xs whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>ثبت تسویه</span>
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
