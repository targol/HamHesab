import React, { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Minus,
  PieChart as PieChartIcon,
  TrendingUp,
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
import { Group, Transaction } from '../types';
import {
  PERSIAN_MONTHS,
  PERSIAN_YEARS,
  formatCurrency,
  formatMemberDisplayName,
  getCategoryMeta,
  getGroupCategories,
  getPersianMonthLabel,
  toPersianDigits,
} from '../utils/formatters';
import {
  calculateAnnualMonthlyTrend,
  calculateCategoryBreakdown,
  calculateMonthOverMonthComparison,
} from '../utils/financeEngine';

interface AnalyticsAndRecurringViewProps {
  group: Group;
  transactions: Transaction[];
  totalGroupExpenseBase: number;
  myTotalShareBase: number;
  persianMonthFilter: string;
  onChangeMonthFilter: (monthKey: string) => void;
}

export const AnalyticsAndRecurringView: React.FC<
  AnalyticsAndRecurringViewProps
> = ({
  group,
  transactions,
  totalGroupExpenseBase,
  myTotalShareBase,
  persianMonthFilter,
  onChangeMonthFilter,
}) => {
  const groupCategories = useMemo(() => getGroupCategories(group), [group]);

  // Annual & Monthly Trend state
  const [selectedYear, setSelectedYear] = useState<string>('1405');
  const [trendCategoryFilter, setTrendCategoryFilter] = useState<string>('all');
  const [trendChartType, setTrendChartType] = useState<'bar' | 'line'>('bar');

  // Month-over-Month (MoM) Comparison state (default: current month 1405-09 vs previous month 1405-08)
  const [compareMonthA, setCompareMonthA] = useState<string>('1405-09');
  const [compareMonthB, setCompareMonthB] = useState<string>('1405-08');

  const categoryBreakdown = useMemo(
    () => calculateCategoryBreakdown(group, transactions, persianMonthFilter),
    [group, transactions, persianMonthFilter]
  );

  const annualTrendData = useMemo(
    () =>
      calculateAnnualMonthlyTrend(
        group,
        transactions,
        selectedYear,
        trendCategoryFilter
      ),
    [group, transactions, selectedYear, trendCategoryFilter]
  );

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

  return (
    <div className="space-y-5 w-full max-w-full overflow-x-hidden">
      {/* 1. Total Spend Summary & Month Filter */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 p-4 sm:p-6 space-y-4 w-full max-w-full overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2.5 min-w-0">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 truncate">
              خلاصه مخارج گروه
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              مجموع هزینه‌ها و سهم شخصی در دوره انتخاب‌شده
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-stone-100 dark:bg-slate-800 rounded-xl max-w-full overflow-hidden">
            <button
              type="button"
              onClick={() => onChangeMonthFilter('all')}
              className={`min-h-[34px] px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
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
              className={`min-h-[34px] px-2 py-1 text-xs font-semibold rounded-lg bg-transparent focus:outline-none min-w-0 max-w-[140px] truncate ${
                persianMonthFilter !== 'all'
                  ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <option value="">انتخاب ماه...</option>
              {PERSIAN_MONTHS.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
        </div>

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
              سهم من ({activeMemberName})
            </div>
            <div className="text-base sm:text-xl font-extrabold text-teal-700 dark:text-teal-400 tabular-nums mt-1 truncate">
              {formatCurrency(myTotalShareBase, group.baseCurrency)}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-slate-800/50 min-w-0">
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
              نسبت سهم من از کل
            </div>
            <div className="text-base sm:text-xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums mt-1 truncate">
              {totalGroupExpenseBase > 0
                ? `${toPersianDigits(
                    Math.round((myTotalShareBase / totalGroupExpenseBase) * 100)
                  )}٪`
                : '۰٪'}
            </div>
          </div>
        </div>
      </div>

      {/* 2. Category Breakdown (Donut Chart + List) */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 p-4 sm:p-6 space-y-4 w-full max-w-full overflow-hidden">
        <div className="border-b border-stone-100 dark:border-slate-800 pb-3">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <PieChartIcon className="w-5 h-5 text-teal-600 dark:text-teal-400 shrink-0" />
            <span className="truncate">تفکیک هزینه‌ها بر اساس دسته‌بندی</span>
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
                        {cat.count} تراکنش · {toPersianDigits(cat.percentage)}٪ از کل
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

      {/* 3. Monthly & Annual Comparison Reports (روند ماهانه و مقایسه سالانه) */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 p-4 sm:p-6 space-y-5 w-full max-w-full overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 dark:border-slate-800 pb-3.5 min-w-0">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-teal-600 dark:text-teal-400 shrink-0" />
              <span className="truncate">روند ماهانه و مقایسه سالانه</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              نمودار مخارج ۱۲ ماه سال و مقایسه تغییرات بین دو ماه
            </p>
          </div>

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
                className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors ${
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
                className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors ${
                  trendChartType === 'line'
                    ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-xs'
                    : 'text-slate-500'
                }`}
              >
                خطی
              </button>
            </div>
          </div>
        </div>

        {/* 12-Month Recharts Trend Chart */}
        <div className="space-y-3 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 min-w-0">
            <span className="truncate">
              نمودار ۱۲ ماه سال {toPersianDigits(selectedYear)} (
              {trendCategoryFilter === 'all'
                ? 'تمامی دسته‌ها'
                : getCategoryMeta(trendCategoryFilter, group).nameFa}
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
                    dataKey="monthName"
                    tick={{ fontSize: 10, fontFamily: 'Vazirmatn, sans-serif' }}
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
                    formatter={(value: unknown) => [
                      formatCurrency(Number(value ?? 0), group.baseCurrency),
                      'مجموع هزینه',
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
                    dataKey="monthName"
                    tick={{ fontSize: 10, fontFamily: 'Vazirmatn, sans-serif' }}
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
                    formatter={(value: unknown) => [
                      formatCurrency(Number(value ?? 0), group.baseCurrency),
                      'مجموع هزینه',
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
          <div className="flex flex-wrap items-center justify-between gap-2.5 min-w-0">
            <h4 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2 min-w-0">
              <TrendingUp className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
              <span className="truncate">مقایسه دو ماه و تغییرات دسته‌بندی‌ها</span>
            </h4>

            <div className="flex flex-wrap items-center gap-2 text-xs max-w-full">
              <div className="flex items-center gap-1">
                <span className="text-slate-500">هدف:</span>
                <select
                  value={compareMonthA}
                  onChange={(e) => setCompareMonthA(e.target.value)}
                  className="min-h-[34px] max-w-[125px] truncate px-2 py-1 rounded-xl bg-stone-100 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 font-bold"
                >
                  {PERSIAN_MONTHS.map((m) => (
                    <option key={m.key} value={m.key}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              <span className="text-slate-400">با</span>

              <div className="flex items-center gap-1">
                <span className="text-slate-500">پایه:</span>
                <select
                  value={compareMonthB}
                  onChange={(e) => setCompareMonthB(e.target.value)}
                  className="min-h-[34px] max-w-[125px] truncate px-2 py-1 rounded-xl bg-stone-100 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 font-bold"
                >
                  {PERSIAN_MONTHS.map((m) => (
                    <option key={m.key} value={m.key}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3 rounded-xl bg-stone-50 dark:bg-slate-800/50 border border-stone-200/70 dark:border-slate-800 min-w-0">
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                مخارج {getPersianMonthLabel(compareMonthA)}
              </div>
              <div className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 tabular-nums mt-1 truncate">
                {formatCurrency(momComparison.monthATotal, group.baseCurrency)}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-stone-50 dark:bg-slate-800/50 border border-stone-200/70 dark:border-slate-800 min-w-0">
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                مخارج {getPersianMonthLabel(compareMonthB)}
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
                    <th className="py-2.5 px-3 font-bold whitespace-nowrap">
                      {getPersianMonthLabel(compareMonthA)}
                    </th>
                    <th className="py-2.5 px-3 font-bold whitespace-nowrap">
                      {getPersianMonthLabel(compareMonthB)}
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
    </div>
  );
};
