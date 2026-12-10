import * as XLSX from 'xlsx';
import { Group, MemberBalance, SuggestedSettlement, Transaction } from '../types';
import {
  CURRENCIES,
  formatMemberDisplayName,
  formatPersianDate,
  formatPersianDateTime,
  getCategoryMeta,
  getGroupCategories,
  getPersianMonthLabel,
} from './formatters';
import { getTransactionMonthKey } from './financeEngine';

const SPLIT_METHOD_LABELS: Record<string, string> = {
  equal: 'مساوی',
  exact: 'مبلغ دقیق',
  percentage: 'درصدی',
  shares: 'سهامی (ضریب)',
};

const TX_TYPE_LABELS: Record<string, string> = {
  expense: 'هزینه گروهی',
  transfer: 'انتقال / تسویه',
  income: 'درآمد / بازگشت وجه',
};

/**
 * Generates and downloads a real multi-sheet RTL Persian Excel (.xlsx) file for a group:
 * Sheet 1: تراکنش‌ها (Transactions)
 * Sheet 2: تراز و تسویه (Member Balances & Suggested Settlements)
 * Sheet 3: خلاصه ماهانه (Monthly Summary by Category)
 */
export function exportGroupToExcel(
  group: Group,
  transactions: Transaction[],
  balances: MemberBalance[],
  settlements: SuggestedSettlement[]
): void {
  const wb = XLSX.utils.book_new();
  if (!wb.Workbook) wb.Workbook = {};
  wb.Workbook.Views = [{ RTL: true }];

  const baseCurrencySymbol = CURRENCIES[group.baseCurrency]?.symbol || group.baseCurrency;

  // ============================================================================
  // Sheet 1: تراکنش‌ها
  // ============================================================================
  const activeTxs = transactions
    .filter((t) => t.groupId === group.id && !t.isDeleted)
    .sort((a, b) => new Date(b.date || b.createdAt).getTime() - new Date(a.date || a.createdAt).getTime());

  const txRows = activeTxs.map((tx, idx) => {
    const catMeta = getCategoryMeta(tx.category, group);
    const payersText = tx.payers
      .map((p) => {
        const member = group.members.find((m) => m.id === p.memberId);
        return `${formatMemberDisplayName(member, group.members)} (${p.amount.toLocaleString('en-US')})`;
      })
      .join('، ');

    const splitsText = tx.splits
      .map((s) => {
        const member = group.members.find((m) => m.id === s.memberId);
        return `${formatMemberDisplayName(member, group.members)} (${s.amount.toLocaleString('en-US')})`;
      })
      .join('، ');

    return {
      'ردیف': idx + 1,
      'عنوان تراکنش': tx.title,
      'نوع': TX_TYPE_LABELS[tx.type] || tx.type,
      'دسته‌بندی': catMeta.nameFa,
      'مبلغ': tx.amount,
      'ارز': CURRENCIES[tx.currency]?.symbol || tx.currency,
      'نرخ تبدیل': tx.exchangeRate || 1,
      [`معادل (${baseCurrencySymbol})`]: Math.round(tx.baseAmount),
      'پرداخت‌کننده': payersText,
      'روش تسهیم': SPLIT_METHOD_LABELS[tx.splitMethod] || tx.splitMethod,
      'سهم اعضا': splitsText,
      'ماه شمسی': getPersianMonthLabel(getTransactionMonthKey(tx)),
      'تاریخ تراکنش': formatPersianDate(tx.date || tx.createdAt),
      'زمان ثبت در سیستم': formatPersianDateTime(tx.createdAt),
      'یادداشت': tx.note || '',
    };
  });

  const wsTransactions =
    txRows.length > 0
      ? XLSX.utils.json_to_sheet(txRows)
      : XLSX.utils.aoa_to_sheet([
          [
            'ردیف',
            'عنوان تراکنش',
            'نوع',
            'دسته‌بندی',
            'مبلغ',
            'ارز',
            `معادل (${baseCurrencySymbol})`,
            'پرداخت‌کننده',
            'روش تسهیم',
            'تاریخ تراکنش',
            'زمان ثبت در سیستم',
            'یادداشت',
          ],
          ['-', 'هنوز تراکنشی در این گروه ثبت نشده است', '', '', 0, '', 0, '', '', '', '', ''],
        ]);

  (wsTransactions as Record<string, unknown>)['!views'] = [{ rightToLeft: true }];
  wsTransactions['!cols'] = [
    { wch: 7 },
    { wch: 24 },
    { wch: 16 },
    { wch: 18 },
    { wch: 14 },
    { wch: 10 },
    { wch: 10 },
    { wch: 18 },
    { wch: 24 },
    { wch: 14 },
    { wch: 30 },
    { wch: 14 },
    { wch: 16 },
    { wch: 20 },
    { wch: 24 },
  ];
  XLSX.utils.book_append_sheet(wb, wsTransactions, 'تراکنش‌ها');

  // ============================================================================
  // Sheet 2: تراز و تسویه
  // ============================================================================
  const balanceAoa: (string | number)[][] = [
    [`گزارش تراز اعضا و پیشنهاد تسویه - گروه «${group.name}»`],
    [`تاریخ ایجاد گروه: ${formatPersianDate(group.createdAt)} | ارز پایه: ${baseCurrencySymbol}`],
    [],
    ['نام عضو', `مجموع پرداختی (${baseCurrencySymbol})`, `سهم از هزینه‌ها (${baseCurrencySymbol})`, `تراز خالص (${baseCurrencySymbol})`, 'وضعیت'],
  ];

  for (const b of balances) {
    const status =
      b.netBalanceBase > 0
        ? 'طلبکار'
        : b.netBalanceBase < 0
        ? 'بدهکار'
        : 'تسویه شده';
    balanceAoa.push([
      b.memberName,
      b.totalPaidBase,
      b.totalShareBase,
      b.netBalanceBase,
      status,
    ]);
  }

  balanceAoa.push([]);
  balanceAoa.push(['پیشنهادهای تسویه حساب (کمترین تعداد تراکنش)']);
  balanceAoa.push(['ردیف', 'پرداخت‌کننده (بدهکار)', 'دریافت‌کننده (طلبکار)', `مبلغ قابل پرداخت (${baseCurrencySymbol})`]);

  if (settlements.length === 0) {
    balanceAoa.push(['-', 'همه حساب‌های گروه تسویه شده است', '-', 0]);
  } else {
    settlements.forEach((s, idx) => {
      balanceAoa.push([idx + 1, s.fromMemberName, s.toMemberName, s.amountBase]);
    });
  }

  const wsBalances = XLSX.utils.aoa_to_sheet(balanceAoa);
  (wsBalances as Record<string, unknown>)['!views'] = [{ rightToLeft: true }];
  wsBalances['!cols'] = [
    { wch: 22 },
    { wch: 24 },
    { wch: 24 },
    { wch: 24 },
    { wch: 16 },
  ];
  XLSX.utils.book_append_sheet(wb, wsBalances, 'تراز و تسویه');

  // ============================================================================
  // Sheet 3: خلاصه ماهانه
  // ============================================================================
  const expenseTxs = activeTxs.filter((t) => t.type === 'expense');
  const monthKeys = Array.from(
    new Set(expenseTxs.map((t) => getTransactionMonthKey(t)))
  ).sort((a, b) => b.localeCompare(a));

  const groupCategories = getGroupCategories(group);
  const summaryHeader = [
    'ماه شمسی',
    ...groupCategories.map((c) => c.nameFa),
    `مجموع کل ماه (${baseCurrencySymbol})`,
    'تعداد تراکنش',
  ];

  const summaryAoa: (string | number)[][] = [summaryHeader];

  if (monthKeys.length === 0) {
    summaryAoa.push([
      'بدون هزینه ثبت‌شده',
      ...groupCategories.map(() => 0),
      0,
      0,
    ]);
  } else {
    for (const mKey of monthKeys) {
      const mTxs = expenseTxs.filter((t) => getTransactionMonthKey(t) === mKey);
      const catSums = groupCategories.map((cat) => {
        const sum = mTxs
          .filter((t) => {
            const resolved = getCategoryMeta(t.category, group);
            return resolved.id === cat.id;
          })
          .reduce((acc, t) => acc + t.baseAmount, 0);
        return Math.round(sum);
      });
      const monthTotal = Math.round(mTxs.reduce((acc, t) => acc + t.baseAmount, 0));
      summaryAoa.push([
        getPersianMonthLabel(mKey),
        ...catSums,
        monthTotal,
        mTxs.length,
      ]);
    }
  }

  const wsMonthly = XLSX.utils.aoa_to_sheet(summaryAoa);
  (wsMonthly as Record<string, unknown>)['!views'] = [{ rightToLeft: true }];
  wsMonthly['!cols'] = summaryHeader.map(() => ({ wch: 18 }));
  XLSX.utils.book_append_sheet(wb, wsMonthly, 'خلاصه ماهانه');

  // Safe filename: HamHesab-[GroupName]-[Date].xlsx
  const safeGroupName = group.name.replace(/[\\/:*?"<>|]/g, '-').trim() || 'Group';
  const dateStr = new Date().toISOString().slice(0, 10);
  const fileName = `HamHesab-${safeGroupName}-${dateStr}.xlsx`;

  XLSX.writeFile(wb, fileName);
}
