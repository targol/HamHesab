import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  Calculator,
  Check,
  Coins,
  Plus,
  Receipt,
  TrendingUp,
  UserCheck,
  X,
} from 'lucide-react';
import {
  CategoryId,
  CurrencyCode,
  CustomCategory,
  Group,
  PayerEntry,
  SplitMethod,
  Transaction,
  TransactionType,
} from '../types';
import {
  CATEGORY_COLOR_OPTIONS,
  CATEGORY_ICON_OPTIONS,
  dateToPersianMonthKey,
  formatCurrency,
  formatMemberDisplayName,
  formatNumber,
  getCurrencyMeta,
  getDefaultExchangeRate,
  getGroupCategories,
  normalizeNumericInput,
  parseFlexibleNumber,
} from '../utils/formatters';
import { computeSplitsForAmount } from '../utils/financeEngine';
import { CurrencySelect } from './CurrencySelect';
import { PersianDatePicker } from './PersianDatePicker';

interface TransactionModalProps {
  isOpen: boolean;
  onClose: () => void;
  group: Group;
  editingTransaction?: Transaction | null;
  prefillTransfer?: {
    fromMemberId: string;
    toMemberId: string;
    amountBase: number;
  } | null;
  onQuickAddCategory?: (newCat: CustomCategory) => Promise<void> | void;
  onSave: (
    txData: Omit<Transaction, 'id' | 'createdAt' | 'createdByMemberId'>,
    existingId?: string
  ) => void;
}

function getLocalTodayIso(): string {
  const dt = new Date();
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const TransactionModal: React.FC<TransactionModalProps> = ({
  isOpen,
  onClose,
  group,
  editingTransaction,
  prefillTransfer,
  onQuickAddCategory,
  onSave,
}) => {
  const activeMembers = useMemo(
    () => group.members.filter((m) => !m.isArchived),
    [group.members]
  );
  const isSingleMemberGroup = activeMembers.length <= 1;
  const singleMember = activeMembers[0] || group.members[0];
  const groupCategories = useMemo(() => getGroupCategories(group), [group]);

  const [txType, setTxType] = useState<TransactionType>('expense');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<CategoryId>('food');
  const [amountStr, setAmountStr] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>(group.baseCurrency);
  const [exchangeRateStr, setExchangeRateStr] = useState('1');
  const [date, setDate] = useState(() => getLocalTodayIso());
  const [persianMonthKey, setPersianMonthKey] = useState(() =>
    dateToPersianMonthKey(getLocalTodayIso())
  );
  const [note, setNote] = useState('');
  const [submitAttemptError, setSubmitAttemptError] = useState<string | null>(
    null
  );

  // Quick Add Category Inline state
  const [showQuickAddCat, setShowQuickAddCat] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatIcon, setNewCatIcon] = useState(CATEGORY_ICON_OPTIONS[0].icon);
  const [newCatColor, setNewCatColor] = useState(CATEGORY_COLOR_OPTIONS[0].hex);

  // Payers state
  const [isMultiPayer, setIsMultiPayer] = useState(false);
  const [singlePayerId, setSinglePayerId] = useState(group.activeMemberId);
  const [multiPayerAmounts, setMultiPayerAmounts] = useState<
    Record<string, string>
  >({});

  // Transfer receiver state
  const [transferToMemberId, setTransferToMemberId] = useState('');

  // Split state — defaults to 'shares' pre-filled with each member's defaultShares
  const [splitMethod, setSplitMethod] = useState<SplitMethod>('shares');
  const [selectedSplitMemberIds, setSelectedSplitMemberIds] = useState<
    string[]
  >([]);
  const [customSplitValues, setCustomSplitValues] = useState<
    Record<string, string>
  >({});

  // Track initialization so background 20s cloud polling NEVER wipes out an open form
  const initializedKeyRef = useRef<string | null>(null);
  const activeMemberIdsKey = activeMembers.map((m) => m.id).join(',');

  useEffect(() => {
    if (!isOpen) {
      initializedKeyRef.current = null;
      return;
    }

    const sessionKey = `${group.id}|${editingTransaction?.id || 'new'}|${
      prefillTransfer
        ? `${prefillTransfer.fromMemberId}-${prefillTransfer.toMemberId}-${prefillTransfer.amountBase}`
        : 'none'
    }`;

    if (initializedKeyRef.current === sessionKey) {
      return;
    }
    initializedKeyRef.current = sessionKey;

    setShowQuickAddCat(false);
    setNewCatName('');
    setSubmitAttemptError(null);

    const todayIso = getLocalTodayIso();
    const todayMonthKey = dateToPersianMonthKey(todayIso);

    const validDefaultPayerId =
      activeMembers.find((m) => m.id === group.activeMemberId)?.id ||
      activeMembers[0]?.id ||
      singleMember?.id ||
      '';

    if (editingTransaction) {
      setTxType(editingTransaction.type);
      setTitle(editingTransaction.title);
      setCategory(editingTransaction.category);
      setAmountStr(String(editingTransaction.amount));
      setCurrency(editingTransaction.currency);
      setExchangeRateStr(String(editingTransaction.exchangeRate || 1));
      const txDate =
        editingTransaction.date ||
        (editingTransaction.createdAt
          ? editingTransaction.createdAt.slice(0, 10)
          : todayIso);
      setDate(txDate);
      setPersianMonthKey(dateToPersianMonthKey(txDate));
      setNote(editingTransaction.note || '');

      if (editingTransaction.payers.length > 1) {
        setIsMultiPayer(true);
        const map: Record<string, string> = {};
        editingTransaction.payers.forEach((p) => {
          map[p.memberId] = String(p.amount);
        });
        setMultiPayerAmounts(map);
        setSinglePayerId(editingTransaction.payers[0].memberId);
      } else {
        setIsMultiPayer(false);
        setSinglePayerId(
          editingTransaction.payers[0]?.memberId || validDefaultPayerId
        );
        setMultiPayerAmounts({});
      }

      if (editingTransaction.type === 'transfer') {
        setTransferToMemberId(
          editingTransaction.splits[0]?.memberId ||
            activeMembers.find(
              (m) => m.id !== editingTransaction.payers[0]?.memberId
            )?.id ||
            ''
        );
      } else {
        setSplitMethod(editingTransaction.splitMethod);
        setSelectedSplitMemberIds(
          editingTransaction.splits.map((s) => s.memberId)
        );
        const valMap: Record<string, string> = {};
        editingTransaction.splits.forEach((s) => {
          if (editingTransaction.splitMethod === 'percentage') {
            valMap[s.memberId] = String(s.percentage ?? 0);
          } else if (editingTransaction.splitMethod === 'shares') {
            valMap[s.memberId] = String(s.shares ?? 1);
          } else {
            valMap[s.memberId] = String(s.amount ?? 0);
          }
        });
        setCustomSplitValues(valMap);
      }
    } else if (prefillTransfer) {
      setTxType('transfer');
      const fromName =
        group.members.find((m) => m.id === prefillTransfer.fromMemberId)
          ?.name || '';
      const toName =
        group.members.find((m) => m.id === prefillTransfer.toMemberId)?.name ||
        '';
      setTitle(`تسویه حساب ${fromName} با ${toName}`);
      setCategory('other');
      setAmountStr(String(prefillTransfer.amountBase));
      setCurrency(group.baseCurrency);
      setExchangeRateStr('1');
      setDate(todayIso);
      setPersianMonthKey(todayMonthKey);
      setNote('ثبت از بخش پیشنهاد هوشمند تسویه');
      setIsMultiPayer(false);
      setSinglePayerId(prefillTransfer.fromMemberId);
      setTransferToMemberId(prefillTransfer.toMemberId);
    } else {
      setTxType('expense');
      setTitle('');
      setCategory('food');
      setAmountStr('');
      setCurrency(group.baseCurrency);
      setExchangeRateStr('1');
      setDate(todayIso);
      setPersianMonthKey(todayMonthKey);
      setNote('');
      setIsMultiPayer(false);
      setSinglePayerId(validDefaultPayerId);

      const otherMember =
        activeMembers.find((m) => m.id !== validDefaultPayerId) ||
        activeMembers[0];
      setTransferToMemberId(otherMember?.id || '');

      setSplitMethod('shares');
      setSelectedSplitMemberIds(activeMembers.map((m) => m.id));

      const initialCustom: Record<string, string> = {};
      activeMembers.forEach((m) => {
        const defaultShareVal =
          m.defaultShares !== undefined && m.defaultShares > 0
            ? m.defaultShares
            : 1;
        initialCustom[m.id] = String(defaultShareVal);
      });
      setCustomSplitValues(initialCustom);
    }
  }, [
    isOpen,
    group.id,
    group.activeMemberId,
    group.baseCurrency,
    editingTransaction,
    prefillTransfer,
    activeMemberIdsKey,
  ]);

  // Keep payer and split member lists valid if members were added/changed
  useEffect(() => {
    if (!isOpen || activeMembers.length === 0) return;

    const activeIdSet = new Set(activeMembers.map((m) => m.id));
    if (!singlePayerId || !activeIdSet.has(singlePayerId)) {
      const fallback =
        activeMembers.find((m) => m.id === group.activeMemberId)?.id ||
        activeMembers[0].id;
      setSinglePayerId(fallback);
    }

    if (
      activeMembers.length >= 2 &&
      (!transferToMemberId ||
        !activeIdSet.has(transferToMemberId) ||
        transferToMemberId === singlePayerId)
    ) {
      const other = activeMembers.find((m) => m.id !== singlePayerId);
      if (other) setTransferToMemberId(other.id);
    }
  }, [
    isOpen,
    activeMemberIdsKey,
    activeMembers,
    group.activeMemberId,
    singlePayerId,
    transferToMemberId,
  ]);

  const handleDateChange = (nextDate: string) => {
    setDate(nextDate);
    if (nextDate) {
      setPersianMonthKey(dateToPersianMonthKey(nextDate));
    }
  };

  const handleQuickAddCategorySubmit = async () => {
    const trimmed = newCatName.trim();
    if (!trimmed) return;
    const newCat: CustomCategory = {
      id: `cat-${Date.now()}`,
      groupId: group.id,
      nameFa: trimmed,
      colorHex: newCatColor,
      iconName: newCatIcon,
      isDefault: false,
      createdAt: new Date().toISOString(),
    };
    if (onQuickAddCategory) {
      await onQuickAddCategory(newCat);
    }
    setCategory(newCat.id);
    setNewCatName('');
    setShowQuickAddCat(false);
  };

  const handleCurrencyChange = (newCurr: CurrencyCode) => {
    setCurrency(newCurr);
    const defaultRate = getDefaultExchangeRate(newCurr, group.baseCurrency);
    setExchangeRateStr(String(defaultRate));
  };

  const numericAmount = parseFlexibleNumber(amountStr);
  const numericRate =
    currency === group.baseCurrency
      ? 1
      : Math.max(0.0001, parseFlexibleNumber(exchangeRateStr) || 1);
  const baseAmount = Math.round(numericAmount * numericRate);

  const distributeExactEvenly = (
    total: number,
    memberIds: string[]
  ): Record<string, string> => {
    const out: Record<string, string> = {};
    const count = memberIds.length;
    if (count === 0) return out;
    const isInteger = total >= 1000;
    const roundFn = (v: number) =>
      isInteger ? Math.round(v) : Number(v.toFixed(2));
    const each = roundFn(total / count);
    let running = 0;
    memberIds.forEach((id, idx) => {
      if (idx === count - 1) {
        out[id] = String(Math.max(0, roundFn(total - running)));
      } else {
        out[id] = String(each);
        running += each;
      }
    });
    return out;
  };

  const distributePercentagesEvenly = (
    memberIds: string[]
  ): Record<string, string> => {
    const out: Record<string, string> = {};
    const count = memberIds.length;
    if (count === 0) return out;

    // Only use saved defaultPercentage values if they belong to all selected members AND sum cleanly to 100%
    if (memberIds.length === activeMembers.length) {
      const savedPcts = memberIds.map((id) => {
        const m = group.members.find((item) => item.id === id);
        return m?.defaultPercentage ?? 0;
      });
      const savedSum = savedPcts.reduce((acc, v) => acc + v, 0);
      const allPositive = savedPcts.every((v) => v > 0);
      if (allPositive && Math.abs(savedSum - 100) <= 0.1) {
        memberIds.forEach((id, idx) => {
          out[id] = String(savedPcts[idx]);
        });
        return out;
      }
    }

    const basePct = Number((100 / count).toFixed(2));
    let running = 0;
    memberIds.forEach((id, idx) => {
      if (idx === count - 1) {
        out[id] = String(Number((100 - running).toFixed(2)));
      } else {
        out[id] = String(basePct);
        running += basePct;
      }
    });
    return out;
  };

  const handleSplitMethodChange = (newMethod: SplitMethod) => {
    setSplitMethod(newMethod);
    setSubmitAttemptError(null);

    const effectiveIds =
      selectedSplitMemberIds.length > 0
        ? selectedSplitMemberIds
        : activeMembers.map((m) => m.id);
    if (selectedSplitMemberIds.length === 0 && effectiveIds.length > 0) {
      setSelectedSplitMemberIds(effectiveIds);
    }

    if (newMethod === 'percentage') {
      setCustomSplitValues(distributePercentagesEvenly(effectiveIds));
      return;
    }

    if (newMethod === 'exact') {
      setCustomSplitValues(distributeExactEvenly(numericAmount, effectiveIds));
      return;
    }

    if (newMethod === 'shares') {
      const updated: Record<string, string> = {};
      effectiveIds.forEach((id) => {
        const member = group.members.find((m) => m.id === id);
        const shareVal =
          member?.defaultShares !== undefined && member.defaultShares > 0
            ? member.defaultShares
            : 1;
        updated[id] = String(shareVal);
      });
      setCustomSplitValues(updated);
    }
  };

  const applyDefaultMemberShares = () => {
    setSplitMethod('shares');
    setSubmitAttemptError(null);
    setSelectedSplitMemberIds(activeMembers.map((m) => m.id));
    const updated: Record<string, string> = {};
    activeMembers.forEach((m) => {
      const shareVal =
        m.defaultShares !== undefined && m.defaultShares > 0
          ? m.defaultShares
          : 1;
      updated[m.id] = String(shareVal);
    });
    setCustomSplitValues(updated);
  };

  const toggleSplitMember = (memberId: string) => {
    setSubmitAttemptError(null);
    setSelectedSplitMemberIds((prev) => {
      const next = prev.includes(memberId)
        ? prev.filter((id) => id !== memberId)
        : [...prev, memberId];

      setCustomSplitValues((cv) => {
        const updated = { ...cv };
        if (!prev.includes(memberId) && updated[memberId] === undefined) {
          const m = group.members.find((item) => item.id === memberId);
          updated[memberId] = String(
            m?.defaultShares !== undefined && m.defaultShares > 0
              ? m.defaultShares
              : 1
          );
        }
        if (next.length === 2) {
          const [firstId, secondId] = next;
          const firstVal = parseFlexibleNumber(updated[firstId] ?? '0');
          if (splitMethod === 'percentage') {
            const clampedFirst = Math.max(
              0,
              Math.min(100, Number(firstVal.toFixed(2)))
            );
            updated[firstId] = String(clampedFirst);
            updated[secondId] = String(
              Math.max(0, Math.min(100, Number((100 - clampedFirst).toFixed(2))))
            );
          } else if (splitMethod === 'exact') {
            const totalAmt = parseFlexibleNumber(amountStr);
            updated[secondId] = String(
              Math.max(0, Number((totalAmt - firstVal).toFixed(2)))
            );
          }
        }
        return updated;
      });
      return next;
    });
  };

  const handleAmountChange = (rawAmountStr: string) => {
    const cleaned = normalizeNumericInput(rawAmountStr);
    setAmountStr(cleaned);
    setSubmitAttemptError(null);
    const nextTotal = parseFlexibleNumber(cleaned);

    if (splitMethod === 'exact' && selectedSplitMemberIds.length > 0) {
      setCustomSplitValues((prev) => {
        const currentSum = selectedSplitMemberIds.reduce(
          (acc, id) => acc + parseFlexibleNumber(prev[id] ?? '0'),
          0
        );
        // If user chose Exact before typing an amount (all zeros), auto-distribute cleanly
        if (currentSum <= 0 && nextTotal > 0) {
          return distributeExactEvenly(nextTotal, selectedSplitMemberIds);
        }
        if (selectedSplitMemberIds.length === 2) {
          const [firstId, secondId] = selectedSplitMemberIds;
          const firstVal = parseFlexibleNumber(prev[firstId] ?? '0');
          const secondVal = Math.max(
            0,
            Number((nextTotal - firstVal).toFixed(2))
          );
          return {
            ...prev,
            [secondId]: String(secondVal),
          };
        }
        return prev;
      });
    }
  };

  const handleSplitValueChange = (memberId: string, rawVal: string) => {
    const cleaned = normalizeNumericInput(rawVal);
    setSubmitAttemptError(null);
    setCustomSplitValues((prev) => {
      const next: Record<string, string> = {
        ...prev,
        [memberId]: cleaned,
      };

      // Real-time auto-calculation when splitting between exactly 2 active participants
      if (
        selectedSplitMemberIds.length === 2 &&
        selectedSplitMemberIds.includes(memberId)
      ) {
        const otherMemberId = selectedSplitMemberIds.find(
          (id) => id !== memberId
        );
        if (otherMemberId) {
          const parsed = Number(cleaned);
          if (splitMethod === 'percentage') {
            if (cleaned.trim() === '') {
              next[otherMemberId] = '100';
            } else if (!Number.isNaN(parsed)) {
              const otherPct = Math.max(
                0,
                Math.min(100, Number((100 - parsed).toFixed(2)))
              );
              next[otherMemberId] = String(otherPct);
            }
          } else if (splitMethod === 'exact') {
            if (cleaned.trim() === '') {
              next[otherMemberId] = String(numericAmount);
            } else if (!Number.isNaN(parsed)) {
              const otherAmt = Math.max(
                0,
                Number((numericAmount - parsed).toFixed(2))
              );
              next[otherMemberId] = String(otherAmt);
            }
          }
        }
      }

      return next;
    });
  };

  const numericCustomValues = useMemo(() => {
    const out: Record<string, number> = {};
    selectedSplitMemberIds.forEach((id) => {
      const raw = customSplitValues[id];
      if (raw !== undefined && raw !== '') {
        out[id] = parseFlexibleNumber(raw);
      } else if (splitMethod === 'shares') {
        const m = group.members.find((item) => item.id === id);
        out[id] =
          m?.defaultShares !== undefined && m.defaultShares > 0
            ? m.defaultShares
            : 1;
      } else {
        out[id] = 0;
      }
    });
    return out;
  }, [customSplitValues, selectedSplitMemberIds, splitMethod, group.members]);

  const splitCalculation = useMemo(() => {
    if (txType === 'transfer') {
      if (isSingleMemberGroup) {
        return {
          splits: [],
          isValid: false,
          errorMessage:
            'برای ثبت تسویه حساب، گروه باید حداقل ۲ عضو فعال داشته باشد.',
        };
      }
      return {
        splits: transferToMemberId
          ? [{ memberId: transferToMemberId, amount: numericAmount }]
          : [],
        isValid: Boolean(
          transferToMemberId && transferToMemberId !== singlePayerId
        ),
        errorMessage:
          transferToMemberId === singlePayerId
            ? 'پرداخت‌کننده و دریافت‌کننده نمی‌توانند یک نفر باشند.'
            : undefined,
      };
    }

    // Single-member group: 100% of expense/income automatically belongs to the 1 member
    if (isSingleMemberGroup && singleMember) {
      return {
        splits: [
          {
            memberId: singleMember.id,
            amount: numericAmount,
            shares: 1,
            percentage: 100,
          },
        ],
        isValid: numericAmount > 0,
        errorMessage: undefined,
      };
    }

    return computeSplitsForAmount(
      numericAmount,
      splitMethod,
      selectedSplitMemberIds,
      numericCustomValues
    );
  }, [
    txType,
    isSingleMemberGroup,
    singleMember,
    transferToMemberId,
    singlePayerId,
    numericAmount,
    splitMethod,
    selectedSplitMemberIds,
    numericCustomValues,
  ]);

  // Multi-payer validation
  const payerValidation = useMemo(() => {
    if (isSingleMemberGroup && singleMember && txType !== 'transfer') {
      return {
        payers: [{ memberId: singleMember.id, amount: numericAmount }],
        isValid: true,
        errorMessage: undefined,
      };
    }
    if (!isMultiPayer || txType === 'transfer') {
      const effectivePayerId =
        singlePayerId || group.activeMemberId || singleMember?.id || '';
      return {
        payers: effectivePayerId
          ? [{ memberId: effectivePayerId, amount: numericAmount }]
          : [],
        isValid: Boolean(effectivePayerId),
        errorMessage: !effectivePayerId
          ? 'لطفاً پرداخت‌کننده را انتخاب کنید.'
          : undefined,
      };
    }
    const entries: PayerEntry[] = [];
    let sum = 0;
    Object.entries(multiPayerAmounts).forEach(([memberId, valStr]) => {
      const val = parseFlexibleNumber(valStr);
      if (val > 0) {
        entries.push({ memberId, amount: val });
        sum += val;
      }
    });
    const diff = Math.abs(sum - numericAmount);
    const isValid =
      entries.length > 0 && diff <= (numericAmount >= 1000 ? 1 : 0.02);
    return {
      payers: entries,
      isValid,
      errorMessage:
        !isValid && numericAmount > 0
          ? `مجموع پرداختی افراد (${formatNumber(
              sum
            )}) باید برابر با مبلغ کل (${formatNumber(numericAmount)}) باشد.`
          : undefined,
    };
  }, [
    isSingleMemberGroup,
    singleMember,
    isMultiPayer,
    txType,
    singlePayerId,
    group.activeMemberId,
    numericAmount,
    multiPayerAmounts,
  ]);

  if (!isOpen) return null;

  const canSubmit =
    title.trim().length > 0 &&
    numericAmount > 0 &&
    splitCalculation.isValid &&
    payerValidation.isValid;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!title.trim()) {
      setSubmitAttemptError('لطفاً عنوان تراکنش را وارد کنید.');
      return;
    }
    if (numericAmount <= 0) {
      setSubmitAttemptError('لطفاً مبلغ کل را وارد کنید.');
      return;
    }
    if (!payerValidation.isValid) {
      setSubmitAttemptError(
        payerValidation.errorMessage || 'لطفاً پرداخت‌کننده را مشخص کنید.'
      );
      return;
    }
    if (!splitCalculation.isValid) {
      setSubmitAttemptError(
        splitCalculation.errorMessage || 'مقادیر تقسیم بین اعضا معتبر نیست.'
      );
      return;
    }

    setSubmitAttemptError(null);
    const finalDate = date || getLocalTodayIso();
    onSave(
      {
        groupId: group.id,
        type: txType,
        title: title.trim(),
        category: txType === 'transfer' ? 'other' : category,
        amount: numericAmount,
        currency,
        exchangeRate: numericRate,
        baseAmount,
        date: finalDate,
        persianMonthKey: dateToPersianMonthKey(finalDate) || persianMonthKey,
        payers: payerValidation.payers,
        splitMethod:
          txType === 'transfer'
            ? 'exact'
            : isSingleMemberGroup
            ? 'equal'
            : splitMethod,
        splits: splitCalculation.splits,
        note: note.trim() || undefined,
      },
      editingTransaction?.id
    );
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-0 sm:p-4">
      <div
        className="w-full max-w-2xl max-h-[92vh] overflow-y-auto overflow-x-hidden rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile grab handle */}
        <div className="w-10 h-1.5 bg-stone-300 dark:bg-slate-700 rounded-full mx-auto mt-3 sm:hidden" />

        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200 dark:border-slate-800">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
            {editingTransaction ? 'ویرایش تراکنش' : 'تراکنش جدید'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-stone-100 dark:hover:bg-slate-800 transition-colors"
            aria-label="بستن"
            title="بستن"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          noValidate
          className="p-4 sm:p-5 space-y-5 overflow-y-auto overflow-x-hidden"
        >
          {/* 1. Transaction Type Segmented Control */}
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
              نوع تراکنش
            </label>
            <div className="grid grid-cols-3 gap-1.5 p-1 bg-stone-100 dark:bg-slate-800/90 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setTxType('expense');
                  setSubmitAttemptError(null);
                }}
                className={`min-h-[42px] flex items-center justify-center gap-1.5 px-2 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  txType === 'expense'
                    ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                }`}
              >
                <Receipt className="w-4 h-4 shrink-0" />
                <span>هزینه</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setTxType('transfer');
                  setSubmitAttemptError(null);
                }}
                className={`min-h-[42px] flex items-center justify-center gap-1.5 px-2 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  txType === 'transfer'
                    ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                }`}
              >
                <ArrowLeftRight className="w-4 h-4 shrink-0" />
                <span>تسویه</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setTxType('income');
                  setSubmitAttemptError(null);
                }}
                className={`min-h-[42px] flex items-center justify-center gap-1.5 px-2 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  txType === 'income'
                    ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                }`}
              >
                <TrendingUp className="w-4 h-4 shrink-0" />
                <span>درآمد</span>
              </button>
            </div>
          </div>

          {/* 2. Title & Category */}
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div
                className={
                  txType === 'transfer' ? 'sm:col-span-3' : 'sm:col-span-2'
                }
              >
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  عنوان
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    setSubmitAttemptError(null);
                  }}
                  placeholder={
                    txType === 'expense'
                      ? 'مثلاً: شام رستوران، خرید سوپرمارکت...'
                      : txType === 'transfer'
                      ? 'مثلاً: کارت‌به‌کارت تسویه'
                      : 'مثلاً: برگشت ودیعه'
                  }
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-stone-50 dark:bg-slate-800/70 border border-stone-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              {txType !== 'transfer' && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                      دسته‌بندی
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowQuickAddCat((prev) => !prev)}
                      className="text-[11px] font-semibold text-teal-600 dark:text-teal-400 hover:underline flex items-center gap-0.5"
                    >
                      <Plus className="w-3 h-3" />
                      <span>دسته جدید</span>
                    </button>
                  </div>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as CategoryId)}
                    className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-stone-50 dark:bg-slate-800/70 border border-stone-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                  >
                    {groupCategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.iconName} {cat.nameFa}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {showQuickAddCat && txType !== 'transfer' && (
              <div className="p-3 rounded-xl bg-teal-50/50 dark:bg-slate-800/80 border border-teal-200 dark:border-slate-700 flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  placeholder="نام دسته جدید..."
                  className="flex-1 min-w-[130px] min-h-[36px] px-3 py-1 rounded-lg bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-xs"
                />
                <select
                  value={newCatIcon}
                  onChange={(e) => setNewCatIcon(e.target.value)}
                  className="min-h-[36px] px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-xs"
                >
                  {CATEGORY_ICON_OPTIONS.map((i) => (
                    <option key={i.icon} value={i.icon}>
                      {i.icon} {i.label}
                    </option>
                  ))}
                </select>
                <select
                  value={newCatColor}
                  onChange={(e) => setNewCatColor(e.target.value)}
                  className="min-h-[36px] px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-xs"
                >
                  {CATEGORY_COLOR_OPTIONS.map((c) => (
                    <option key={c.hex} value={c.hex}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleQuickAddCategorySubmit}
                  className="min-h-[36px] px-3 py-1 rounded-lg bg-teal-600 text-white text-xs font-semibold"
                >
                  افزودن
                </button>
              </div>
            )}
          </div>

          {/* 3. Amount, Currency & Multi-Currency Exchange Rate */}
          <div className="p-4 rounded-2xl bg-stone-50 dark:bg-slate-800/50 border border-stone-200/80 dark:border-slate-800 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  مبلغ کل ({getCurrencyMeta(currency).symbol})
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  dir="ltr"
                  required
                  value={amountStr}
                  onChange={(e) => handleAmountChange(e.target.value)}
                  placeholder="مثلاً ۱۲۵۰۰۰۰"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-base font-bold tabular-nums text-right text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
                {numericAmount > 0 && (
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {formatCurrency(numericAmount, currency)}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  ارز
                </label>
                <CurrencySelect
                  value={currency}
                  onChange={handleCurrencyChange}
                  ariaLabel="ارز تراکنش"
                />
              </div>
            </div>

            {currency !== group.baseCurrency && (
              <div className="pt-3 border-t border-stone-200 dark:border-slate-700/80 grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                <div>
                  <label className="flex items-center gap-1.5 text-xs font-medium text-amber-800 dark:text-amber-300 mb-1">
                    <Coins className="w-3.5 h-3.5" />
                    <span>
                      نرخ تبدیل هر ۱ {getCurrencyMeta(currency).symbol} به{' '}
                      {getCurrencyMeta(group.baseCurrency).symbol}
                    </span>
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    dir="ltr"
                    value={exchangeRateStr}
                    onChange={(e) =>
                      setExchangeRateStr(normalizeNumericInput(e.target.value))
                    }
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-sm font-bold tabular-nums text-right text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
                  <div>معادل ارز پایه:</div>
                  <div className="text-base font-bold text-teal-700 dark:text-teal-400 tabular-nums">
                    {formatCurrency(baseAmount, group.baseCurrency)}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 4. Compact Persian (Solar Hijri / Jalali) Calendar Picker */}
          <PersianDatePicker value={date} onChange={handleDateChange} />

          {/* 5. Payer(s), Transfer Parties, or Single-Member Group Notice */}
          {txType === 'transfer' ? (
            isSingleMemberGroup ? (
              <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>
                  در حال حاضر فقط یک نفر در گروه عضو است. پس از پیوستن اعضای دیگر با کد دعوت، امکان ثبت تسویه حساب فعال می‌شود.
                </span>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-2xl bg-blue-50/50 dark:bg-slate-800/50 border border-blue-200/60 dark:border-slate-700">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    پرداخت‌کننده
                  </label>
                  <select
                    value={singlePayerId}
                    onChange={(e) => {
                      const nextPayer = e.target.value;
                      setSinglePayerId(nextPayer);
                      if (nextPayer === transferToMemberId) {
                        const alt = activeMembers.find(
                          (m) => m.id !== nextPayer
                        );
                        if (alt) setTransferToMemberId(alt.id);
                      }
                    }}
                    className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-sm font-medium"
                  >
                    {activeMembers.map((m) => (
                      <option key={m.id} value={m.id}>
                        {formatMemberDisplayName(m, group.members)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    دریافت‌کننده
                  </label>
                  <select
                    value={transferToMemberId}
                    onChange={(e) => {
                      const nextReceiver = e.target.value;
                      setTransferToMemberId(nextReceiver);
                      if (nextReceiver === singlePayerId) {
                        const alt = activeMembers.find(
                          (m) => m.id !== nextReceiver
                        );
                        if (alt) setSinglePayerId(alt.id);
                      }
                    }}
                    className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-sm font-medium"
                  >
                    {activeMembers.map((m) => (
                      <option key={m.id} value={m.id}>
                        {formatMemberDisplayName(m, group.members)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )
          ) : isSingleMemberGroup ? (
            <div className="p-3.5 rounded-xl bg-teal-50/60 dark:bg-teal-950/30 border border-teal-200/70 dark:border-teal-900/60 text-xs text-teal-800 dark:text-teal-300 flex items-center gap-2">
              <UserCheck className="w-4 h-4 shrink-0 text-teal-600 dark:text-teal-400" />
              <span>
                این گروه فعلاً تک‌نفره است؛ تمام مبلغ برای «
                {formatMemberDisplayName(singleMember, group.members)}» ثبت می‌شود.
              </span>
            </div>
          ) : (
            <>
              {/* Payer Selector (Only when group has 2+ members) */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    {txType === 'income'
                      ? 'دریافت‌کننده مبلغ'
                      : 'چه کسی پرداخت کرد؟'}
                  </label>
                  {txType === 'expense' && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsMultiPayer((prev) => !prev);
                        setSubmitAttemptError(null);
                      }}
                      className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline"
                    >
                      {isMultiPayer ? 'پرداخت تکی' : 'چند پرداخت‌کننده'}
                    </button>
                  )}
                </div>

                {!isMultiPayer ? (
                  <select
                    value={singlePayerId}
                    onChange={(e) => setSinglePayerId(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-stone-50 dark:bg-slate-800/70 border border-stone-200 dark:border-slate-700 text-sm font-medium"
                  >
                    {activeMembers.map((m) => (
                      <option key={m.id} value={m.id}>
                        {formatMemberDisplayName(m, group.members)}{' '}
                        {m.id === group.activeMemberId ? '(من)' : ''}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-slate-800/60 border border-stone-200 dark:border-slate-700 space-y-2.5">
                    {activeMembers.map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between gap-3"
                      >
                        <span className="text-sm font-medium text-slate-700 dark:text-slate-200 truncate">
                          {formatMemberDisplayName(m, group.members)}
                        </span>
                        <input
                          type="text"
                          inputMode="decimal"
                          dir="ltr"
                          placeholder="0"
                          value={multiPayerAmounts[m.id] || ''}
                          onChange={(e) => {
                            setSubmitAttemptError(null);
                            setMultiPayerAmounts((prev) => ({
                              ...prev,
                              [m.id]: normalizeNumericInput(e.target.value),
                            }));
                          }}
                          className="w-36 min-h-[38px] px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-sm tabular-nums text-left"
                        />
                      </div>
                    ))}
                    {payerValidation.errorMessage && (
                      <p className="text-xs text-rose-600 dark:text-rose-400 flex items-center gap-1.5 pt-1">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{payerValidation.errorMessage}</span>
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* 6. Split Method & Participant Shares (Only when group has 2+ members) */}
              <div className="space-y-3 pt-2 border-t border-stone-200 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                    <Calculator className="w-3.5 h-3.5" />
                    <span>روش تقسیم بین اعضا</span>
                  </label>

                  <button
                    type="button"
                    onClick={applyDefaultMemberShares}
                    className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline"
                  >
                    بازنشانی به سهم پیش‌فرض اعضا
                  </button>
                </div>

                {/* Split Method Selector */}
                <div className="grid grid-cols-4 gap-1.5 p-1 bg-stone-100 dark:bg-slate-800 rounded-xl">
                  {(
                    [
                      { id: 'shares', label: 'سهمی (ضریب)' },
                      { id: 'equal', label: 'مساوی' },
                      { id: 'percentage', label: 'درصدی (٪)' },
                      { id: 'exact', label: 'مبلغ دقیق' },
                    ] as { id: SplitMethod; label: string }[]
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSplitMethodChange(item.id)}
                      className={`min-h-[38px] px-1.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                        splitMethod === item.id
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                {/* Members list for splitting */}
                <div className="divide-y divide-stone-200/70 dark:divide-slate-800 rounded-xl border border-stone-200 dark:border-slate-800 overflow-hidden">
                  {activeMembers.map((member) => {
                    const isChecked = selectedSplitMemberIds.includes(
                      member.id
                    );
                    const computedEntry = splitCalculation.splits.find(
                      (s) => s.memberId === member.id
                    );
                    const calculatedShare = computedEntry
                      ? computedEntry.amount
                      : 0;

                    return (
                      <div
                        key={member.id}
                        className={`flex items-center justify-between gap-2 px-3 py-2.5 transition-colors ${
                          isChecked
                            ? 'bg-white dark:bg-slate-900'
                            : 'bg-stone-50/70 dark:bg-slate-900/40 opacity-60'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => toggleSplitMember(member.id)}
                          className="min-h-[38px] min-w-0 flex items-center gap-2.5 text-right flex-1"
                        >
                          <div
                            className={`w-5 h-5 rounded-md flex items-center justify-center border shrink-0 transition-colors ${
                              isChecked
                                ? 'bg-teal-600 border-teal-600 text-white'
                                : 'border-stone-300 dark:border-slate-600'
                            }`}
                          >
                            {isChecked && <Check className="w-3.5 h-3.5" />}
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                              {formatMemberDisplayName(member, group.members)}
                            </div>
                            {isChecked && numericAmount > 0 && (
                              <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
                                سهم: {formatCurrency(calculatedShare, currency)}
                              </div>
                            )}
                          </div>
                        </button>

                        {/* Input for shares / percentage / exact */}
                        {isChecked && splitMethod !== 'equal' && (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <input
                              type="text"
                              inputMode="decimal"
                              dir="ltr"
                              value={customSplitValues[member.id] ?? ''}
                              onChange={(e) =>
                                handleSplitValueChange(
                                  member.id,
                                  e.target.value
                                )
                              }
                              className="w-20 sm:w-24 min-h-[36px] px-2.5 py-1 rounded-lg bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-sm font-semibold tabular-nums text-center"
                            />
                            <span className="text-xs text-slate-500 dark:text-slate-400 w-8">
                              {splitMethod === 'percentage'
                                ? '٪'
                                : splitMethod === 'shares'
                                ? 'سهم'
                                : getCurrencyMeta(currency).code}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {numericAmount > 0 &&
                  !splitCalculation.isValid &&
                  splitCalculation.errorMessage && (
                    <p className="text-xs text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{splitCalculation.errorMessage}</span>
                    </p>
                  )}
              </div>
            </>
          )}

          {/* 7. Optional Note */}
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              یادداشت (اختیاری)
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="توضیحات..."
              className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-stone-50 dark:bg-slate-800/70 border border-stone-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          {submitAttemptError && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{submitAttemptError}</span>
            </div>
          )}

          {/* Submit Footer — Concise single-word submit label ("ثبت" / "ذخیره") */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-stone-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-5 py-2.5 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800 transition-colors"
            >
              انصراف
            </button>
            <button
              type="submit"
              className={`min-h-[44px] px-7 py-2.5 rounded-xl text-sm font-bold text-white transition-colors shadow-xs cursor-pointer ${
                canSubmit
                  ? 'bg-teal-600 hover:bg-teal-700'
                  : 'bg-teal-600/70 hover:bg-teal-600'
              }`}
            >
              {editingTransaction ? 'ذخیره' : 'ثبت'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
