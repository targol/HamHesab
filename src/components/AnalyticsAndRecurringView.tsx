import React, { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  CalendarClock,
  Check,
  FileSpreadsheet,
  Minus,
  PieChart as PieChartIcon,
  Play,
  Plus,
  RefreshCw,
  Trash2,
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
import {
  CategoryId,
  CurrencyCode,
  Group,
  RecurringExpenseTemplate,
  SplitMethod,
  Transaction,
} from '../types';
import {
  CURRENCIES,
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
  recurringTemplates: RecurringExpenseTemplate[];
  totalGroupExpenseBase: number;
  myTotalShareBase: number;
  persianMonthFilter: string;
  onChangeMonthFilter: (monthKey: string) => void;
  onExportExcel: () => void;
  onAddRecurringTemplate: (
    tpl: Omit<RecurringExpenseTemplate, 'id' | 'groupId'>
  ) => void;
  onDeleteRecurringTemplate: (id: string) => void;
  onGenerateRecurringExpense: (
    template: RecurringExpenseTemplate,
    targetMonthKey: string
  ) => void;
  onGenerateAllRecurringForMonth: (targetMonthKey: string) => void;
}

export const AnalyticsAndRecurringView: React.FC<
  AnalyticsAndRecurringViewProps
> = ({
  group,
  transactions,
  recurringTemplates,
  totalGroupExpenseBase,
  myTotalShareBase,
  persianMonthFilter,
  onChangeMonthFilter,
  onExportExcel,
  onAddRecurringTemplate,
  onDeleteRecurringTemplate,
  onGenerateRecurringExpense,
  onGenerateAllRecurringForMonth,
}) => {
  const activeMembers = group.members.filter((m) => !m.isArchived);
  const groupCategories = useMemo(() => getGroupCategories(group), [group]);

  const currentMonthKey =
    persianMonthFilter === 'all' ? '1405-09' : persianMonthFilter;
  const currentMonthLabel = getPersianMonthLabel(currentMonthKey);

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

  // New Recurring Form state
  const [showAddRecurring, setShowAddRecurring] = useState(false);
  const [recTitle, setRecTitle] = useState('');
  const [recCategory, setRecCategory] = useState<CategoryId>('bills');
  const [recAmountStr, setRecAmountStr] = useState('');
  const [recCurrency, setRecCurrency] = useState<CurrencyCode>(
    group.baseCurrency
  );
  const [recPayerId, setRecPayerId] = useState(
    group.activeMemberId || activeMembers[0]?.id || ''
  );
  const [recSplitMethod, setRecSplitMethod] = useState<SplitMethod>(
    group.type === 'household' ? 'percentage' : 'equal'
  );
  const [recDay, setRecDay] = useState('1');

  const handleCreateRecurring = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(recAmountStr) || 0;
    if (!recTitle.trim() || amt <= 0) return;

    onAddRecurringTemplate({
      title: recTitle.trim(),
      category: recCategory,
      amount: amt,
      currency: recCurrency,
      payerMemberId: recPayerId || activeMembers[0]?.id || '',
      splitMethod: recSplitMethod,
      dayOfMonth: Math.min(30, Math.max(1, parseInt(recDay, 10) || 1)),
    });

    setRecTitle('');
    setRecAmountStr('');
    setShowAddRecurring(false);
  };

  const activeMemberObj = group.members.find(
    (m) => m.id === group.activeMemberId
  );
  const activeMemberName = formatMemberDisplayName(
    activeMemberObj,
    group.members
  );

  return (
    <div className="space-y-6">
      {/* Month Filter, Excel Export & KPI Summary Strip */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
              گزارش تحلیلی مخارج و تفکیک دسته‌بندی
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              بررسی سهم شخصی شما، روند سالانه و مقایسه ماه‌به‌ماه هزینه‌های گروه
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Real Excel (.xlsx) Export Button */}
            <button
              type="button"
              onClick={onExportExcel}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-xs whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
              <span>خروجی اکسل (Excel)</span>
            </button>

            {/* Month Filter Segmented + Select */}
            <div className="flex flex-wrap items-center gap-1 p-1 bg-stone-100 dark:bg-slate-800 rounded-xl">
              <button
                type="button"
                onClick={() => onChangeMonthFilter('all')}
                className={`min-h-[34px] px-3 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  persianMonthFilter === 'all'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                کل دوره‌ها
              </button>
              <select
                value={persianMonthFilter === 'all' ? '' : persianMonthFilter}
                onChange={(e) =>
                  onChangeMonthFilter(e.target.value || 'all')
                }
                aria-label="فیلتر ماه گزارش"
                className={`min-h-[34px] px-2.5 py-1 text-xs font-semibold rounded-lg bg-transparent focus:outline-none ${
                  persianMonthFilter !== 'all'
                    ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <option value="">انتخاب ماه خاص...</option>
                {PERSIAN_MONTHS.map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* 3-Column KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-stone-100 dark:border-slate-800">
          <div className="p-4 rounded-xl bg-stone-50 dark:bg-slate-800/50">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              مجموع کل هزینه‌های گروه (
              {persianMonthFilter === 'all'
                ? 'کل دوره‌ها'
                : getPersianMonthLabel(persianMonthFilter)}
              )
            </div>
            <div className="text-xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
              {formatCurrency(totalGroupExpenseBase, group.baseCurrency)}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-teal-50/70 dark:bg-teal-950/30">
            <div className="text-xs text-teal-800 dark:text-teal-300">
              سهم کل من ({activeMemberName})
            </div>
            <div className="text-xl font-extrabold text-teal-700 dark:text-teal-400 tabular-nums mt-1">
              {formatCurrency(myTotalShareBase, group.baseCurrency)}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-stone-50 dark:bg-slate-800/50">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              نسبت سهم من از کل مخارج
            </div>
            <div className="text-xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
              {totalGroupExpenseBase > 0
                ? `${toPersianDigits(
                    Math.round((myTotalShareBase / totalGroupExpenseBase) * 100)
                  )}٪`
                : '۰٪'}
            </div>
          </div>
        </div>
      </div>

      {/* ========================================================================
          FEATURE 1: Monthly & Annual Comparison Reports (روند ماهانه و مقایسه سالانه)
         ======================================================================== */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 p-5 sm:p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 dark:border-slate-800 pb-4">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-teal-600 dark:text-teal-400" />
              <span>روند ماهانه و مقایسه سالانه</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              نمودار مخارج ۱۲ ماه سال و مقایسه دقیق تغییرات هزینه‌ها بین دو ماه
            </p>
          </div>

          {/* Year Selector + Category Filter + Chart Type Toggle */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              aria-label="انتخاب سال"
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-stone-100 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200"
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
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-stone-100 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200"
            >
              <option value="all">همه دسته‌بندی‌ها</option>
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
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>
              نمودار ۱۲ ماه سال {toPersianDigits(selectedYear)} (
              {trendCategoryFilter === 'all'
                ? 'تمامی دسته‌ها'
                : getCategoryMeta(trendCategoryFilter, group).nameFa}
              )
            </span>
            <span className="font-bold text-slate-800 dark:text-slate-200 tabular-nums">
              مجموع سال {toPersianDigits(selectedYear)}:{' '}
              {formatCurrency(annualYearTotal, group.baseCurrency)}
            </span>
          </div>

          <div className="h-64 w-full bg-stone-50/60 dark:bg-slate-800/30 rounded-2xl p-3 border border-stone-100 dark:border-slate-800">
            <ResponsiveContainer width="100%" height="100%">
              {trendChartType === 'bar' ? (
                <BarChart
                  data={annualTrendData}
                  margin={{ top: 10, right: 10, left: 0, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                  <XAxis
                    dataKey="monthName"
                    tick={{ fontSize: 11, fontFamily: 'Vazirmatn, sans-serif' }}
                  />
                  <YAxis
                    tick={{ fontSize: 10, fontFamily: 'Vazirmatn, sans-serif' }}
                    width={65}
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
                  margin={{ top: 10, right: 10, left: 0, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                  <XAxis
                    dataKey="monthName"
                    tick={{ fontSize: 11, fontFamily: 'Vazirmatn, sans-serif' }}
                  />
                  <YAxis
                    tick={{ fontSize: 10, fontFamily: 'Vazirmatn, sans-serif' }}
                    width={65}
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
        <div className="pt-5 border-t border-stone-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                <span>مقایسه ماه‌به‌ماه مخارج و جدول تغییرات دسته‌بندی‌ها</span>
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                هر دو ماه دلخواه را انتخاب کنید تا میزان افزایش یا کاهش هزینه‌ها به تفکیک دسته‌بندی مشخص شود
              </p>
            </div>

            {/* Two-Month Selectors */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="flex items-center gap-1.5">
                <span className="text-slate-500">ماه هدف:</span>
                <select
                  value={compareMonthA}
                  onChange={(e) => setCompareMonthA(e.target.value)}
                  className="min-h-[36px] px-2.5 py-1 rounded-xl bg-stone-100 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 font-bold"
                >
                  {PERSIAN_MONTHS.map((m) => (
                    <option key={m.key} value={m.key}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              <span className="text-slate-400">در مقایسه با</span>

              <div className="flex items-center gap-1.5">
                <span className="text-slate-500">ماه پایه:</span>
                <select
                  value={compareMonthB}
                  onChange={(e) => setCompareMonthB(e.target.value)}
                  className="min-h-[36px] px-2.5 py-1 rounded-xl bg-stone-100 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 font-bold"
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

          {/* MoM Overall Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-slate-800/50 border border-stone-200/70 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                مخارج {getPersianMonthLabel(compareMonthA)} (ماه هدف)
              </div>
              <div className="text-base font-extrabold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
                {formatCurrency(momComparison.monthATotal, group.baseCurrency)}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-slate-800/50 border border-stone-200/70 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                مخارج {getPersianMonthLabel(compareMonthB)} (ماه پایه)
              </div>
              <div className="text-base font-extrabold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
                {formatCurrency(momComparison.monthBTotal, group.baseCurrency)}
              </div>
            </div>

            <div
              className={`p-3.5 rounded-xl border ${
                momComparison.diffTotal > 0
                  ? 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900'
                  : momComparison.diffTotal < 0
                  ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900'
                  : 'bg-stone-50 dark:bg-slate-800/50 border-stone-200 dark:border-slate-800'
              }`}
            >
              <div className="text-xs text-slate-600 dark:text-slate-300">
                تغییر کل مخارج ماهانه
              </div>
              <div className="flex items-center justify-between gap-2 mt-1">
                <span
                  className={`text-sm sm:text-base font-extrabold tabular-nums ${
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

                {/* Percentage Change Badge (e.g. +۱۸٪ افزایش in red or -۱۲٪ کاهش in green) */}
                {momComparison.diffTotal > 0 ? (
                  <span className="inline-flex items-center gap-0.5 text-xs font-extrabold text-rose-600 dark:text-rose-400">
                    <ArrowUpRight className="w-3.5 h-3.5" />
                    <span>
                      {momComparison.percentChangeTotal !== null
                        ? `+${toPersianDigits(momComparison.percentChangeTotal)}٪ افزایش`
                        : 'هزینه جدید'}
                    </span>
                  </span>
                ) : momComparison.diffTotal < 0 ? (
                  <span className="inline-flex items-center gap-0.5 text-xs font-extrabold text-emerald-700 dark:text-emerald-400">
                    <ArrowDownRight className="w-3.5 h-3.5" />
                    <span>
                      {momComparison.percentChangeTotal !== null
                        ? `${toPersianDigits(momComparison.percentChangeTotal)}٪ کاهش`
                        : 'کاهش کامل'}
                    </span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-slate-500">
                    <Minus className="w-3.5 h-3.5" />
                    <span>۰٪ بدون تغییر</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Category-by-Category Change Table */}
          {momComparison.categoryChanges.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400 bg-stone-50/60 dark:bg-slate-800/30 rounded-xl">
              در هیچ‌کدام از دو ماه انتخاب‌شده هزینه‌ای ثبت نشده است.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-stone-200 dark:border-slate-800">
              <table className="w-full text-right text-xs">
                <thead className="bg-stone-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-b border-stone-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 px-3 font-bold">دسته‌بندی</th>
                    <th className="py-2.5 px-3 font-bold">
                      {getPersianMonthLabel(compareMonthA)}
                    </th>
                    <th className="py-2.5 px-3 font-bold">
                      {getPersianMonthLabel(compareMonthB)}
                    </th>
                    <th className="py-2.5 px-3 font-bold">اختلاف مبلغ</th>
                    <th className="py-2.5 px-3 font-bold">درصد تغییر</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-slate-800">
                  {momComparison.categoryChanges.map((row) => (
                    <tr
                      key={row.categoryId}
                      className="hover:bg-stone-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-slate-100">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-xs shrink-0"
                            style={{ backgroundColor: row.colorHex }}
                          />
                          <span>{row.iconName}</span>
                          <span>{row.nameFa}</span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                        {formatCurrency(row.monthAAmount, group.baseCurrency)}
                      </td>
                      <td className="py-2.5 px-3 tabular-nums text-slate-500 dark:text-slate-400">
                        {formatCurrency(row.monthBAmount, group.baseCurrency)}
                      </td>
                      <td
                        className={`py-2.5 px-3 tabular-nums font-bold ${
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
                      <td className="py-2.5 px-3">
                        {row.diffAmount > 0 ? (
                          <span className="font-bold text-rose-600 dark:text-rose-400">
                            {row.percentChange !== null
                              ? `+${toPersianDigits(row.percentChange)}٪ افزایش`
                              : 'جدید در این ماه'}
                          </span>
                        ) : row.diffAmount < 0 ? (
                          <span className="font-bold text-emerald-700 dark:text-emerald-400">
                            {row.percentChange !== null
                              ? `${toPersianDigits(row.percentChange)}٪ کاهش`
                              : 'حذف کامل'}
                          </span>
                        ) : (
                          <span className="text-slate-400">بدون تغییر</span>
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

      {/* Main 2-Column Grid: Category Chart & Recurring Monthly Expenses */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Column 1: Donut Chart & Category Breakdown (6 cols) */}
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-stone-100 dark:border-slate-800 pb-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <PieChartIcon className="w-5 h-5 text-teal-600 dark:text-teal-400" />
              <span>نمودار هزینه‌ها به تفکیک دسته‌بندی</span>
            </h3>
          </div>

          {categoryBreakdown.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              در این بازه زمانی هزینه‌ای ثبت نشده است.
            </div>
          ) : (
            <div className="space-y-6">
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={categoryBreakdown}
                      dataKey="amountBase"
                      nameKey="nameFa"
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={92}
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

              <div className="divide-y divide-stone-100 dark:divide-slate-800">
                {categoryBreakdown.map((cat) => (
                  <div
                    key={cat.categoryId}
                    className="py-3 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className="w-3 h-3 rounded-xs shrink-0"
                        style={{ backgroundColor: cat.colorHex }}
                      />
                      <div>
                        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {cat.iconName} {cat.nameFa}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {cat.count} تراکنش · {toPersianDigits(cat.percentage)}٪ از کل
                        </div>
                      </div>
                    </div>

                    <div className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                      {formatCurrency(cat.amountBase, group.baseCurrency)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Column 2: Recurring Monthly Expenses (هزینه‌های تکراری) (6 cols) */}
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 dark:border-slate-800 pb-4">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <CalendarClock className="w-5 h-5 text-teal-600 dark:text-teal-400" />
                <span>هزینه‌های تکراری ماهانه (قبوض و اجاره)</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                تعریف هزینه‌های ثابت و ثبت یک‌کلیکی آن‌ها برای ماه جاری ({currentMonthLabel})
              </p>
            </div>

            <div className="flex items-center gap-2">
              {recurringTemplates.length > 0 && (
                <button
                  type="button"
                  onClick={() => onGenerateAllRecurringForMonth(currentMonthKey)}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>ثبت همه برای {currentMonthLabel}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowAddRecurring((prev) => !prev)}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-stone-100 dark:bg-slate-800 hover:bg-stone-200 dark:hover:bg-slate-700 text-xs font-semibold flex items-center gap-1 transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>آیتم جدید</span>
              </button>
            </div>
          </div>

          {/* Add Recurring Template Inline Form */}
          {showAddRecurring && (
            <form
              onSubmit={handleCreateRecurring}
              className="p-4 rounded-xl bg-stone-50 dark:bg-slate-800/60 border border-stone-200 dark:border-slate-700 space-y-3"
            >
              <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                تعریف هزینه تکراری جدید
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={recTitle}
                  onChange={(e) => setRecTitle(e.target.value)}
                  placeholder="عنوان (مثلاً: اجاره خانه، اینترنت...)"
                  className="min-h-[40px] px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-xs"
                />
                <select
                  value={recCategory}
                  onChange={(e) => setRecCategory(e.target.value as CategoryId)}
                  className="min-h-[40px] px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-xs"
                >
                  {groupCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.iconName} {c.nameFa}
                    </option>
                  ))}
                </select>
                <div className="flex gap-2">
                  <input
                    type="number"
                    step="any"
                    min="0"
                    required
                    value={recAmountStr}
                    onChange={(e) => setRecAmountStr(e.target.value)}
                    placeholder="مبلغ"
                    className="flex-1 min-h-[40px] px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-xs tabular-nums"
                  />
                  <select
                    value={recCurrency}
                    onChange={(e) =>
                      setRecCurrency(e.target.value as CurrencyCode)
                    }
                    className="w-24 min-h-[40px] px-2 py-2 rounded-lg bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-xs"
                  >
                    {Object.values(CURRENCIES).map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code}
                      </option>
                    ))}
                  </select>
                </div>

                <select
                  value={recPayerId}
                  onChange={(e) => setRecPayerId(e.target.value)}
                  className="min-h-[40px] px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-xs"
                >
                  {activeMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      پرداخت‌کننده: {formatMemberDisplayName(m, group.members)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <span>روش تقسیم:</span>
                  <select
                    value={recSplitMethod}
                    onChange={(e) =>
                      setRecSplitMethod(e.target.value as SplitMethod)
                    }
                    className="px-2 py-1 rounded-md bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-xs"
                  >
                    <option value="percentage">نسبت درصدی پیش‌فرض گروه</option>
                    <option value="equal">مساوی بین همه</option>
                    <option value="shares">بر اساس سهام پیش‌فرض</option>
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddRecurring(false)}
                    className="px-3 py-1.5 text-xs text-slate-500"
                  >
                    انصراف
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-semibold"
                  >
                    ذخیره الگو
                  </button>
                </div>
              </div>
            </form>
          )}

          {recurringTemplates.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                هنوز هزینه تکراری برای این گروه تعریف نشده است.
              </p>
              <button
                type="button"
                onClick={() => setShowAddRecurring(true)}
                className="text-xs font-semibold text-teal-600 dark:text-teal-400 hover:underline"
              >
                + افزودن اولین هزینه ماهانه (اجاره، قبض برق، اینترنت)
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {recurringTemplates.map((tpl) => {
                const payerMember = group.members.find(
                  (m) => m.id === tpl.payerMemberId
                );
                const payerName = formatMemberDisplayName(
                  payerMember,
                  group.members
                );
                const catMeta = getCategoryMeta(tpl.category, group);
                const isGeneratedForCurrent =
                  tpl.lastGeneratedMonthKey === currentMonthKey;

                return (
                  <div
                    key={tpl.id}
                    className="p-4 rounded-xl bg-stone-50/90 dark:bg-slate-800/40 border border-stone-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="font-bold text-sm text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                        <span>{catMeta.iconName}</span>
                        <span>{tpl.title}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        <span className="font-semibold text-slate-700 dark:text-slate-300">
                          {formatCurrency(tpl.amount, tpl.currency)}
                        </span>
                        <span>·</span>
                        <span>{catMeta.nameFa}</span>
                        <span>·</span>
                        <span>پرداخت توسط {payerName}</span>
                        <span>·</span>
                        <span>
                          {tpl.splitMethod === 'percentage'
                            ? 'تسهیم به نسبت درصدی گروه'
                            : 'تسهیم مساوی'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          onGenerateRecurringExpense(tpl, currentMonthKey)
                        }
                        className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                          isGeneratedForCurrent
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                            : 'bg-teal-600 hover:bg-teal-700 text-white'
                        }`}
                      >
                        {isGeneratedForCurrent ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>ثبت‌شده در {currentMonthLabel} (ثبت مجدد)</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-3.5 h-3.5" />
                            <span>ثبت در {currentMonthLabel}</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => onDeleteRecurringTemplate(tpl.id)}
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                        title="حذف الگوی تکراری"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
