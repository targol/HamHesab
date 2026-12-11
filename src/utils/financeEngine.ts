import {
  CategoryId,
  Group,
  ItemizedReceiptData,
  MemberBalance,
  RecurringExpenseTemplate,
  SplitEntry,
  SplitMethod,
  SuggestedSettlement,
  Transaction,
} from '../types';
import {
  PERSIAN_MONTH_NAMES,
  dateToPersianMonthKey,
  formatCurrency,
  formatMemberDisplayName,
  getCategoryMeta,
  getGroupCategories,
} from './formatters';

/**
 * Resolves the effective Persian month key for a transaction (using tx.persianMonthKey or deriving from tx.date)
 */
export function getTransactionMonthKey(tx: Transaction): string {
  if (tx.persianMonthKey && /^\d{4}-\d{2}$/.test(tx.persianMonthKey)) {
    return tx.persianMonthKey;
  }
  return dateToPersianMonthKey(tx.date || tx.createdAt);
}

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
  myTotalShareBase: number;
} {
  const activeTxs = transactions.filter(
    (t) =>
      t.groupId === group.id &&
      !t.isDeleted &&
      (persianMonthFilter === 'all' || getTransactionMonthKey(t) === persianMonthFilter)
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

  for (const tx of activeTxs) {
    const rate = tx.exchangeRate || 1;

    if (tx.type === 'expense') {
      totalGroupExpenseBase += tx.baseAmount;

      const payersList = Array.isArray(tx.payers) ? tx.payers : [];
      for (const payer of payersList) {
        const entry = balanceMap.get(payer.memberId);
        if (entry && Number.isFinite(payer.amount) && payer.amount > 0) {
          const paidBase = payer.amount * rate;
          entry.totalPaidBase += paidBase;
          entry.netBalanceBase += paidBase;
        }
      }

      const splitsList = Array.isArray(tx.splits) ? tx.splits : [];
      for (const split of splitsList) {
        const entry = balanceMap.get(split.memberId);
        if (entry && Number.isFinite(split.amount) && split.amount > 0) {
          const shareBase = split.amount * rate;
          entry.totalShareBase += shareBase;
          entry.netBalanceBase -= shareBase;
        }
      }
    } else if (tx.type === 'transfer') {
      const senders = Array.isArray(tx.payers) ? tx.payers : [];
      for (const sender of senders) {
        const entry = balanceMap.get(sender.memberId);
        if (entry && Number.isFinite(sender.amount) && sender.amount > 0) {
          const sentBase = sender.amount * rate;
          entry.totalPaidBase += sentBase;
          entry.netBalanceBase += sentBase;
        }
      }
      const receivers = Array.isArray(tx.splits) ? tx.splits : [];
      for (const receiver of receivers) {
        const entry = balanceMap.get(receiver.memberId);
        if (entry && Number.isFinite(receiver.amount) && receiver.amount > 0) {
          const receivedBase = receiver.amount * rate;
          entry.totalPaidBase -= receivedBase;
          entry.netBalanceBase -= receivedBase;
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
    myTotalShareBase,
  };
}

/**
 * Minimum Transactions Debt Simplification Algorithm
 */
export function simplifyGroupDebts(balances: MemberBalance[]): SuggestedSettlement[] {
  const EPSILON = 1;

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
 * High-precision percentage distribution (6 decimal places, e.g., 33.333333 / 33.333333 / 33.333334)
 * so repeating fractions like 100/3 do not create large discrepancies on big amounts.
 */
export function distributeHighPrecisionPercentages(count: number): number[] {
  if (count <= 0) return [];
  const PRECISION = 6;
  const basePct = Number((100 / count).toFixed(PRECISION));
  let running = 0;
  return Array.from({ length: count }, (_, idx) => {
    if (idx === count - 1) {
      return Number((100 - running).toFixed(PRECISION));
    }
    running += basePct;
    return basePct;
  });
}

/**
 * Rebalances active members' defaultPercentage values so they always sum to exactly 100%,
 * affecting only future transactions (past transactions store their own immutable splits).
 * - On remove/archive: scales remaining active members proportionally to 100% (preserving custom ratios).
 * - On add/unarchive: allocates 100/N to each newly added active member and scales existing active
 *   members proportionally to fill the remaining (N-k)/N * 100% share.
 * - With forceEqual=true (or when prior active sum <= 0): distributes 100% equally across active members.
 */
export function rebalanceMemberPercentages<
  T extends { id: string; isArchived?: boolean; defaultPercentage?: number }
>(
  members: T[],
  options?: { newlyAddedIds?: string[]; forceEqual?: boolean }
): T[] {
  const PRECISION = 6;
  const activeMembers = members.filter((m) => !m.isArchived);
  const activeCount = activeMembers.length;

  if (activeCount === 0) {
    return members.map((m) => ({ ...m, defaultPercentage: 0 }));
  }

  const newlyAddedSet = new Set(options?.newlyAddedIds || []);
  const forceEqual = Boolean(options?.forceEqual);

  const existingActive = activeMembers.filter((m) => !newlyAddedSet.has(m.id));
  const newlyAddedActive = activeMembers.filter((m) => newlyAddedSet.has(m.id));

  const existingSum = existingActive.reduce(
    (sum, m) =>
      sum +
      (typeof m.defaultPercentage === 'number' &&
      Number.isFinite(m.defaultPercentage) &&
      m.defaultPercentage > 0
        ? m.defaultPercentage
        : 0),
    0
  );

  const pctById = new Map<string, number>();

  if (forceEqual || existingActive.length === 0 || existingSum <= 0.0001) {
    const equalPcts = distributeHighPrecisionPercentages(activeCount);
    activeMembers.forEach((m, idx) => {
      pctById.set(m.id, equalPcts[idx] ?? 0);
    });
  } else {
    const newSharePerMember =
      newlyAddedActive.length > 0 ? 100 / activeCount : 0;
    const totalForNew = newSharePerMember * newlyAddedActive.length;
    const targetForExisting = Math.max(0, 100 - totalForNew);

    let running = 0;
    activeMembers.forEach((m, idx) => {
      if (idx === activeCount - 1) {
        pctById.set(m.id, Math.max(0, Number((100 - running).toFixed(PRECISION))));
        return;
      }

      let rawPct: number;
      if (newlyAddedSet.has(m.id)) {
        rawPct = newSharePerMember;
      } else {
        const prev =
          typeof m.defaultPercentage === 'number' &&
          Number.isFinite(m.defaultPercentage) &&
          m.defaultPercentage > 0
            ? m.defaultPercentage
            : 0;
        rawPct = (prev / existingSum) * targetForExisting;
      }
      const rounded = Math.max(0, Number(rawPct.toFixed(PRECISION)));
      running += rounded;
      pctById.set(m.id, rounded);
    });
  }

  return members.map((m) =>
    m.isArchived
      ? { ...m, defaultPercentage: 0 }
      : { ...m, defaultPercentage: pctById.get(m.id) ?? 0 }
  );
}

/**
 * Largest-remainder (Hamilton) distribution in integer units (or cents for small/decimal currencies).
 * Guarantees that:
 * 1) The sum of all split amounts equals totalAmount exactly.
 * 2) Equal weights differ by at most 1 smallest unit (1 Toman or 0.01 USD), even on very large amounts.
 */
function distributeByWeights(
  totalAmount: number,
  weights: number[],
  isIntegerCurrency: boolean
): number[] {
  const count = weights.length;
  if (count === 0) return [];

  const scale = isIntegerCurrency ? 1 : 100;
  const totalUnits = Math.round(totalAmount * scale);
  const totalWeight = weights.reduce((acc, w) => acc + Math.max(0, w), 0);

  if (totalWeight <= 0) {
    return weights.map(() => 0);
  }

  const rawItems = weights.map((w, idx) => {
    const safeW = Math.max(0, w);
    const exactUnits = (totalUnits * safeW) / totalWeight;
    const floorUnits = Math.floor(exactUnits);
    return {
      idx,
      floorUnits,
      fraction: exactUnits - floorUnits,
    };
  });

  const floorSum = rawItems.reduce((acc, item) => acc + item.floorUnits, 0);
  let remainder = totalUnits - floorSum;

  const sortedByFraction = [...rawItems].sort((a, b) => {
    if (b.fraction !== a.fraction) return b.fraction - a.fraction;
    return a.idx - b.idx;
  });

  const finalUnits = rawItems.map((item) => item.floorUnits);
  let cursor = 0;
  while (remainder > 0 && cursor < sortedByFraction.length) {
    finalUnits[sortedByFraction[cursor].idx] += 1;
    remainder -= 1;
    cursor += 1;
  }

  return finalUnits.map((u) =>
    isIntegerCurrency ? u : Number((u / scale).toFixed(2))
  );
}

/**
 * Compute split amounts for selected members based on SplitMethod
 */
export function computeSplitsForAmount(
  totalAmount: number,
  method: SplitMethod,
  selectedMemberIds: string[],
  customValues: Record<string, number>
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
    const weights = selectedMemberIds.map(() => 1);
    const amounts = distributeByWeights(totalAmount, weights, isIntegerCurrency);
    const splits: SplitEntry[] = selectedMemberIds.map((id, idx) => ({
      memberId: id,
      amount: amounts[idx],
    }));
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
            ? `مجموع مبالغ واردشده ${remaining.toLocaleString('en-US')} واحد کمتر از مبلغ کل است.`
            : `مجموع مبالغ واردشده ${Math.abs(remaining).toLocaleString('en-US')} واحد بیشتر از مبلغ کل است.`,
      };
    }
    return { splits, isValid: true };
  }

  if (method === 'percentage') {
    const pctList = selectedMemberIds.map((id) =>
      Math.max(0, Number(customValues[id] || 0))
    );
    const totalPercent = pctList.reduce((acc, v) => acc + v, 0);

    if (Math.abs(totalPercent - 100) > 0.1) {
      return {
        splits: selectedMemberIds.map((id, idx) => ({
          memberId: id,
          percentage: pctList[idx],
          amount: roundUnit((totalAmount * pctList[idx]) / 100),
        })),
        isValid: false,
        errorMessage: `مجموع درصدها باید دقیقاً ۱۰۰٪ باشد (مجموع فعلی: ${Number(
          totalPercent.toFixed(4)
        )}٪).`,
      };
    }

    // Normalize by totalPercent with largest-remainder rounding so repeating fractions
    // (like 33.333333 × 3) split evenly to within 1 smallest currency unit on any amount.
    const amounts = distributeByWeights(totalAmount, pctList, isIntegerCurrency);
    const splits: SplitEntry[] = selectedMemberIds.map((id, idx) => ({
      memberId: id,
      percentage: pctList[idx],
      amount: amounts[idx],
    }));
    return { splits, isValid: true };
  }

  const shareList = selectedMemberIds.map((id) =>
    Math.max(0, Number(customValues[id] ?? 1))
  );
  const totalShares = shareList.reduce((acc, s) => acc + s, 0);

  if (totalShares <= 0) {
    return {
      splits: [],
      isValid: false,
      errorMessage: 'مجموع سهام باید بزرگ‌تر از صفر باشد.',
    };
  }

  const amounts = distributeByWeights(totalAmount, shareList, isIntegerCurrency);
  const splits: SplitEntry[] = selectedMemberIds.map((id, idx) => ({
    memberId: id,
    shares: shareList[idx],
    amount: amounts[idx],
  }));

  return { splits, isValid: true };
}

/**
 * Computes total amount and exact per-member splits for an itemized restaurant/receipt expense.
 * - Each line item is divided equally across its selected consumers.
 * - Optional tax/service (+) or discount (-) is distributed proportionally to each member's subtotal.
 * - Uses largest-remainder distribution so the sum of member splits matches totalAmount exactly.
 */
export function computeItemizedReceiptSplits(
  data: ItemizedReceiptData,
  orderedMemberIds: string[]
): {
  itemsSubtotal: number;
  adjustmentDelta: number;
  totalAmount: number;
  splits: SplitEntry[];
  isValid: boolean;
  errorMessage?: string;
} {
  const items = Array.isArray(data.items) ? data.items : [];
  const memberSubtotalMap = new Map<string, number>();

  let itemsSubtotal = 0;
  let validItemCount = 0;
  let hasAmountWithoutConsumers = false;

  for (const item of items) {
    const amount = Number.isFinite(item.amount) && item.amount > 0 ? item.amount : 0;
    const consumers = Array.from(
      new Set(
        (item.consumerMemberIds || []).filter(
          (id) => typeof id === 'string' && id.trim().length > 0
        )
      )
    );

    if (amount > 0 && consumers.length === 0) {
      hasAmountWithoutConsumers = true;
      continue;
    }

    if (amount > 0 && consumers.length > 0) {
      validItemCount += 1;
      itemsSubtotal += amount;
      const perConsumer = amount / consumers.length;
      for (const memberId of consumers) {
        memberSubtotalMap.set(
          memberId,
          (memberSubtotalMap.get(memberId) || 0) + perConsumer
        );
      }
    }
  }

  if (hasAmountWithoutConsumers) {
    return {
      itemsSubtotal,
      adjustmentDelta: 0,
      totalAmount: itemsSubtotal,
      splits: [],
      isValid: false,
      errorMessage: 'برای هر آیتم دارای مبلغ، حداقل یک نفر را انتخاب کنید.',
    };
  }

  if (validItemCount === 0 || itemsSubtotal <= 0) {
    return {
      itemsSubtotal: 0,
      adjustmentDelta: 0,
      totalAmount: 0,
      splits: [],
      isValid: false,
      errorMessage: 'حداقل یک آیتم با مبلغ و مصرف‌کننده وارد کنید.',
    };
  }

  const adjType = data.adjustmentType || 'none';
  const adjMode = data.adjustmentMode || 'percent';
  const rawAdjVal =
    Number.isFinite(data.adjustmentValue) && data.adjustmentValue > 0
      ? data.adjustmentValue
      : 0;

  let adjustmentDelta = 0;
  if (adjType === 'tax' && rawAdjVal > 0) {
    adjustmentDelta =
      adjMode === 'percent' ? (itemsSubtotal * rawAdjVal) / 100 : rawAdjVal;
  } else if (adjType === 'discount' && rawAdjVal > 0) {
    if (adjMode === 'percent' && rawAdjVal >= 100) {
      return {
        itemsSubtotal,
        adjustmentDelta: -itemsSubtotal,
        totalAmount: 0,
        splits: [],
        isValid: false,
        errorMessage: 'درصد تخفیف باید کمتر از ۱۰۰٪ باشد.',
      };
    }
    adjustmentDelta = -(adjMode === 'percent'
      ? (itemsSubtotal * rawAdjVal) / 100
      : rawAdjVal);
  }

  const rawTotal = itemsSubtotal + adjustmentDelta;
  if (rawTotal <= 0) {
    return {
      itemsSubtotal,
      adjustmentDelta,
      totalAmount: 0,
      splits: [],
      isValid: false,
      errorMessage: 'مبلغ تخفیف نمی‌تواند بیشتر یا برابر با جمع آیتم‌ها باشد.',
    };
  }

  const isIntegerCurrency = rawTotal >= 1000 || itemsSubtotal >= 1000;
  const roundVal = (v: number) =>
    isIntegerCurrency ? Math.round(v) : Number(v.toFixed(2));

  const totalAmount = roundVal(rawTotal);
  const roundedSubtotal = roundVal(itemsSubtotal);
  const roundedDelta = roundVal(totalAmount - roundedSubtotal);

  // Preserve consistent member ordering
  const involvedIds: string[] = [];
  for (const id of orderedMemberIds) {
    if ((memberSubtotalMap.get(id) || 0) > 0) {
      involvedIds.push(id);
    }
  }
  for (const id of memberSubtotalMap.keys()) {
    if (!involvedIds.includes(id) && (memberSubtotalMap.get(id) || 0) > 0) {
      involvedIds.push(id);
    }
  }

  const weights = involvedIds.map((id) => memberSubtotalMap.get(id) || 0);
  const distributedAmounts = distributeByWeights(
    totalAmount,
    weights,
    isIntegerCurrency
  );

  const splits: SplitEntry[] = involvedIds.map((id, idx) => ({
    memberId: id,
    amount: distributedAmounts[idx] ?? 0,
  }));

  return {
    itemsSubtotal: roundedSubtotal,
    adjustmentDelta: roundedDelta,
    totalAmount,
    splits,
    isValid: true,
  };
}

/**
 * Category breakdown for analytics charts (resolves dynamic/edited group categories)
 */
export function calculateCategoryBreakdown(
  group: Group,
  transactions: Transaction[],
  persianMonthFilter: string = 'all'
): {
  categoryId: CategoryId;
  nameFa: string;
  colorHex: string;
  iconName: string;
  amountBase: number;
  percentage: number;
  count: number;
}[] {
  const expenseTxs = transactions.filter(
    (t) =>
      t.groupId === group.id &&
      !t.isDeleted &&
      t.type === 'expense' &&
      (persianMonthFilter === 'all' || getTransactionMonthKey(t) === persianMonthFilter)
  );

  const total = expenseTxs.reduce((acc, t) => acc + t.baseAmount, 0);
  const byCat = new Map<string, { amount: number; count: number }>();

  for (const tx of expenseTxs) {
    const meta = getCategoryMeta(tx.category, group);
    const key = meta.id;
    const prev = byCat.get(key) || { amount: 0, count: 0 };
    byCat.set(key, {
      amount: prev.amount + tx.baseAmount,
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
        percentage: total > 0 ? Math.round((data.amount / total) * 100) : 0,
        count: data.count,
      };
    })
    .sort((a, b) => b.amountBase - a.amountBase);
}

/**
 * 12-Month Annual Trend for a selected Persian year (e.g., "1405") and optional category filter
 */
export function calculateAnnualMonthlyTrend(
  group: Group,
  transactions: Transaction[],
  persianYear: string,
  categoryFilter: string = 'all'
): {
  monthKey: string;
  monthName: string;
  totalAmountBase: number;
  txCount: number;
}[] {
  const activeExpenses = transactions.filter((t) => {
    if (t.groupId !== group.id || t.isDeleted || t.type !== 'expense') return false;
    if (categoryFilter !== 'all') {
      const resolved = getCategoryMeta(t.category, group);
      if (resolved.id !== categoryFilter && t.category !== categoryFilter) {
        return false;
      }
    }
    return true;
  });

  return PERSIAN_MONTH_NAMES.map((m) => {
    const monthKey = `${persianYear}-${m.num}`;
    const monthTxs = activeExpenses.filter((t) => getTransactionMonthKey(t) === monthKey);
    const totalAmountBase = Math.round(
      monthTxs.reduce((sum, t) => sum + t.baseAmount, 0)
    );
    return {
      monthKey,
      monthName: m.name,
      totalAmountBase,
      txCount: monthTxs.length,
    };
  });
}

export interface CategoryMoMChangeItem {
  categoryId: string;
  nameFa: string;
  colorHex: string;
  iconName: string;
  monthAAmount: number;
  monthBAmount: number;
  diffAmount: number;
  percentChange: number | null; // null when monthBAmount === 0 and monthAAmount > 0 ("جدید")
}

/**
 * Month-over-Month (MoM) Comparison between two Persian months:
 * monthAKey = target/current month (e.g., '1405-09')
 * monthBKey = comparison/previous month (e.g., '1405-08')
 */
export function calculateMonthOverMonthComparison(
  group: Group,
  transactions: Transaction[],
  monthAKey: string,
  monthBKey: string
): {
  monthATotal: number;
  monthBTotal: number;
  diffTotal: number;
  percentChangeTotal: number | null;
  categoryChanges: CategoryMoMChangeItem[];
} {
  const activeExpenses = transactions.filter(
    (t) => t.groupId === group.id && !t.isDeleted && t.type === 'expense'
  );

  const monthATxs = activeExpenses.filter((t) => getTransactionMonthKey(t) === monthAKey);
  const monthBTxs = activeExpenses.filter((t) => getTransactionMonthKey(t) === monthBKey);

  const monthATotal = Math.round(monthATxs.reduce((s, t) => s + t.baseAmount, 0));
  const monthBTotal = Math.round(monthBTxs.reduce((s, t) => s + t.baseAmount, 0));
  const diffTotal = monthATotal - monthBTotal;
  const percentChangeTotal =
    monthBTotal > 0
      ? Math.round(((monthATotal - monthBTotal) / monthBTotal) * 100)
      : monthATotal > 0
      ? null
      : 0;

  const allCategories = getGroupCategories(group);
  const mapA = new Map<string, number>();
  const mapB = new Map<string, number>();

  for (const tx of monthATxs) {
    const meta = getCategoryMeta(tx.category, group);
    mapA.set(meta.id, (mapA.get(meta.id) || 0) + tx.baseAmount);
  }
  for (const tx of monthBTxs) {
    const meta = getCategoryMeta(tx.category, group);
    mapB.set(meta.id, (mapB.get(meta.id) || 0) + tx.baseAmount);
  }

  const seenIds = new Set<string>([
    ...allCategories.map((c) => c.id),
    ...Array.from(mapA.keys()),
    ...Array.from(mapB.keys()),
  ]);

  const categoryChanges: CategoryMoMChangeItem[] = [];
  for (const catId of seenIds) {
    const aAmt = Math.round(mapA.get(catId) || 0);
    const bAmt = Math.round(mapB.get(catId) || 0);
    if (aAmt === 0 && bAmt === 0) continue;

    const meta = getCategoryMeta(catId, group);
    const diff = aAmt - bAmt;
    const pct =
      bAmt > 0
        ? Math.round(((aAmt - bAmt) / bAmt) * 100)
        : aAmt > 0
        ? null
        : 0;

    categoryChanges.push({
      categoryId: catId,
      nameFa: meta.nameFa,
      colorHex: meta.colorHex,
      iconName: meta.iconName || '📦',
      monthAAmount: aAmt,
      monthBAmount: bAmt,
      diffAmount: diff,
      percentChange: pct,
    });
  }

  categoryChanges.sort((x, y) => Math.abs(y.diffAmount) - Math.abs(x.diffAmount));

  return {
    monthATotal,
    monthBTotal,
    diffTotal,
    percentChangeTotal,
    categoryChanges,
  };
}

/**
 * Strict Category Deletion Guard:
 * Checks ALL transactions (including soft-deleted/trash items) and recurring templates
 * in the group to see if any item references this category ID or its Persian name.
 */
export function isCategoryUsedInGroup(
  categoryId: string,
  group: Group,
  transactions: Transaction[],
  recurringTemplates: RecurringExpenseTemplate[]
): { isUsed: boolean; count: number } {
  const meta = getCategoryMeta(categoryId, group);
  const txCount = transactions.filter(
    (t) =>
      t.groupId === group.id &&
      (t.category === categoryId || t.category === meta.nameFa)
  ).length;

  const recCount = recurringTemplates.filter(
    (r) =>
      r.groupId === group.id &&
      (r.category === categoryId || r.category === meta.nameFa)
  ).length;

  const totalCount = txCount + recCount;
  return {
    isUsed: totalCount > 0,
    count: totalCount,
  };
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
  const RLM = '\u200F';
  const lines: string[] = [];
  lines.push(`${RLM}📊 خلاصه تسویه گروه «${group.name}»`);
  lines.push(`${RLM}━━━━━━━━━━━━━━`);
  lines.push(
    `${RLM}💰 جمع کل هزینه‌ها: ${formatCurrency(
      totalGroupExpenseBase,
      group.baseCurrency
    )}`
  );
  lines.push('');
  lines.push(`${RLM}⚖️ تراز اعضا:`);
  for (const b of balances) {
    if (b.netBalanceBase > 0) {
      lines.push(
        `${RLM}🟢 ${b.memberName}: +${formatCurrency(
          b.netBalanceBase,
          group.baseCurrency
        )} (طلبکار)`
      );
    } else if (b.netBalanceBase < 0) {
      lines.push(
        `${RLM}🔴 ${b.memberName}: -${formatCurrency(
          Math.abs(b.netBalanceBase),
          group.baseCurrency
        )} (بدهکار)`
      );
    } else {
      lines.push(`${RLM}⚪️ ${b.memberName}: تسویه (۰)`);
    }
  }

  lines.push('');
  lines.push(`${RLM}💸 واریزی‌های تسویه:`);
  if (settlements.length === 0) {
    lines.push(`${RLM}✅ همه حساب‌ها تسویه است.`);
  } else {
    settlements.forEach((s) => {
      lines.push(
        `${RLM}• ${s.fromMemberName} ⬅️ ${s.toMemberName}: ${formatCurrency(
          s.amountBase,
          group.baseCurrency
        )}`
      );
    });
  }
  lines.push(`${RLM}━━━━━━━━━━━━━━`);
  lines.push(`${RLM}محاسبه‌شده با هم‌حساب`);
  return lines.join('\n');
}
