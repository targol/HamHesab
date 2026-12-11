import React, { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowLeftRight,
  ArrowUpRight,
  BarChart3,
  ChevronDown,
  ChevronUp,
  Minus,
  PieChart as PieChartIcon,
  Receipt,
  ShieldCheck,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Group, Transaction, UserProfile } from '../types';
import {
  PERSIAN_MONTHS,
  PERSIAN_MONTH_NAMES,
  PERSIAN_YEARS,
  dateToPersianMonthKey,
  formatCurrency,
  formatMemberDisplayName,
  formatPersianNumericDate,
  getCategoryMeta,
  getGroupCategories,
  toPersianDigits,
} from '../utils/formatters';
import {
  calculateAnnualMonthlyTrend,
  calculateCategoryBreakdown,
  calculateMonthOverMonthComparison,
  getTransactionMonthKey,
} from '../utils/financeEngine';
import { UserAvatar } from './UserAvatar';

interface AnalyticsAndRecurringViewProps {
  group: Group;
  currentUser: UserProfile;
  transactions: Transaction[];
  totalGroupExpenseBase: number;
  myTotalShareBase: number;
  persianMonthFilter: string;
  onChangeMonthFilter: (monthKey: string) => void;
}

/**
 * Formats a monthKey like "1405-09" into compact Persian numeric form "۱۴۰۵/۰۹"
 * so mobile selectors, charts, and table headers never wrap or collide.
 */
function formatNumericMonthKey(monthKey: string): string {
  if (!monthKey || monthKey === 'all') return 'همه دوره‌ها';
  const [y, m] = monthKey.split('-');
  if (!y || !m) return toPersianDigits(monthKey);
  return toPersianDigits(`${y}/${m.padStart(2, '0')}`);
}

function getPreviousMonthKey(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const y = parseInt(yStr || '1405', 10);
  const m = parseInt(mStr || '9', 10);
  if (m <= 1) {
    return `${y - 1}-12`;
  }
  return `${y}-${String(m - 1).padStart(2, '0')}`;
}

function getMemberBaseAmountsInTx(
  tx: Transaction,
  memberId: string
): { paidBase: number; shareBase: number; isInvolved: boolean } {
  const rate = tx.exchangeRate > 0 ? tx.exchangeRate : 1;
  const paidRaw = tx.payers
    .filter((p) => p.memberId === memberId)
    .reduce((sum, p) => sum + p.amount, 0);
  const shareRaw = tx.splits
    .filter((s) => s.memberId === memberId)
    .reduce((sum, s) => sum + s.amount, 0);

  const paidBase = Math.round(paidRaw * rate);
  const shareBase = Math.round(shareRaw * rate);
  const isInvolved =
    paidRaw > 0 || shareRaw > 0 || tx.createdByMemberId === memberId;

  return { paidBase, shareBase, isInvolved };
}

export const AnalyticsAndRecurringView: React.FC<
  AnalyticsAndRecurringViewProps
> = ({
  group,
  currentUser,
  transactions,
  totalGroupExpenseBase,
  myTotalShareBase,
  persianMonthFilter,
  onChangeMonthFilter,
}) => {
  const groupCategories = useMemo(() => getGroupCategories(group), [group]);

  const currentMonthKey = useMemo(
    () => dateToPersianMonthKey(new Date().toISOString().slice(0, 10)),
    []
  );
  const defaultYear = currentMonthKey.split('-')[0] || '1405';

  // Determine whether the current user is a Group Admin or Creator
  const myMemberObj = useMemo(
    () =>
      group.members.find((m) => m.linkedUserId === currentUser.userId) ||
      group.members.find((m) => m.id === group.activeMemberId),
    [group.members, group.activeMemberId, currentUser.userId]
  );

  const isGroupAdmin = useMemo(
    () =>
      group.creatorUserId === currentUser.userId ||
      Boolean(myMemberObj?.isAdmin),
    [group.creatorUserId, currentUser.userId, myMemberObj]
  );

  // Admin-only member inspection filter ('all' = all members, or a specific memberId)
  const [selectedAdminMemberId, setSelectedAdminMemberId] =
    useState<string>('all');

  // Keep selected member valid if group changes
  const effectiveMemberFilter =
    isGroupAdmin &&
    selectedAdminMemberId !== 'all' &&
    group.members.some((m) => m.id === selectedAdminMemberId)
      ? selectedAdminMemberId
      : 'all';

  // Annual & Monthly Trend + 2-Month Comparison collapsed by default (optional for household expenses)
  const [showMonthlyComparison, setShowMonthlyComparison] = useState(false);
  const [selectedYear, setSelectedYear] = useState<string>(defaultYear);
  const [trendCategoryFilter, setTrendCategoryFilter] = useState<string>('all');
  const [trendChartType, setTrendChartType] = useState<'bar' | 'line'>('bar');

  // Month-over-Month (MoM) Comparison state (numeric Persian months)
  const [compareMonthA, setCompareMonthA] = useState<string>(currentMonthKey);
  const [compareMonthB, setCompareMonthB] = useState<string>(() =>
    getPreviousMonthKey(currentMonthKey)
  );

  // All non-deleted transactions in this group for the selected period
  const periodTransactions = useMemo(() => {
    return transactions
      .filter(
        (t) =>
          t.groupId === group.id &&
          !t.isDeleted &&
          (persianMonthFilter === 'all' ||
            getTransactionMonthKey(t) === persianMonthFilter)
      )
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }, [transactions, group.id, persianMonthFilter]);

  // Admin: Per-member breakdown summary across the selected period
  const adminMemberSummaries = useMemo(() => {
    if (!isGroupAdmin) return [];
    return group.members.map((member) => {
      let totalPaidBase = 0;
      let totalShareBase = 0;
      let txCount = 0;

      for (const tx of periodTransactions) {
        const { paidBase, shareBase, isInvolved } = getMemberBaseAmountsInTx(
          tx,
          member.id
        );
        if (isInvolved) txCount += 1;
        if (tx.type === 'expense') {
          totalPaidBase += paidBase;
          totalShareBase += shareBase;
        } else if (tx.type === 'transfer') {
          totalPaidBase += paidBase;
          totalPaidBase -= shareBase;
        }
      }

      return {
        member,
        displayName: formatMemberDisplayName(member, group.members),
        totalPaidBase,
        totalShareBase,
        txCount,
        sharePercent:
          totalGroupExpenseBase > 0
            ? Math.round((totalShareBase / totalGroupExpenseBase) * 100)
            : 0,
      };
    });
  }, [isGroupAdmin, group.members, periodTransactions, totalGroupExpenseBase]);

  // Admin: Filtered transactions for the inspected member (or all members)
  const adminVisibleTransactions = useMemo(() => {
    if (!isGroupAdmin) return [];
    if (effectiveMemberFilter === 'all') return periodTransactions;
    return periodTransactions.filter(
      (tx) => getMemberBaseAmountsInTx(tx, effectiveMemberFilter).isInvolved
    );
  }, [isGroupAdmin, periodTransactions, effectiveMemberFilter]);

  const inspectedMemberObj =
    effectiveMemberFilter !== 'all'
      ? group.members.find((m) => m.id === effectiveMemberFilter)
      : undefined;

  const inspectedMemberName = inspectedMemberObj
    ? formatMemberDisplayName(inspectedMemberObj, group.members)
    : '';

  const inspectedMemberSummary = useMemo(
    () =>
      adminMemberSummaries.find(
        (item) => item.member.id === effectiveMemberFilter
      ),
    [adminMemberSummaries, effectiveMemberFilter]
  );

  // Category Breakdown: adapts when Admin selects a specific member
  const categoryBreakdown = useMemo(() => {
    if (effectiveMemberFilter === 'all') {
      return calculateCategoryBreakdown(group, transactions, persianMonthFilter);
    }

    const expenseTxs = periodTransactions.filter((t) => t.type === 'expense');
    const byCat = new Map<string, { amount: number; count: number }>();
    let memberTotal = 0;

    for (const tx of expenseTxs) {
      const { shareBase } = getMemberBaseAmountsInTx(tx, effectiveMemberFilter);
      if (shareBase <= 0) continue;
      memberTotal += shareBase;
      const meta = getCategoryMeta(tx.category, group);
      const prev = byCat.get(meta.id) || { amount: 0, count: 0 };
      byCat.set(meta.id, {
        amount: prev.amount + shareBase,
        count: prev.count + 1,
      });
    }

    return Array.from(byCat.entries())
      .map(([categoryId, data]) => {
        const meta = getCategoryMeta(categoryId, group);
        return {
          categoryId,
          nameFa: meta.nameFa,
          colorHex: meta.colorHex,
          iconName: meta.iconName || '📦',
          amountBase: Math.round(data.amount),
          percentage:
            memberTotal > 0 ? Math.round((data.amount / memberTotal) * 100) : 0,
          count: data.count,
        };
      })
      .sort((a, b) => b.amountBase - a.amountBase);
  }, [
    effectiveMemberFilter,
    group,
    transactions,
    persianMonthFilter,
    periodTransactions,
  ]);

  // 12-Month Annual Trend with Persian numeric month labels (۱..۱۲)
  const annualTrendData = useMemo(() => {
    if (effectiveMemberFilter === 'all') {
      return calculateAnnualMonthlyTrend(
        group,
        transactions,
        selectedYear,
        trendCategoryFilter
      ).map((item, idx) => ({
        ...item,
        monthNumber: toPersianDigits(String(idx + 1)),
      }));
    }

    const activeExpenses = transactions.filter((t) => {
      if (t.groupId !== group.id || t.isDeleted || t.type !== 'expense')
        return false;
      if (trendCategoryFilter !== 'all') {
        const resolved = getCategoryMeta(t.category, group);
        if (
          resolved.id !== trendCategoryFilter &&
          t.category !== trendCategoryFilter
        ) {
          return false;
        }
      }
      return true;
    });

    return PERSIAN_MONTH_NAMES.map((m, idx) => {
      const monthKey = `${selectedYear}-${m.num}`;
      const monthTxs = activeExpenses.filter(
        (t) => getTransactionMonthKey(t) === monthKey
      );
      let totalAmountBase = 0;
      let txCount = 0;
      for (const tx of monthTxs) {
        const { shareBase } = getMemberBaseAmountsInTx(
          tx,
          effectiveMemberFilter
        );
        if (shareBase > 0) {
          totalAmountBase += shareBase;
          txCount += 1;
        }
      }
      return {
        monthKey,
        monthName: m.name,
        monthNumber: toPersianDigits(String(idx + 1)),
        totalAmountBase: Math.round(totalAmountBase),
        txCount,
      };
    });
  }, [
    effectiveMemberFilter,
    group,
    transactions,
    selectedYear,
    trendCategoryFilter,
  ]);

  const annualYearTotal = useMemo(
    () => annualTrendData.reduce((acc, m) => acc + m.totalAmountBase, 0),
    [annualTrendData]
  );

  const momComparison = useMemo(
    () =>
      calculateMonthOverMonthComparison(
        group,
        transactions,
        compareMonthA,
        compareMonthB
      ),
    [group, transactions, compareMonthA, compareMonthB]
  );

  const activeMemberObj = group.members.find(
    (m) => m.id === group.activeMemberId
  );
  const activeMemberName = formatMemberDisplayName(
    activeMemberObj,
    group.members
  );

  const displayedShareAmount =
    effectiveMemberFilter !== 'all' && inspectedMemberSummary
      ? inspectedMemberSummary.totalShareBase
      : myTotalShareBase;

  const displayedShareLabel =
    effectiveMemberFilter !== 'all'
      ? `سهم ${inspectedMemberName}`
      : `سهم من (${activeMemberName})`;

  const displayedShareRatioLabel =
    effectiveMemberFilter !== 'all'
      ? `نسبت سهم ${inspectedMemberName}`
      : 'نسبت سهم من از کل';

  return (
    <div className="space-y-5 w-full min-w-0">
      {/* 1. Total Spend Summary & Month Filter */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 p-4 sm:p-6 space-y-4 w-full min-w-0 overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 min-w-0">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 truncate">
              خلاصه مخارج گروه
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              مجموع هزینه‌ها و سهم اعضا در دوره انتخاب‌شده
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-stone-100 dark:bg-slate-800 rounded-xl w-full sm:w-auto min-w-0">
            <button
              type="button"
              onClick={() => onChangeMonthFilter('all')}
              className={`min-h-[36px] flex-1 sm:flex-none px-3 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                persianMonthFilter === 'all'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              کل دوره‌ها
            </button>
            <select
              value={persianMonthFilter === 'all' ? '' : persianMonthFilter}
              onChange={(e) => onChangeMonthFilter(e.target.value || 'all')}
              aria-label="فیلتر ماه گزارش"
              className={`min-h-[36px] flex-1 sm:flex-none px-2.5 py-1 text-xs font-semibold tabular-nums rounded-lg bg-transparent focus:outline-none min-w-0 sm:max-w-[130px] ${
                persianMonthFilter !== 'all'
                  ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <option value="">انتخاب ماه...</option>
              {PERSIAN_MONTHS.map((m) => (
                <option key={m.key} value={m.key}>
                  {formatNumericMonthKey(m.key)}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Admin Member Filter Bar */}
        {isGroupAdmin && group.members.length > 1 && (
          <div className="p-3 rounded-xl bg-teal-50/50 dark:bg-teal-950/20 border border-teal-200/70 dark:border-teal-900/60 space-y-2 min-w-0">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-teal-800 dark:text-teal-300 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>فیلتر گزارش بر اساس عضو (ویژه مدیر گروه):</span>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedAdminMemberId('all')}
                className={`min-h-[34px] px-3 py-1 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  effectiveMemberFilter === 'all'
                    ? 'bg-teal-600 text-white shadow-xs'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-stone-200 dark:border-slate-700'
                }`}
              >
                همه اعضا
              </button>
              {group.members.map((m) => {
                const label = formatMemberDisplayName(m, group.members);
                const isSelected = effectiveMemberFilter === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedAdminMemberId(m.id)}
                    className={`min-h-[34px] px-3 py-1 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-teal-600 text-white shadow-xs'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-stone-200 dark:border-slate-700'
                    }`}
                  >
                    <UserAvatar
                      name={m.name}
                      avatarValue={m.avatarColor}
                      size="xs"
                    />
                    <span className="truncate max-w-[110px]">{label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 3-Column KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-stone-100 dark:border-slate-800">
          <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-slate-800/50 min-w-0">
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
              مجموع هزینه‌های گروه
            </div>
            <div className="text-base sm:text-xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums mt-1 truncate">
              {formatCurrency(totalGroupExpenseBase, group.baseCurrency)}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-teal-50/70 dark:bg-teal-950/30 min-w-0">
            <div className="text-xs text-teal-800 dark:text-teal-300 truncate">
              {displayedShareLabel}
            </div>
            <div className="text-base sm:text-xl font-extrabold text-teal-700 dark:text-teal-400 tabular-nums mt-1 truncate">
              {formatCurrency(displayedShareAmount, group.baseCurrency)}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-slate-800/50 min-w-0">
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {displayedShareRatioLabel}
            </div>
            <div className="text-base sm:text-xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums mt-1 truncate">
              {totalGroupExpenseBase > 0
                ? `${toPersianDigits(
                    Math.round(
                      (displayedShareAmount / totalGroupExpenseBase) * 100
                    )
                  )}٪`
                : '۰٪'}
            </div>
          </div>
        </div>
      </div>

      {/* 2. Admin-Only Members Breakdown & Transactions List */}
      {isGroupAdmin && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 p-4 sm:p-6 space-y-4 w-full min-w-0 overflow-hidden">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-stone-100 dark:border-slate-800 pb-3.5 min-w-0">
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Users className="w-5 h-5 text-teal-600 dark:text-teal-400 shrink-0" />
                <span className="truncate">
                  {effectiveMemberFilter === 'all'
                    ? 'عملکرد و تراکنش‌های تمام اعضای گروه'
                    : `گزارش و تراکنش‌های ${inspectedMemberName}`}
                </span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                به عنوان مدیر گروه می‌توانید سهم، پرداختی و جزئیات تراکنش‌های هر عضو را بررسی کنید.
              </p>
            </div>
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
              {toPersianDigits(adminVisibleTransactions.length)} تراکنش
            </span>
          </div>

          {/* Per-Member Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {adminMemberSummaries.map((item) => {
              const isSelected = effectiveMemberFilter === item.member.id;
              return (
                <button
                  key={item.member.id}
                  type="button"
                  onClick={() =>
                    setSelectedAdminMemberId(
                      isSelected ? 'all' : item.member.id
                    )
                  }
                  className={`p-3 rounded-xl border text-right transition-all min-w-0 cursor-pointer ${
                    isSelected
                      ? 'border-teal-600 bg-teal-50/60 dark:bg-teal-950/30 dark:border-teal-500'
                      : 'border-stone-200 dark:border-slate-800 bg-stone-50/70 dark:bg-slate-800/40 hover:border-teal-400'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <UserAvatar
                        name={item.member.name}
                        avatarValue={item.member.avatarColor}
                        size="sm"
                      />
                      <span className="font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                        {item.displayName}
                      </span>
                    </div>
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                      {toPersianDigits(item.txCount)} تراکنش ·{' '}
                      {toPersianDigits(item.sharePercent)}٪
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 mt-2.5 pt-2 border-t border-stone-200/70 dark:border-slate-700/60 text-[11px] tabular-nums">
                    <div className="min-w-0">
                      <span className="text-slate-500 dark:text-slate-400 block">
                        پرداختی:
                      </span>
                      <span className="font-bold text-slate-800 dark:text-slate-200 truncate block">
                        {formatCurrency(item.totalPaidBase, group.baseCurrency)}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className="text-slate-500 dark:text-slate-400 block">
                        سهم هزینه:
                      </span>
                      <span className="font-bold text-teal-700 dark:text-teal-400 truncate block">
                        {formatCurrency(
                          item.totalShareBase,
                          group.baseCurrency
                        )}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Admin Transactions Feed for Selected Member or Whole Group */}
          <div className="pt-2 border-t border-stone-100 dark:border-slate-800 space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300">
              <span>
                {effectiveMemberFilter === 'all'
                  ? 'فهرست تراکنش‌های گروه در این دوره'
                  : `تراکنش‌های مرتبط با ${inspectedMemberName}`}
              </span>
              {effectiveMemberFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setSelectedAdminMemberId('all')}
                  className="text-teal-700 dark:text-teal-400 hover:underline font-semibold cursor-pointer"
                >
                  نمایش همه اعضا
                </button>
              )}
            </div>

            {adminVisibleTransactions.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400 bg-stone-50/70 dark:bg-slate-800/40 rounded-xl">
                در این دوره تراکنشی ثبت نشده است.
              </div>
            ) : (
              <div className="divide-y divide-stone-100 dark:divide-slate-800 max-h-96 overflow-y-auto">
                {adminVisibleTransactions.map((tx) => {
                  const cat = getCategoryMeta(tx.category, group);
                  const payerNames = tx.payers
                    .map((p) => {
                      const m = group.members.find((x) => x.id === p.memberId);
                      return formatMemberDisplayName(m, group.members);
                    })
                    .join(' + ');

                  const memberInfo =
                    effectiveMemberFilter !== 'all'
                      ? getMemberBaseAmountsInTx(tx, effectiveMemberFilter)
                      : null;

                  return (
                    <div
                      key={tx.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 min-w-0"
                    >
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <div
                          className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                            tx.type === 'transfer'
                              ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400'
                              : 'bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400'
                          }`}
                        >
                          {tx.type === 'transfer' ? (
                            <ArrowLeftRight className="w-4 h-4" />
                          ) : (
                            <Receipt className="w-4 h-4" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center justify-between gap-2 min-w-0">
                            <span className="font-bold text-xs sm:text-sm text-slate-900 dark:text-slate-100 truncate">
                              {tx.title}
                            </span>
                            <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                              {formatPersianNumericDate(tx.date)}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            <span>
                              {cat.iconName} {cat.nameFa}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>پرداخت: {payerNames}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0 pt-1 sm:pt-0">
                        <span className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                          {formatCurrency(tx.amount, tx.currency)}
                        </span>
                        {memberInfo && tx.type === 'expense' && (
                          <span className="text-[11px] text-teal-700 dark:text-teal-400 font-semibold tabular-nums">
                            {memberInfo.shareBase > 0
                              ? `سهم ${inspectedMemberName}: ${formatCurrency(
                                  memberInfo.shareBase,
                                  group.baseCurrency
                                )}`
                              : memberInfo.paidBase > 0
                              ? `پرداخت‌کننده (${formatCurrency(
                                  memberInfo.paidBase,
                                  group.baseCurrency
                                )})`
                              : ''}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. Category Breakdown (Donut Chart + List) */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 p-4 sm:p-6 space-y-4 w-full min-w-0 overflow-hidden">
        <div className="border-b border-stone-100 dark:border-slate-800 pb-3">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <PieChartIcon className="w-5 h-5 text-teal-600 dark:text-teal-400 shrink-0" />
            <span className="truncate">
              {effectiveMemberFilter === 'all'
                ? 'تفکیک هزینه‌ها بر اساس دسته‌بندی'
                : `تفکیک دسته‌بندی سهم ${inspectedMemberName}`}
            </span>
          </h3>
        </div>

        {categoryBreakdown.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            در این بازه زمانی هزینه‌ای ثبت نشده است.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center min-w-0">
            <div
              className="lg:col-span-5 w-full min-w-0 overflow-hidden"
              dir="ltr"
            >
              <ResponsiveContainer width="100%" height={220}>
                <PieChart>
                  <Pie
                    data={categoryBreakdown}
                    dataKey="amountBase"
                    nameKey="nameFa"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={82}
                    paddingAngle={3}
                  >
                    {categoryBreakdown.map((entry) => (
                      <Cell key={entry.categoryId} fill={entry.colorHex} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value: unknown) =>
                      formatCurrency(Number(value ?? 0), group.baseCurrency)
                    }
                    contentStyle={{
                      borderRadius: '12px',
                      border: '1px solid #e2e8f0',
                      direction: 'rtl',
                      fontFamily: 'Vazirmatn, sans-serif',
                      fontSize: '12px',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>

            <div className="lg:col-span-7 divide-y divide-stone-100 dark:divide-slate-800 min-w-0">
              {categoryBreakdown.map((cat) => (
                <div
                  key={cat.categoryId}
                  className="py-2.5 flex items-center justify-between gap-2 min-w-0"
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span
                      className="w-3 h-3 rounded-xs shrink-0"
                      style={{ backgroundColor: cat.colorHex }}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {cat.iconName} {cat.nameFa}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums truncate">
                        {toPersianDigits(cat.count)} تراکنش ·{' '}
                        {toPersianDigits(cat.percentage)}٪ از کل
                      </div>
                    </div>
                  </div>

                  <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums shrink-0">
                    {formatCurrency(cat.amountBase, group.baseCurrency)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 4. Optional Monthly Trend & Two-Month Comparison (Hidden by default; opt-in for household expenses) */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 p-4 sm:p-6 space-y-5 w-full min-w-0 overflow-hidden">
        <div
          className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0 ${
            showMonthlyComparison
              ? 'border-b border-stone-100 dark:border-slate-800 pb-3.5'
              : ''
          }`}
        >
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-teal-600 dark:text-teal-400 shrink-0" />
              <span className="truncate">مقایسه دو ماه اخیر و روند ماهانه</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              مناسب برای مخارج ماهانه و هزینه‌های خانه (اختیاری)
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowMonthlyComparison((prev) => !prev)}
            className={`self-start sm:self-auto min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showMonthlyComparison
                ? 'bg-teal-600 text-white hover:bg-teal-700'
                : 'bg-stone-100 dark:bg-slate-800 hover:bg-teal-50 dark:hover:bg-teal-950/40 text-slate-700 dark:text-slate-200 hover:text-teal-700 dark:hover:text-teal-400'
            }`}
          >
            <span>
              {showMonthlyComparison ? 'بستن نمودار و مقایسه' : 'نمایش نمودار و مقایسه'}
            </span>
            {showMonthlyComparison ? (
              <ChevronUp className="w-4 h-4 shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 shrink-0" />
            )}
          </button>
        </div>

        {showMonthlyComparison && (
          <div className="space-y-5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 max-w-full">
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                aria-label="انتخاب سال"
                className="min-h-[36px] px-2.5 py-1 rounded-xl bg-stone-100 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200"
              >
                {PERSIAN_YEARS.map((y) => (
                  <option key={y.year} value={y.year}>
                    {y.label}
                  </option>
                ))}
              </select>

              <select
                value={trendCategoryFilter}
                onChange={(e) => setTrendCategoryFilter(e.target.value)}
                aria-label="فیلتر دسته‌بندی روند سالانه"
                className="min-h-[36px] max-w-[145px] truncate px-2.5 py-1 rounded-xl bg-stone-100 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200"
              >
                <option value="all">همه دسته‌ها</option>
                {groupCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.iconName} {cat.nameFa}
                  </option>
                ))}
              </select>

              <div className="flex items-center gap-1 p-1 bg-stone-100 dark:bg-slate-800 rounded-xl">
                <button
                  type="button"
                  onClick={() => setTrendChartType('bar')}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    trendChartType === 'bar'
                      ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  ستونی
                </button>
                <button
                  type="button"
                  onClick={() => setTrendChartType('line')}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    trendChartType === 'line'
                      ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  خطی
                </button>
              </div>
            </div>

        {/* 12-Month Recharts Trend Chart (Numeric Months ۱..۱۲ on X-Axis for Crisp Mobile Fit) */}
        <div className="space-y-3 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 min-w-0">
            <span className="truncate">
              نمودار ماه‌های ۱ تا ۱۲ سال {toPersianDigits(selectedYear)} (
              {trendCategoryFilter === 'all'
                ? 'تمامی دسته‌ها'
                : getCategoryMeta(trendCategoryFilter, group).nameFa}
              {effectiveMemberFilter !== 'all'
                ? ` · ${inspectedMemberName}`
                : ''}
              )
            </span>
            <span className="font-bold text-slate-800 dark:text-slate-200 tabular-nums truncate">
              مجموع سال:{' '}
              {formatCurrency(annualYearTotal, group.baseCurrency)}
            </span>
          </div>

          <div
            className="w-full min-w-0 overflow-hidden bg-stone-50/60 dark:bg-slate-800/30 rounded-2xl p-2 sm:p-3 border border-stone-100 dark:border-slate-800"
            dir="ltr"
          >
            <ResponsiveContainer width="100%" height={230}>
              {trendChartType === 'bar' ? (
                <BarChart
                  data={annualTrendData}
                  margin={{ top: 10, right: 8, left: -12, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                  <XAxis
                    dataKey="monthNumber"
                    tick={{ fontSize: 11, fontFamily: 'Vazirmatn, sans-serif' }}
                    interval={0}
                  />
                  <YAxis
                    tick={{ fontSize: 10, fontFamily: 'Vazirmatn, sans-serif' }}
                    width={52}
                    tickFormatter={(val: number) =>
                      val >= 1000000
                        ? `${(val / 1000000).toFixed(1)}M`
                        : val >= 1000
                        ? `${Math.round(val / 1000)}k`
                        : String(val)
                    }
                  />
                  <Tooltip
                    labelFormatter={(_label, payload) => {
                      const entry = payload?.[0]?.payload as
                        | { monthKey?: string; monthName?: string }
                        | undefined;
                      if (!entry?.monthKey) return '';
                      return `${formatNumericMonthKey(entry.monthKey)} (${entry.monthName || ''})`;
                    }}
                    formatter={(value: unknown) => [
                      formatCurrency(Number(value ?? 0), group.baseCurrency),
                      effectiveMemberFilter === 'all'
                        ? 'مجموع هزینه'
                        : `سهم ${inspectedMemberName}`,
                    ]}
                    contentStyle={{
                      borderRadius: '12px',
                      border: '1px solid #e2e8f0',
                      direction: 'rtl',
                      fontFamily: 'Vazirmatn, sans-serif',
                      fontSize: '12px',
                    }}
                  />
                  <Bar
                    dataKey="totalAmountBase"
                    fill="#0d9488"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              ) : (
                <LineChart
                  data={annualTrendData}
                  margin={{ top: 10, right: 8, left: -12, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                  <XAxis
                    dataKey="monthNumber"
                    tick={{ fontSize: 11, fontFamily: 'Vazirmatn, sans-serif' }}
                    interval={0}
                  />
                  <YAxis
                    tick={{ fontSize: 10, fontFamily: 'Vazirmatn, sans-serif' }}
                    width={52}
                    tickFormatter={(val: number) =>
                      val >= 1000000
                        ? `${(val / 1000000).toFixed(1)}M`
                        : val >= 1000
                        ? `${Math.round(val / 1000)}k`
                        : String(val)
                    }
                  />
                  <Tooltip
                    labelFormatter={(_label, payload) => {
                      const entry = payload?.[0]?.payload as
                        | { monthKey?: string; monthName?: string }
                        | undefined;
                      if (!entry?.monthKey) return '';
                      return `${formatNumericMonthKey(entry.monthKey)} (${entry.monthName || ''})`;
                    }}
                    formatter={(value: unknown) => [
                      formatCurrency(Number(value ?? 0), group.baseCurrency),
                      effectiveMemberFilter === 'all'
                        ? 'مجموع هزینه'
                        : `سهم ${inspectedMemberName}`,
                    ]}
                    contentStyle={{
                      borderRadius: '12px',
                      border: '1px solid #e2e8f0',
                      direction: 'rtl',
                      fontFamily: 'Vazirmatn, sans-serif',
                      fontSize: '12px',
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="totalAmountBase"
                    stroke="#0d9488"
                    strokeWidth={3}
                    dot={{ r: 4, fill: '#0d9488' }}
                  />
                </LineChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>

        {/* Month-over-Month (MoM) Comparison Section */}
        <div className="pt-4 border-t border-stone-200 dark:border-slate-800 space-y-4 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 min-w-0">
            <h4 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2 min-w-0">
              <TrendingUp className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
              <span className="truncate">مقایسه دو ماه و تغییرات دسته‌بندی‌ها</span>
            </h4>

            <div className="flex flex-wrap items-center gap-2 text-xs max-w-full">
              <div className="flex items-center gap-1.5">
                <span className="text-slate-500">ماه اول:</span>
                <select
                  value={compareMonthA}
                  onChange={(e) => setCompareMonthA(e.target.value)}
                  className="min-h-[36px] px-2.5 py-1 rounded-xl bg-stone-100 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 font-bold tabular-nums"
                >
                  {PERSIAN_MONTHS.map((m) => (
                    <option key={m.key} value={m.key}>
                      {formatNumericMonthKey(m.key)}
                    </option>
                  ))}
                </select>
              </div>

              <span className="text-slate-400">با</span>

              <div className="flex items-center gap-1.5">
                <span className="text-slate-500">ماه دوم:</span>
                <select
                  value={compareMonthB}
                  onChange={(e) => setCompareMonthB(e.target.value)}
                  className="min-h-[36px] px-2.5 py-1 rounded-xl bg-stone-100 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 font-bold tabular-nums"
                >
                  {PERSIAN_MONTHS.map((m) => (
                    <option key={m.key} value={m.key}>
                      {formatNumericMonthKey(m.key)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3 rounded-xl bg-stone-50 dark:bg-slate-800/50 border border-stone-200/70 dark:border-slate-800 min-w-0">
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums">
                مخارج {formatNumericMonthKey(compareMonthA)}
              </div>
              <div className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 tabular-nums mt-1 truncate">
                {formatCurrency(momComparison.monthATotal, group.baseCurrency)}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-stone-50 dark:bg-slate-800/50 border border-stone-200/70 dark:border-slate-800 min-w-0">
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums">
                مخارج {formatNumericMonthKey(compareMonthB)}
              </div>
              <div className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 tabular-nums mt-1 truncate">
                {formatCurrency(momComparison.monthBTotal, group.baseCurrency)}
              </div>
            </div>

            <div
              className={`p-3 rounded-xl border min-w-0 ${
                momComparison.diffTotal > 0
                  ? 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900'
                  : momComparison.diffTotal < 0
                  ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900'
                  : 'bg-stone-50 dark:bg-slate-800/50 border-stone-200 dark:border-slate-800'
              }`}
            >
              <div className="text-xs text-slate-600 dark:text-slate-300 truncate">
                تغییر کل مخارج ماهانه
              </div>
              <div className="flex flex-wrap items-center justify-between gap-1.5 mt-1 min-w-0">
                <span
                  className={`text-sm font-extrabold tabular-nums truncate ${
                    momComparison.diffTotal > 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : momComparison.diffTotal < 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {momComparison.diffTotal > 0 ? '+' : ''}
                  {formatCurrency(momComparison.diffTotal, group.baseCurrency)}
                </span>

                {momComparison.diffTotal > 0 ? (
                  <span className="inline-flex items-center gap-0.5 text-xs font-extrabold text-rose-600 dark:text-rose-400 shrink-0">
                    <ArrowUpRight className="w-3.5 h-3.5" />
                    <span>
                      {momComparison.percentChangeTotal !== null
                        ? `+${toPersianDigits(momComparison.percentChangeTotal)}٪ افزایش`
                        : 'جدید'}
                    </span>
                  </span>
                ) : momComparison.diffTotal < 0 ? (
                  <span className="inline-flex items-center gap-0.5 text-xs font-extrabold text-emerald-700 dark:text-emerald-400 shrink-0">
                    <ArrowDownRight className="w-3.5 h-3.5" />
                    <span>
                      {momComparison.percentChangeTotal !== null
                        ? `${toPersianDigits(momComparison.percentChangeTotal)}٪ کاهش`
                        : 'کاهش کامل'}
                    </span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-slate-500 shrink-0">
                    <Minus className="w-3.5 h-3.5" />
                    <span>۰٪</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          {momComparison.categoryChanges.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400 bg-stone-50/60 dark:bg-slate-800/30 rounded-xl">
              در هیچ‌کدام از دو ماه انتخاب‌شده هزینه‌ای ثبت نشده است.
            </div>
          ) : (
            <div className="w-full max-w-full overflow-x-auto rounded-xl border border-stone-200 dark:border-slate-800">
              <table className="w-full min-w-[460px] text-right text-xs">
                <thead className="bg-stone-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-b border-stone-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 px-3 font-bold whitespace-nowrap">
                      دسته‌بندی
                    </th>
                    <th className="py-2.5 px-3 font-bold whitespace-nowrap tabular-nums">
                      {formatNumericMonthKey(compareMonthA)}
                    </th>
                    <th className="py-2.5 px-3 font-bold whitespace-nowrap tabular-nums">
                      {formatNumericMonthKey(compareMonthB)}
                    </th>
                    <th className="py-2.5 px-3 font-bold whitespace-nowrap">
                      اختلاف مبلغ
                    </th>
                    <th className="py-2.5 px-3 font-bold whitespace-nowrap">
                      درصد تغییر
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-slate-800">
                  {momComparison.categoryChanges.map((row) => (
                    <tr
                      key={row.categoryId}
                      className="hover:bg-stone-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="w-2.5 h-2.5 rounded-xs shrink-0"
                            style={{ backgroundColor: row.colorHex }}
                          />
                          <span>{row.iconName}</span>
                          <span className="truncate max-w-[120px]">
                            {row.nameFa}
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 tabular-nums font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        {formatCurrency(row.monthAAmount, group.baseCurrency)}
                      </td>
                      <td className="py-2.5 px-3 tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {formatCurrency(row.monthBAmount, group.baseCurrency)}
                      </td>
                      <td
                        className={`py-2.5 px-3 tabular-nums font-bold whitespace-nowrap ${
                          row.diffAmount > 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : row.diffAmount < 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-400'
                        }`}
                      >
                        {row.diffAmount > 0 ? '+' : ''}
                        {formatCurrency(row.diffAmount, group.baseCurrency)}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {row.diffAmount > 0 ? (
                          <span className="font-bold text-rose-600 dark:text-rose-400">
                            {row.percentChange !== null
                              ? `+${toPersianDigits(row.percentChange)}٪ افزایش`
                              : 'جدید'}
                          </span>
                        ) : row.diffAmount < 0 ? (
                          <span className="font-bold text-emerald-700 dark:text-emerald-400">
                            {row.percentChange !== null
                              ? `${toPersianDigits(row.percentChange)}٪ کاهش`
                              : 'حذف کامل'}
                          </span>
                        ) : (
                          <span className="text-slate-400">۰٪</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
          </div>
        )}
      </div>
    </div>
  );
};
