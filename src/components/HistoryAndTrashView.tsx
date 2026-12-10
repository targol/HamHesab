import React, { useState } from 'react';
import {
  ArrowLeft,
  History,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { ActivityLogItem, Group, Transaction } from '../types';
import {
  formatActorNameInGroup,
  formatCurrency,
  formatPersianDateTime,
  getCategoryMeta,
  stripDiscriminatorTag,
} from '../utils/formatters';
import { canMemberModifyTransaction } from '../utils/financeEngine';

interface HistoryAndTrashViewProps {
  group: Group;
  activityLogs: ActivityLogItem[];
  deletedTransactions: Transaction[];
  onRestoreTransaction: (txId: string) => void;
  onPermanentDeleteTransaction: (txId: string) => void;
}

export const HistoryAndTrashView: React.FC<HistoryAndTrashViewProps> = ({
  group,
  activityLogs,
  deletedTransactions,
  onRestoreTransaction,
  onPermanentDeleteTransaction,
}) => {
  const [subTab, setSubTab] = useState<'history' | 'trash'>('history');

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-stone-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
      {/* Header & Sub-tab switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 dark:border-slate-800 pb-4">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
            تاریخچه تغییرات و سطل زباله گروه
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            شفافیت کامل در ویرایش‌ها، ثبت تسویه‌ها و امکان بازیابی هزینه‌های حذف‌شده
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-stone-100 dark:bg-slate-800 rounded-xl">
          <button
            type="button"
            onClick={() => setSubTab('history')}
            className={`min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              subTab === 'history'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>تاریخچه تغییرات ({activityLogs.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('trash')}
            className={`min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              subTab === 'trash'
                ? 'bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>سطل زباله ({deletedTransactions.length})</span>
          </button>
        </div>
      </div>

      {/* Tab 1: Activity Log */}
      {subTab === 'history' && (
        <div className="divide-y divide-stone-100 dark:divide-slate-800">
          {activityLogs.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              هنوز هیچ تغییری در تاریخچه این گروه ثبت نشده است.
            </div>
          ) : (
            activityLogs.map((log) => (
              <div
                key={log.id}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="space-y-1">
                  <div className="text-sm text-slate-900 dark:text-slate-100">
                    <span className="font-bold text-teal-700 dark:text-teal-400">
                      {formatActorNameInGroup(
                        log.actorName,
                        log.actorTag,
                        group.members
                      )}
                    </span>{' '}
                    —{' '}
                    <span className="font-semibold">
                      «{stripDiscriminatorTag(log.targetTitle)}»
                    </span>
                    :{' '}
                    <span className="text-slate-600 dark:text-slate-300">
                      {stripDiscriminatorTag(log.description)}
                    </span>
                  </div>

                  {/* Show Old vs New amount comparison if edit */}
                  {log.oldAmountBase !== undefined &&
                    log.newAmountBase !== undefined &&
                    log.oldAmountBase !== log.newAmountBase && (
                      <div className="flex items-center gap-2 text-xs tabular-nums">
                        <span className="text-slate-500">تغییر مبلغ (ارز پایه):</span>
                        <span className="line-through text-rose-500">
                          {formatCurrency(log.oldAmountBase, group.baseCurrency)}
                        </span>
                        <ArrowLeft className="w-3.5 h-3.5 text-slate-400" />
                        <span className="font-bold text-emerald-700 dark:text-emerald-400">
                          {formatCurrency(log.newAmountBase, group.baseCurrency)}
                        </span>
                      </div>
                    )}
                </div>

                <div className="text-xs text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                  {formatPersianDateTime(log.timestamp)}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Tab 2: Recoverable Trash */}
      {subTab === 'trash' && (
        <div className="space-y-3">
          {deletedTransactions.length === 0 ? (
            <div className="py-12 text-center space-y-1">
              <Trash2 className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto mb-2" />
              <div className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                سطل زباله خالی است
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                هزینه‌هایی که حذف می‌کنید در اینجا نگه‌داری می‌شوند تا در صورت نیاز قابل بازیابی باشند.
              </p>
            </div>
          ) : (
            deletedTransactions.map((tx) => {
              const deletedByName =
                group.members.find((m) => m.id === tx.deletedByMemberId)?.name ||
                group.members.find((m) => m.id === tx.createdByMemberId)?.name ||
                'عضو گروه';
              const canModify = canMemberModifyTransaction(group, tx);

              return (
                <div
                  key={tx.id}
                  className="p-4 rounded-xl bg-stone-50 dark:bg-slate-800/50 border border-stone-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="font-bold text-sm text-slate-900 dark:text-slate-100">
                      {tx.title}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      <span className="font-bold text-slate-700 dark:text-slate-300">
                        {formatCurrency(tx.amount, tx.currency)}
                      </span>
                      <span>·</span>
                      <span>{getCategoryMeta(tx.category, group).nameFa}</span>
                      <span>·</span>
                      <span>حذف توسط {deletedByName}</span>
                      {tx.deletedAt && (
                        <>
                          <span>·</span>
                          <span>{formatPersianDateTime(tx.deletedAt)}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={!canModify}
                      onClick={() => onRestoreTransaction(tx.id)}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>بازیابی به لیست</span>
                    </button>

                    <button
                      type="button"
                      disabled={!canModify}
                      onClick={() => onPermanentDeleteTransaction(tx.id)}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 text-rose-700 dark:text-rose-300 disabled:opacity-40 text-xs font-semibold flex items-center gap-1 transition-colors whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>حذف دائمی</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
