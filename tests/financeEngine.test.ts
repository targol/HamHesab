import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPersianShareSummaryText,
  calculateAnnualMonthlyTrend,
  calculateCategoryBreakdown,
  calculateGroupBalances,
  calculateMonthOverMonthComparison,
  canMemberModifyTransaction,
  computeItemizedReceiptSplits,
  computeSplitsForAmount,
  distributeHighPrecisionPercentages,
  doesMemberHaveTransactions,
  isCategoryUsedInGroup,
  rebalanceMemberPercentages,
  simplifyGroupDebts,
} from '../src/utils/financeEngine';
import {
  dateToPersianMonthKey,
  decodeGroupInviteToken,
  decodeProfileSyncKey,
  encodeGroupInviteToken,
  encodeProfileSyncKey,
  formatCurrency,
  formatMemberDisplayName,
  gregorianToJalali,
  jalaliToGregorian,
  normalizeNumericInput,
  parseFlexibleNumber,
  parseInviteInput,
} from '../src/utils/formatters';
import type {
  Group,
  Member,
  RecurringExpenseTemplate,
  Transaction,
  UserProfile,
} from '../src/types';

function makeGroup(overrides: Partial<Group> = {}): Group {
  const members: Member[] = overrides.members || [
    {
      id: 'm1',
      name: 'علی',
      linkedUserId: 'u1',
      linkedUserTag: '1111',
      isAdmin: true,
      defaultPercentage: 33.333334,
      defaultShares: 1,
    },
    {
      id: 'm2',
      name: 'سارا',
      linkedUserId: 'u2',
      linkedUserTag: '2222',
      isAdmin: false,
      defaultPercentage: 33.333333,
      defaultShares: 1,
    },
    {
      id: 'm3',
      name: 'رضا',
      linkedUserId: 'u3',
      linkedUserTag: '3333',
      isAdmin: false,
      defaultPercentage: 33.333333,
      defaultShares: 1,
    },
  ];
  return {
    id: 'g1',
    inviteCode: 'H050920-7K3',
    name: 'سفر شمال',
    baseCurrency: 'IRT',
    permissionMode: 'open',
    defaultSplitMethod: 'equal',
    creatorUserId: 'u1',
    isArchived: false,
    createdAt: '2026-01-01T10:00:00.000Z',
    activeMemberId: 'm1',
    members,
    ...overrides,
  };
}

function makeTx(overrides: Partial<Transaction>): Transaction {
  return {
    id: 'tx-1',
    groupId: 'g1',
    type: 'expense',
    title: 'شام',
    category: 'food',
    amount: 300000,
    currency: 'IRT',
    exchangeRate: 1,
    baseAmount: 300000,
    date: '2026-04-10',
    persianMonthKey: '1405-01',
    payers: [{ memberId: 'm1', amount: 300000 }],
    splitMethod: 'equal',
    splits: [
      { memberId: 'm1', amount: 100000 },
      { memberId: 'm2', amount: 100000 },
      { memberId: 'm3', amount: 100000 },
    ],
    createdByMemberId: 'm1',
    createdByUserId: 'u1',
    createdAt: '2026-04-10T18:00:00.000Z',
    ...overrides,
  };
}

describe('Finance Engine — Balances, Multi-Payers, Multi-Currency & Settlements', () => {
  it('computes exact zero-sum balances for single payer equal split', () => {
    const group = makeGroup();
    const tx = makeTx({});
    const { balances, totalGroupExpenseBase, myTotalShareBase } =
      calculateGroupBalances(group, [tx]);

    assert.equal(totalGroupExpenseBase, 300000);
    assert.equal(myTotalShareBase, 100000);

    const byId = new Map(balances.map((b) => [b.memberId, b]));
    assert.equal(byId.get('m1')?.netBalanceBase, 200000);
    assert.equal(byId.get('m2')?.netBalanceBase, -100000);
    assert.equal(byId.get('m3')?.netBalanceBase, -100000);

    const sum = balances.reduce((s, b) => s + b.netBalanceBase, 0);
    assert.equal(Math.round(sum), 0);
  });

  it('supports Multiple Payers in a single transaction accurately', () => {
    const group = makeGroup();
    // Total 900,000 IRT: m1 paid 600,000, m2 paid 300,000; split equally 300k each
    const tx = makeTx({
      id: 'tx-multi',
      amount: 900000,
      baseAmount: 900000,
      payers: [
        { memberId: 'm1', amount: 600000 },
        { memberId: 'm2', amount: 300000 },
      ],
      splits: [
        { memberId: 'm1', amount: 300000 },
        { memberId: 'm2', amount: 300000 },
        { memberId: 'm3', amount: 300000 },
      ],
    });

    const { balances } = calculateGroupBalances(group, [tx]);
    const byId = new Map(balances.map((b) => [b.memberId, b]));
    assert.equal(byId.get('m1')?.totalPaidBase, 600000);
    assert.equal(byId.get('m1')?.netBalanceBase, 300000);
    assert.equal(byId.get('m2')?.totalPaidBase, 300000);
    assert.equal(byId.get('m2')?.netBalanceBase, 0);
    assert.equal(byId.get('m3')?.totalPaidBase, 0);
    assert.equal(byId.get('m3')?.netBalanceBase, -300000);
  });

  it('converts foreign currency transactions via exchangeRate and handles settlements (transfer)', () => {
    const group = makeGroup();
    // 100 USD * 70,000 = 7,000,000 IRT paid by m1, split 50/50 between m1 and m2
    const exp = makeTx({
      id: 'tx-usd',
      amount: 100,
      currency: 'USD',
      exchangeRate: 70000,
      baseAmount: 7000000,
      payers: [{ memberId: 'm1', amount: 100 }],
      splits: [
        { memberId: 'm1', amount: 50 },
        { memberId: 'm2', amount: 50 },
      ],
    });
    // m2 settles 3,500,000 IRT back to m1
    const settlement = makeTx({
      id: 'tx-settle',
      type: 'transfer',
      title: 'تسویه حساب',
      category: 'other',
      amount: 3500000,
      currency: 'IRT',
      exchangeRate: 1,
      baseAmount: 3500000,
      payers: [{ memberId: 'm2', amount: 3500000 }],
      splits: [{ memberId: 'm1', amount: 3500000 }],
    });

    const { balances } = calculateGroupBalances(group, [exp, settlement]);
    for (const b of balances) {
      assert.equal(Math.round(b.netBalanceBase), 0);
    }
    const debts = simplifyGroupDebts(balances);
    assert.equal(debts.length, 0);
  });

  it('ignores soft-deleted transactions and filters by Persian monthKey', () => {
    const group = makeGroup();
    const txs = [
      makeTx({ id: 'tx-farvardin', persianMonthKey: '1405-01', amount: 300000, baseAmount: 300000 }),
      makeTx({
        id: 'tx-ordibehesht',
        persianMonthKey: '1405-02',
        amount: 600000,
        baseAmount: 600000,
        payers: [{ memberId: 'm2', amount: 600000 }],
        splits: [
          { memberId: 'm1', amount: 200000 },
          { memberId: 'm2', amount: 200000 },
          { memberId: 'm3', amount: 200000 },
        ],
      }),
      makeTx({
        id: 'tx-deleted',
        persianMonthKey: '1405-01',
        amount: 900000,
        baseAmount: 900000,
        isDeleted: true,
      }),
    ];

    const { balances: farvardinOnly } = calculateGroupBalances(group, txs, '1405-01');
    const m1 = farvardinOnly.find((b) => b.memberId === 'm1');
    assert.equal(m1?.totalPaidBase, 300000);
    assert.equal(m1?.netBalanceBase, 200000);
  });

  it('simplifies multi-party debts with exact-match pairing and minimizes transfers', () => {
    // m1: +500k, m2: +200k, m3: -500k, m4: -200k -> exact pairs: m3->m1 (500k), m4->m2 (200k)
    const settlements = simplifyGroupDebts([
      { memberId: 'm1', memberName: 'علی', totalPaidBase: 500000, totalShareBase: 0, netBalanceBase: 500000 },
      { memberId: 'm2', memberName: 'سارا', totalPaidBase: 200000, totalShareBase: 0, netBalanceBase: 200000 },
      { memberId: 'm3', memberName: 'رضا', totalPaidBase: 0, totalShareBase: 500000, netBalanceBase: -500000 },
      { memberId: 'm4', memberName: 'نگار', totalPaidBase: 0, totalShareBase: 200000, netBalanceBase: -200000 },
    ]);

    assert.equal(settlements.length, 2);
    const pair1 = settlements.find((s) => s.fromMemberId === 'm3' && s.toMemberId === 'm1');
    const pair2 = settlements.find((s) => s.fromMemberId === 'm4' && s.toMemberId === 'm2');
    assert.equal(pair1?.amountBase, 500000);
    assert.equal(pair2?.amountBase, 200000);
  });

  it('includes archived member in balances if they still have nonzero balance', () => {
    const group = makeGroup({
      members: [
        { id: 'm1', name: 'علی', isAdmin: true },
        { id: 'm2', name: 'سارا', isArchived: true },
      ],
    });
    const tx = makeTx({
      amount: 200000,
      baseAmount: 200000,
      payers: [{ memberId: 'm1', amount: 200000 }],
      splits: [
        { memberId: 'm1', amount: 100000 },
        { memberId: 'm2', amount: 100000 },
      ],
    });
    const { balances } = calculateGroupBalances(group, [tx]);
    const archivedBal = balances.find((b) => b.memberId === 'm2');
    assert.ok(archivedBal);
    assert.equal(archivedBal.netBalanceBase, -100000);
  });
});

describe('Finance Engine — Split Methods & Largest-Remainder Precision', () => {
  it('handles equal split on repeating thirds without rounding drift (large IRT & small USD)', () => {
    const irtRes = computeSplitsForAmount(1000000, 'equal', ['m1', 'm2', 'm3'], {});
    assert.equal(irtRes.isValid, true);
    const irtSum = irtRes.splits.reduce((s, x) => s + x.amount, 0);
    assert.equal(irtSum, 1000000);
    const irtAmounts = irtRes.splits.map((s) => s.amount);
    assert.ok(Math.max(...irtAmounts) - Math.min(...irtAmounts) <= 1);

    const usdRes = computeSplitsForAmount(100, 'equal', ['m1', 'm2', 'm3'], {});
    assert.equal(usdRes.isValid, true);
    const usdSum = Number(usdRes.splits.reduce((s, x) => s + x.amount, 0).toFixed(2));
    assert.equal(usdSum, 100);
  });

  it('validates exact splits sum and rejects mismatch', () => {
    const ok = computeSplitsForAmount(500000, 'exact', ['m1', 'm2'], {
      m1: 300000,
      m2: 200000,
    });
    assert.equal(ok.isValid, true);

    const bad = computeSplitsForAmount(500000, 'exact', ['m1', 'm2'], {
      m1: 300000,
      m2: 150000,
    });
    assert.equal(bad.isValid, false);
    assert.ok(bad.errorMessage?.includes('مجموع مبالغ'));
  });

  it('validates percentage splits sum to 100% and computes exact sum', () => {
    const pcts = distributeHighPrecisionPercentages(3);
    assert.equal(Number(pcts.reduce((a, b) => a + b, 0).toFixed(6)), 100);

    const res = computeSplitsForAmount(1000000, 'percentage', ['m1', 'm2', 'm3'], {
      m1: pcts[0],
      m2: pcts[1],
      m3: pcts[2],
    });
    assert.equal(res.isValid, true);
    assert.equal(res.splits.reduce((s, x) => s + x.amount, 0), 1000000);

    const invalid = computeSplitsForAmount(1000000, 'percentage', ['m1', 'm2'], {
      m1: 60,
      m2: 30,
    });
    assert.equal(invalid.isValid, false);
  });

  it('computes shares splits accurately and rejects zero total shares', () => {
    const res = computeSplitsForAmount(600000, 'shares', ['m1', 'm2', 'm3'], {
      m1: 2,
      m2: 1,
      m3: 0,
    });
    assert.equal(res.isValid, true);
    assert.equal(res.splits.find((s) => s.memberId === 'm1')?.amount, 400000);
    assert.equal(res.splits.find((s) => s.memberId === 'm2')?.amount, 200000);
    assert.equal(res.splits.find((s) => s.memberId === 'm3')?.amount, 0);

    const zeroRes = computeSplitsForAmount(600000, 'shares', ['m1', 'm2'], {
      m1: 0,
      m2: 0,
    });
    assert.equal(zeroRes.isValid, false);
  });
});

describe('Finance Engine — Itemized Restaurant Receipt Split', () => {
  it('divides individual and shared items with proportional tax (%) and exact sum invariant', () => {
    // m1: pizza 200k + half salad 50k = 250k
    // m2: burger 100k + half salad 50k = 150k
    // subtotal = 400k, tax 10% = +40k -> total 440k (m1: 275k, m2: 165k)
    const res = computeItemizedReceiptSplits(
      {
        items: [
          { id: 'i1', title: 'پیتزا', amount: 200000, consumerMemberIds: ['m1'] },
          { id: 'i2', title: 'برگر', amount: 100000, consumerMemberIds: ['m2'] },
          { id: 'i3', title: 'سالاد سزار', amount: 100000, consumerMemberIds: ['m1', 'm2'] },
        ],
        adjustmentType: 'tax',
        adjustmentMode: 'percent',
        adjustmentValue: 10,
      },
      ['m1', 'm2', 'm3']
    );

    assert.equal(res.isValid, true);
    assert.equal(res.itemsSubtotal, 400000);
    assert.equal(res.adjustmentDelta, 40000);
    assert.equal(res.totalAmount, 440000);
    assert.equal(res.splits.find((s) => s.memberId === 'm1')?.amount, 275000);
    assert.equal(res.splits.find((s) => s.memberId === 'm2')?.amount, 165000);
    assert.equal(res.splits.reduce((s, x) => s + x.amount, 0), 440000);
  });

  it('applies proportional fixed discount and rejects invalid receipt edge cases', () => {
    const discountRes = computeItemizedReceiptSplits(
      {
        items: [
          { id: 'i1', title: 'کباب', amount: 300000, consumerMemberIds: ['m1'] },
          { id: 'i2', title: 'جوجه', amount: 100000, consumerMemberIds: ['m2'] },
        ],
        adjustmentType: 'discount',
        adjustmentMode: 'amount',
        adjustmentValue: 40000,
      },
      ['m1', 'm2']
    );
    assert.equal(discountRes.isValid, true);
    assert.equal(discountRes.totalAmount, 360000);
    assert.equal(discountRes.splits.find((s) => s.memberId === 'm1')?.amount, 270000);
    assert.equal(discountRes.splits.find((s) => s.memberId === 'm2')?.amount, 90000);

    // Item with amount but no consumer
    const noConsumer = computeItemizedReceiptSplits(
      {
        items: [{ id: 'i1', title: 'نوشیدنی', amount: 50000, consumerMemberIds: [] }],
        adjustmentType: 'none',
        adjustmentMode: 'percent',
        adjustmentValue: 0,
      },
      ['m1', 'm2']
    );
    assert.equal(noConsumer.isValid, false);

    // 100% discount
    const fullDiscount = computeItemizedReceiptSplits(
      {
        items: [{ id: 'i1', title: 'غذا', amount: 100000, consumerMemberIds: ['m1'] }],
        adjustmentType: 'discount',
        adjustmentMode: 'percent',
        adjustmentValue: 100,
      },
      ['m1']
    );
    assert.equal(fullDiscount.isValid, false);
  });
});

describe('Finance Engine — Dynamic Member Percentage Rebalancing', () => {
  it('rebalances percentages proportionally when adding a new member and preserves 100% sum', () => {
    const initial = [
      { id: 'm1', defaultPercentage: 60 },
      { id: 'm2', defaultPercentage: 40 },
      { id: 'm3', defaultPercentage: 0 },
    ];
    const rebalanced = rebalanceMemberPercentages(initial, { newlyAddedIds: ['m3'] });
    const sum = Number(
      rebalanced.reduce((acc, m) => acc + (m.defaultPercentage || 0), 0).toFixed(6)
    );
    assert.equal(sum, 100);
    assert.ok(Math.abs((rebalanced[0].defaultPercentage || 0) - 40) < 0.001);
    assert.ok(Math.abs((rebalanced[1].defaultPercentage || 0) - 26.666667) < 0.001);
    assert.ok(Math.abs((rebalanced[2].defaultPercentage || 0) - 33.333333) < 0.001);
  });

  it('zeroes archived members and scales remaining active members back to 100%', () => {
    const members = [
      { id: 'm1', defaultPercentage: 50, isArchived: false },
      { id: 'm2', defaultPercentage: 25, isArchived: false },
      { id: 'm3', defaultPercentage: 25, isArchived: true },
    ];
    const rebalanced = rebalanceMemberPercentages(members);
    assert.equal(rebalanced.find((m) => m.id === 'm3')?.defaultPercentage, 0);
    const activeSum = Number(
      rebalanced
        .filter((m) => !m.isArchived)
        .reduce((s, m) => s + (m.defaultPercentage || 0), 0)
        .toFixed(6)
    );
    assert.equal(activeSum, 100);
    assert.ok(Math.abs((rebalanced[0].defaultPercentage || 0) - 66.666667) < 0.001);
    assert.ok(Math.abs((rebalanced[1].defaultPercentage || 0) - 33.333333) < 0.001);
  });
});

describe('Finance Engine — Analytics, Permissions, Category Guard & Formatters', () => {
  it('computes category breakdown, annual trend, and MoM comparison accurately', () => {
    const group = makeGroup();
    const txs = [
      makeTx({ id: 't1', category: 'food', baseAmount: 300000, persianMonthKey: '1405-01' }),
      makeTx({ id: 't2', category: 'transport', baseAmount: 100000, persianMonthKey: '1405-01' }),
      makeTx({ id: 't3', category: 'food', baseAmount: 450000, persianMonthKey: '1405-02' }),
      // Transfer should not be counted in expense breakdown
      makeTx({ id: 't4', type: 'transfer', category: 'other', baseAmount: 200000, persianMonthKey: '1405-02' }),
    ];

    const breakdown = calculateCategoryBreakdown(group, txs, '1405-01');
    assert.equal(breakdown.length, 2);
    assert.equal(breakdown[0].categoryId, 'food');
    assert.equal(breakdown[0].percentage, 75);

    const trend = calculateAnnualMonthlyTrend(group, txs, '1405');
    assert.equal(trend.length, 12);
    assert.equal(trend[0].totalAmountBase, 400000);
    assert.equal(trend[1].totalAmountBase, 450000);

    const mom = calculateMonthOverMonthComparison(group, txs, '1405-02', '1405-01');
    assert.equal(mom.monthATotal, 450000);
    assert.equal(mom.monthBTotal, 400000);
    assert.equal(mom.diffTotal, 50000);
  });

  it('enforces category usage guard (including soft-deleted & recurring) and permission rules', () => {
    const group = makeGroup({ permissionMode: 'restricted', activeMemberId: 'm2' });
    const txByM1 = makeTx({
      id: 't1',
      category: 'custom-coffee',
      createdByMemberId: 'm1',
      isDeleted: true,
    });
    const rec: RecurringExpenseTemplate = {
      id: 'rec-1',
      groupId: 'g1',
      title: 'اجاره',
      category: 'housing',
      amount: 10000000,
      currency: 'IRT',
      payerMemberId: 'm1',
      splitMethod: 'equal',
      dayOfMonth: 1,
    };

    assert.equal(isCategoryUsedInGroup('custom-coffee', group, [txByM1], [rec]).isUsed, true);
    assert.equal(isCategoryUsedInGroup('housing', group, [txByM1], [rec]).isUsed, true);
    assert.equal(isCategoryUsedInGroup('entertainment', group, [txByM1], [rec]).isUsed, false);

    // Non-admin m2 cannot modify m1's tx in restricted mode
    assert.equal(canMemberModifyTransaction(group, txByM1), false);
    // Admin m1 CAN modify in restricted mode
    assert.equal(canMemberModifyTransaction({ ...group, activeMemberId: 'm1' }, txByM1), true);
    // Nobody can modify when group is archived
    assert.equal(
      canMemberModifyTransaction({ ...group, activeMemberId: 'm1', isArchived: true }, txByM1),
      false
    );

    assert.equal(doesMemberHaveTransactions('m1', 'g1', [txByM1]), true);
    assert.equal(doesMemberHaveTransactions('m999', 'g1', [txByM1]), false);

    const { balances, totalGroupExpenseBase } = calculateGroupBalances(group, [makeTx({})]);
    const summaryText = buildPersianShareSummaryText(
      group,
      balances,
      simplifyGroupDebts(balances),
      totalGroupExpenseBase
    );
    assert.ok(summaryText.includes('سفر شمال'));
    assert.ok(summaryText.includes('واریزی‌های تسویه'));
  });

  it('handles Jalali calendar round-trip, Persian digits, invite codes, tokens & duplicate member names', () => {
    const j = gregorianToJalali(2026, 3, 21); // 1405-01-01 Nowruz
    assert.deepEqual(j, { jy: 1405, jm: 1, jd: 1 });
    const g = jalaliToGregorian(1405, 1, 1);
    assert.deepEqual(g, { gy: 2026, gm: 3, gd: 21 });
    assert.equal(dateToPersianMonthKey('2026-03-21'), '1405-01');

    assert.equal(normalizeNumericInput('۱,۲۵۰,۰۰۰'), '1250000');
    assert.equal(parseFlexibleNumber('۴۵٫۵'), 45.5);
    assert.equal(formatCurrency(250000, 'IRT'), '250,000 تومان');

    assert.equal(
      parseInviteInput('https://hamhesab.pages.dev/?invite=H050920-7K3&g=abc').inviteCode,
      'H050920-7K3'
    );
    assert.equal(parseInviteInput('ham-۲۵۲۵').inviteCode, 'HAM-2525');

    const grp = makeGroup();
    const token = encodeGroupInviteToken(grp);
    const decodedGrp = decodeGroupInviteToken(token);
    assert.equal(decodedGrp?.id, grp.id);
    assert.equal(decodedGrp?.name, grp.name);

    const profile: UserProfile = {
      userId: 'u-sync-1',
      displayName: 'ترگل مسعود',
      tag: '4821',
      avatarColor: '#0d9488',
      mutedGroupIds: [],
      browserNotificationsEnabled: false,
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    const syncKey = encodeProfileSyncKey(profile);
    const decodedProfile = decodeProfileSyncKey(syncKey);
    assert.equal(decodedProfile?.userId, profile.userId);
    assert.equal(decodedProfile?.displayName, profile.displayName);

    // Duplicate-name disambiguation
    const dupMembers: Member[] = [
      { id: 'a', name: 'علی', linkedUserTag: '1111' },
      { id: 'b', name: 'علی', linkedUserTag: '2222' },
      { id: 'c', name: 'سارا', linkedUserTag: '3333' },
    ];
    assert.equal(formatMemberDisplayName(dupMembers[0], dupMembers), 'علی #1111');
    assert.equal(formatMemberDisplayName(dupMembers[2], dupMembers), 'سارا');
  });
});
