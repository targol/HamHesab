import React, { useState } from 'react';
import {
  CalendarClock,
  Check,
  PieChart as PieChartIcon,
  Play,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import {
  CategoryId,
  CurrencyCode,
  Group,
  RecurringExpenseTemplate,
  SplitMethod,
  Transaction,
} from '../types';
import {
  CATEGORIES,
  CURRENCIES,
  PERSIAN_MONTHS,
  formatCurrency,
} from '../utils/formatters';
import { calculateCategoryBreakdown } from '../utils/financeEngine';

interface AnalyticsAndRecurringViewProps {
  group: Group;
  transactions: Transaction[];
  recurringTemplates: RecurringExpenseTemplate[];
  totalGroupExpenseBase: number;
  myTotalShareBase: number;
  persianMonthFilter: string;
  onChangeMonthFilter: (monthKey: string) => void;
  onAddRecurringTemplate: (
    tpl: Omit<RecurringExpenseTemplate, 'id' | 'groupId'>
  ) => void;
  onDeleteRecurringTemplate: (id: string) => void;
  onGenerateRecurringExpense: (template: RecurringExpenseTemplate, targetMonthKey: string) => void;
  onGenerateAllRecurringForMonth: (targetMonthKey: string) => void;
}

export const AnalyticsAndRecurringView: React.FC<AnalyticsAndRecurringViewProps> = ({
  group,
  transactions,
  recurringTemplates,
  totalGroupExpenseBase,
  myTotalShareBase,
  persianMonthFilter,
  onChangeMonthFilter,
  onAddRecurringTemplate,
  onDeleteRecurringTemplate,
  onGenerateRecurringExpense,
  onGenerateAllRecurringForMonth,
}) => {
  const activeMembers = group.members.filter((m) => !m.isArchived);
  const currentMonthKey = persianMonthFilter === 'all' ? '1405-09' : persianMonthFilter;
  const currentMonthLabel =
    PERSIAN_MONTHS.find((m) => m.key === currentMonthKey)?.label || 'آذر ۱۴۰۵';

  const categoryBreakdown = calculateCategoryBreakdown(
    group,
    transactions,
    persianMonthFilter
  );

  // New Recurring Form state
  const [showAddRecurring, setShowAddRecurring] = useState(false);
  const [recTitle, setRecTitle] = useState('');
  const [recCategory, setRecCategory] = useState<CategoryId>('bills');
  const [recAmountStr, setRecAmountStr] = useState('');
  const [recCurrency, setRecCurrency] = useState<CurrencyCode>(group.baseCurrency);
  const [recPayerId, setRecPayerId] = useState(group.activeMemberId || activeMembers[0]?.id || '');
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

  const activeMemberName =
    group.members.find((m) => m.id === group.activeMemberId)?.name || 'من';

  return (
    <div className="space-y-6">
      {/* Month Filter & KPI Summary Strip */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
              گزارش تحلیلی مخارج و تفکیک دسته‌بندی
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              بررسی سهم شخصی شما و توزیع هزینه‌های گروه در دوره انتخاب‌شده
            </p>
          </div>

          {/* Month Filter Segmented Buttons */}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-stone-100 dark:bg-slate-800 rounded-xl">
            <button
              type="button"
              onClick={() => onChangeMonthFilter('all')}
              className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                persianMonthFilter === 'all'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              کل دوره‌ها
            </button>
            {PERSIAN_MONTHS.slice(0, 3).map((m) => (
              <button
                key={m.key}
                type="button"
                onClick={() => onChangeMonthFilter(m.key)}
                className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  persianMonthFilter === m.key
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {/* 3-Column KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-stone-100 dark:border-slate-800">
          <div className="p-4 rounded-xl bg-stone-50 dark:bg-slate-800/50">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              مجموع کل هزینه‌های گروه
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
                ? `${Math.round((myTotalShareBase / totalGroupExpenseBase) * 100)}٪`
                : '۰٪'}
            </div>
          </div>
        </div>
      </div>

      {/* Main 2-Column Grid: Category Chart & Recurring Monthly Expenses */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left/Right 1: Donut Chart & Category Breakdown (6 cols) */}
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
                          {cat.nameFa}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {cat.count} تراکنش · {cat.percentage}٪ از کل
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
                  {Object.values(CATEGORIES).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nameFa}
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
                    onChange={(e) => setRecCurrency(e.target.value as CurrencyCode)}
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
                      پرداخت‌کننده: {m.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <span>روش تقسیم:</span>
                  <select
                    value={recSplitMethod}
                    onChange={(e) => setRecSplitMethod(e.target.value as SplitMethod)}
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
                const payerName =
                  group.members.find((m) => m.id === tpl.payerMemberId)?.name || 'نامشخص';
                const isGeneratedForCurrent = tpl.lastGeneratedMonthKey === currentMonthKey;

                return (
                  <div
                    key={tpl.id}
                    className="p-4 rounded-xl bg-stone-50/90 dark:bg-slate-800/40 border border-stone-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="font-bold text-sm text-slate-900 dark:text-slate-100">
                        {tpl.title}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        <span className="font-semibold text-slate-700 dark:text-slate-300">
                          {formatCurrency(tpl.amount, tpl.currency)}
                        </span>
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
                        onClick={() => onGenerateRecurringExpense(tpl, currentMonthKey)}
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
