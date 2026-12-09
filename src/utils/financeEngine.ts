import {
  CategoryId,
  Group,
  MemberBalance,
  SplitEntry,
  SplitMethod,
  SuggestedSettlement,
  Transaction,
} from '../types';
import { CATEGORIES, formatCurrency, formatMemberDisplayName } from './formatters';

/**
 * Calculates net balances, total paid out of pocket, and total personal expense share
 * for every member in the group (excluding soft-deleted transactions in Trash).
 */
export function calculateGroupBalances(
  group: Group,
  transactions: Transaction[],
  persianMonthFilter: string = 'all'
): {
  balances: MemberBalance[];
  totalGroupExpenseBase: number;
  totalGroupIncomeBase: number;
  myTotalShareBase: number;
} {
  const activeTxs = transactions.filter(
    (t) =>
      t.groupId === group.id &&
      !t.isDeleted &&
      (persianMonthFilter === 'all' || t.persianMonthKey === persianMonthFilter)
  );

  const balanceMap = new Map<string, MemberBalance>();
  for (const m of group.members) {
    balanceMap.set(m.id, {
      memberId: m.id,
      memberName: formatMemberDisplayName(m, group.members),
      isArchived: m.isArchived,
      totalPaidBase: 0,
      totalShareBase: 0,
      netBalanceBase: 0,
    });
  }

  let totalGroupExpenseBase = 0;
  let totalGroupIncomeBase = 0;

  for (const tx of activeTxs) {
    const rate = tx.exchangeRate || 1;

    if (tx.type === 'expense') {
      totalGroupExpenseBase += tx.baseAmount;

      for (const payer of tx.payers) {
        const entry = balanceMap.get(payer.memberId);
        if (entry) {
          const paidBase = payer.amount * rate;
          entry.totalPaidBase += paidBase;
          entry.netBalanceBase += paidBase;
        }
      }

      for (const split of tx.splits) {
        const entry = balanceMap.get(split.memberId);
        if (entry) {
          const shareBase = split.amount * rate;
          entry.totalShareBase += shareBase;
          entry.netBalanceBase -= shareBase;
        }
      }
    } else if (tx.type === 'transfer') {
      // Transfer: payers[0] paid money to splits[0]
      for (const sender of tx.payers) {
        const entry = balanceMap.get(sender.memberId);
        if (entry) {
          const sentBase = sender.amount * rate;
          entry.netBalanceBase += sentBase;
        }
      }
      for (const receiver of tx.splits) {
        const entry = balanceMap.get(receiver.memberId);
        if (entry) {
          const receivedBase = receiver.amount * rate;
          entry.netBalanceBase -= receivedBase;
        }
      }
    } else if (tx.type === 'income') {
      // Shared Income / Refund:
      // payers[] received the funds into their account (so they owe the pot -paidBase)
      // splits[] are the beneficiaries who own a share of the income (+shareBase)
      totalGroupIncomeBase += tx.baseAmount;

      for (const holder of tx.payers) {
        const entry = balanceMap.get(holder.memberId);
        if (entry) {
          const heldBase = holder.amount * rate;
          entry.netBalanceBase -= heldBase;
        }
      }

      for (const beneficiary of tx.splits) {
        const entry = balanceMap.get(beneficiary.memberId);
        if (entry) {
          const benefitBase = beneficiary.amount * rate;
          entry.netBalanceBase += benefitBase;
        }
      }
    }
  }

  const balances = Array.from(balanceMap.values()).map((b) => ({
    ...b,
    totalPaidBase: Math.round(b.totalPaidBase),
    totalShareBase: Math.round(b.totalShareBase),
    netBalanceBase: Math.round(b.netBalanceBase),
  }));

  const myEntry = balances.find((b) => b.memberId === group.activeMemberId);
  const myTotalShareBase = myEntry ? myEntry.totalShareBase : 0;

  return {
    balances,
    totalGroupExpenseBase: Math.round(totalGroupExpenseBase),
    totalGroupIncomeBase: Math.round(totalGroupIncomeBase),
    myTotalShareBase,
  };
}

/**
 * Minimum Transactions Debt Simplification Algorithm
 * 1. First eliminates exact opposite balance pairs (1-to-1 exact settlement).
 * 2. Then matches largest debtor with largest creditor iteratively.
 */
export function simplifyGroupDebts(balances: MemberBalance[]): SuggestedSettlement[] {
  const EPSILON = 1; // 1 unit of base currency tolerance

  const debtors = balances
    .filter((b) => b.netBalanceBase < -EPSILON)
    .map((b) => ({
      id: b.memberId,
      name: b.memberName,
      amount: Math.abs(b.netBalanceBase),
    }));

  const creditors = balances
    .filter((b) => b.netBalanceBase > EPSILON)
    .map((b) => ({
      id: b.memberId,
      name: b.memberName,
      amount: b.netBalanceBase,
    }));

  const settlements: SuggestedSettlement[] = [];

  // Pass 1: Exact match optimization (reduces transaction count when two members cancel out)
  for (let i = 0; i < debtors.length; i++) {
    if (debtors[i].amount <= EPSILON) continue;
    for (let j = 0; j < creditors.length; j++) {
      if (creditors[j].amount <= EPSILON) continue;
      if (Math.abs(debtors[i].amount - creditors[j].amount) <= EPSILON) {
        const settleAmt = Math.round(debtors[i].amount);
        settlements.push({
          fromMemberId: debtors[i].id,
          fromMemberName: debtors[i].name,
          toMemberId: creditors[j].id,
          toMemberName: creditors[j].name,
          amountBase: settleAmt,
        });
        debtors[i].amount = 0;
        creditors[j].amount = 0;
        break;
      }
    }
  }

  // Pass 2: Greedy largest-debtor to largest-creditor matching
  while (true) {
    debtors.sort((a, b) => b.amount - a.amount);
    creditors.sort((a, b) => b.amount - a.amount);

    const topDebtor = debtors[0];
    const topCreditor = creditors[0];

    if (!topDebtor || !topCreditor || topDebtor.amount <= EPSILON || topCreditor.amount <= EPSILON) {
      break;
    }

    const transferAmount = Math.min(topDebtor.amount, topCreditor.amount);
    if (transferAmount > EPSILON) {
      settlements.push({
        fromMemberId: topDebtor.id,
        fromMemberName: topDebtor.name,
        toMemberId: topCreditor.id,
        toMemberName: topCreditor.name,
        amountBase: Math.round(transferAmount),
      });
    }

    topDebtor.amount -= transferAmount;
    topCreditor.amount -= transferAmount;
  }

  return settlements;
}

/**
 * Compute split amounts for selected members based on SplitMethod
 */
export function computeSplitsForAmount(
  totalAmount: number,
  method: SplitMethod,
  selectedMemberIds: string[],
  customValues: Record<string, number> // exact amount, percentage, or shares per memberId
): {
  splits: SplitEntry[];
  isValid: boolean;
  errorMessage?: string;
} {
  if (selectedMemberIds.length === 0) {
    return {
      splits: [],
      isValid: false,
      errorMessage: 'حداقل یک عضو باید در تسهیم انتخاب شود.',
    };
  }

  if (totalAmount <= 0) {
    return {
      splits: selectedMemberIds.map((id) => ({ memberId: id, amount: 0 })),
      isValid: false,
      errorMessage: 'مبلغ کل باید بزرگ‌تر از صفر باشد.',
    };
  }

  const isIntegerCurrency = totalAmount >= 1000;
  const roundUnit = (val: number) =>
    isIntegerCurrency ? Math.round(val) : Number(val.toFixed(2));

  if (method === 'equal') {
    const count = selectedMemberIds.length;
    const rawEach = totalAmount / count;
    const baseEach = roundUnit(rawEach);
    const splits: SplitEntry[] = selectedMemberIds.map((id, idx) => {
      if (idx === count - 1) {
        const prevSum = baseEach * (count - 1);
        return {
          memberId: id,
          amount: roundUnit(totalAmount - prevSum),
        };
      }
      return { memberId: id, amount: baseEach };
    });
    return { splits, isValid: true };
  }

  if (method === 'exact') {
    let sum = 0;
    const splits: SplitEntry[] = selectedMemberIds.map((id) => {
      const val = Number(customValues[id] || 0);
      sum += val;
      return { memberId: id, amount: val };
    });
    const diff = Math.abs(sum - totalAmount);
    const tolerance = isIntegerCurrency ? 1 : 0.02;
    if (diff > tolerance) {
      const remaining = totalAmount - sum;
      return {
        splits,
        isValid: false,
        errorMessage:
          remaining > 0
            ? `مجموع مبالغ واردشده ${ remaining.toLocaleString('en-US') } واحد کمتر از مبلغ کل است.`
            : `مجموع مبالغ واردشده ${ Math.abs(remaining).toLocaleString('en-US') } واحد بیشتر از مبلغ کل است.`,
      };
    }
    return { splits, isValid: true };
  }

  if (method === 'percentage') {
    let totalPercent = 0;
    for (const id of selectedMemberIds) {
      totalPercent += Number(customValues[id] || 0);
    }
    if (Math.abs(totalPercent - 100) > 0.1) {
      return {
        splits: selectedMemberIds.map((id) => ({
          memberId: id,
          percentage: Number(customValues[id] || 0),
          amount: roundUnit((totalAmount * Number(customValues[id] || 0)) / 100),
        })),
        isValid: false,
        errorMessage: `مجموع درصدها باید دقیقاً ۱۰۰٪ باشد (مجموع فعلی: ${totalPercent}٪).`,
      };
    }

    let runningSum = 0;
    const splits: SplitEntry[] = selectedMemberIds.map((id, idx) => {
      const pct = Number(customValues[id] || 0);
      if (idx === selectedMemberIds.length - 1) {
        return {
          memberId: id,
          percentage: pct,
          amount: roundUnit(totalAmount - runningSum),
        };
      }
      const amt = roundUnit((totalAmount * pct) / 100);
      runningSum += amt;
      return { memberId: id, percentage: pct, amount: amt };
    });
    return { splits, isValid: true };
  }

  // method === 'shares'
  let totalShares = 0;
  for (const id of selectedMemberIds) {
    totalShares += Math.max(0, Number(customValues[id] ?? 1));
  }

  if (totalShares <= 0) {
    return {
      splits: [],
      isValid: false,
      errorMessage: 'مجموع سهام باید بزرگ‌تر از صفر باشد.',
    };
  }

  let runningShareSum = 0;
  const splits: SplitEntry[] = selectedMemberIds.map((id, idx) => {
    const sh = Math.max(0, Number(customValues[id] ?? 1));
    if (idx === selectedMemberIds.length - 1) {
      return {
        memberId: id,
        shares: sh,
        amount: roundUnit(totalAmount - runningShareSum),
      };
    }
    const amt = roundUnit((totalAmount * sh) / totalShares);
    runningShareSum += amt;
    return { memberId: id, shares: sh, amount: amt };
  });

  return { splits, isValid: true };
}

/**
 * Category breakdown for analytics charts
 */
export function calculateCategoryBreakdown(
  group: Group,
  transactions: Transaction[],
  persianMonthFilter: string = 'all'
): {
  categoryId: CategoryId;
  nameFa: string;
  colorHex: string;
  amountBase: number;
  percentage: number;
  count: number;
}[] {
  const expenseTxs = transactions.filter(
    (t) =>
      t.groupId === group.id &&
      !t.isDeleted &&
      t.type === 'expense' &&
      (persianMonthFilter === 'all' || t.persianMonthKey === persianMonthFilter)
  );

  const total = expenseTxs.reduce((acc, t) => acc + t.baseAmount, 0);
  const byCat = new Map<CategoryId, { amount: number; count: number }>();

  for (const tx of expenseTxs) {
    const prev = byCat.get(tx.category) || { amount: 0, count: 0 };
    byCat.set(tx.category, {
      amount: prev.amount + tx.baseAmount,
      count: prev.count + 1,
    });
  }

  return Array.from(byCat.entries())
    .map(([categoryId, data]) => {
      const meta = CATEGORIES[categoryId] || CATEGORIES.other;
      return {
        categoryId,
        nameFa: meta.nameFa,
        colorHex: meta.colorHex,
        amountBase: Math.round(data.amount),
        percentage: total > 0 ? Math.round((data.amount / total) * 100) : 0,
        count: data.count,
      };
    })
    .sort((a, b) => b.amountBase - a.amountBase);
}

/**
 * Checks if the active member is allowed to edit or delete a transaction.
 * Archived groups are strictly Read-Only.
 */
export function canMemberModifyTransaction(group: Group, tx: Transaction): boolean {
  if (group.isArchived) return false;
  if (group.permissionMode === 'open') return true;
  const activeMember = group.members.find((m) => m.id === group.activeMemberId);
  if (!activeMember) return false;
  if (activeMember.isAdmin) return true;
  return tx.createdByMemberId === group.activeMemberId;
}

/**
 * Checks if a member has any linked transactions (active or deleted)
 */
export function doesMemberHaveTransactions(
  memberId: string,
  groupId: string,
  transactions: Transaction[]
): boolean {
  return transactions.some(
    (t) =>
      t.groupId === groupId &&
      (t.createdByMemberId === memberId ||
        t.payers.some((p) => p.memberId === memberId && p.amount > 0) ||
        t.splits.some((s) => s.memberId === memberId && s.amount > 0))
  );
}

/**
 * Generates clean formatted Persian settlement summary for Telegram / WhatsApp
 */
export function buildPersianShareSummaryText(
  group: Group,
  balances: MemberBalance[],
  settlements: SuggestedSettlement[],
  totalGroupExpenseBase: number
): string {
  const lines: string[] = [];
  lines.push(`📊 خلاصه صورت‌حساب گروه «${group.name}»`);
  lines.push(`━━━━━━━━━━━━━━`);
  lines.push(`💰 مجموع کل هزینه‌ها: ${formatCurrency(totalGroupExpenseBase, group.baseCurrency)}`);
  lines.push('');
  lines.push('⚖️ وضعیت تراز اعضا:');
  for (const b of balances) {
    if (b.netBalanceBase > 0) {
      lines.push(
        `🟢 ${b.memberName}: +${formatCurrency(b.netBalanceBase, group.baseCurrency)} (طلبکار)`
      );
    } else if (b.netBalanceBase < 0) {
      lines.push(
        `🔴 ${b.memberName}: -${formatCurrency(Math.abs(b.netBalanceBase), group.baseCurrency)} (بدهکار)`
      );
    } else {
      lines.push(`⚪️ ${b.memberName}: بی‌حساب (۰)`);
    }
  }

  lines.push('');
  lines.push('✅ پیشنهاد هوشمند تسویه حساب (کمترین تراکنش):');
  if (settlements.length === 0) {
    lines.push('🎉 همه حساب‌ها تسویه شده است!');
  } else {
    settlements.forEach((s, i) => {
      lines.push(
        `${i + 1}. ${s.fromMemberName} ⬅️ به ${s.toMemberName}: ${formatCurrency(
          s.amountBase,
          group.baseCurrency
        )}`
      );
    });
  }
  lines.push(`━━━━━━━━━━━━━━`);
  lines.push('محاسبه‌شده با اپلیکیشن هم‌حساب');
  return lines.join('\n');
}
