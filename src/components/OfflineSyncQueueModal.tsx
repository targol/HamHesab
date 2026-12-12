import React from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  CloudUpload,
  Receipt,
  RefreshCw,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import { OfflineQueueItem } from '../types';
import { formatCurrency, formatPersianDate } from '../utils/formatters';

interface OfflineSyncQueueModalProps {
  isOpen: boolean;
  onClose: () => void;
  items: OfflineQueueItem[];
  isOnline: boolean;
  isSyncing: boolean;
  onSyncAll: () => void;
  onRetryItem: (item: OfflineQueueItem) => void;
  onDiscardItem: (item: OfflineQueueItem) => void;
}

export const OfflineSyncQueueModal: React.FC<OfflineSyncQueueModalProps> = ({
  isOpen,
  onClose,
  items,
  isOnline,
  isSyncing,
  onSyncAll,
  onRetryItem,
  onDiscardItem,
}) => {
  if (!isOpen) return null;

  const pendingCount = items.filter((i) => i.status === 'pending').length;
  const errorCount = items.filter((i) => i.status === 'error').length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-stone-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[82vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-stone-100 dark:border-slate-800">
          <div className="flex items-center gap-2 min-w-0">
            <CloudUpload className="w-5 h-5 text-teal-600 dark:text-teal-400 shrink-0" />
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 truncate">
              صف همگام‌سازی ({items.length})
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-500 hover:bg-stone-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            aria-label="بستن"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Status Bar */}
        {!isOnline && (
          <div className="px-4 py-2 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200/70 dark:border-amber-900/50 flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-300">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>آفلاین · پس از اتصال اینترنت خودکار ارسال می‌شوند.</span>
          </div>
        )}

        {/* Queue List */}
        <div className="flex-1 overflow-y-auto divide-y divide-stone-100 dark:divide-slate-800 px-4">
          {items.length === 0 ? (
            <div className="py-10 text-center text-xs font-semibold text-slate-400 dark:text-slate-500">
              همه تراکنش‌ها همگام‌سازی شده‌اند.
            </div>
          ) : (
            items.map((item) => {
              const tx = item.transaction;
              const isError = item.status === 'error';
              return (
                <div key={item.clientId} className="py-3 space-y-2">
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <div
                        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                          isError
                            ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400'
                            : tx.type === 'transfer'
                            ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400'
                            : 'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {isError ? (
                          <AlertCircle className="w-4 h-4" />
                        ) : tx.type === 'transfer' ? (
                          <ArrowLeftRight className="w-4 h-4" />
                        ) : (
                          <Receipt className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                          {tx.title}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5">
                          <span className="truncate">{item.groupName}</span>
                          <span>·</span>
                          <span className="tabular-nums shrink-0">
                            {formatPersianDate(tx.date)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="text-left shrink-0">
                      <div className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                        {formatCurrency(tx.amount, tx.currency)}
                      </div>
                      <div
                        className={`text-[10px] font-bold mt-0.5 ${
                          isError
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {isError ? 'خطای ارسال' : 'در انتظار'}
                      </div>
                    </div>
                  </div>

                  {isError && item.errorMessage && (
                    <div className="text-[11px] font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200/70 dark:border-rose-900/60 rounded-xl px-3 py-2 leading-relaxed">
                      {item.errorMessage}
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2">
                    {isError && (
                      <button
                        type="button"
                        disabled={!isOnline || isSyncing}
                        onClick={() => onRetryItem(item)}
                        className="min-h-[34px] px-3 py-1 rounded-xl bg-stone-100 dark:bg-slate-800 hover:bg-stone-200 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${
                            isSyncing ? 'animate-spin' : ''
                          }`}
                        />
                        <span>تلاش مجدد</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isSyncing}
                      onClick={() => onDiscardItem(item)}
                      className="min-h-[34px] px-3 py-1 rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-950/70 disabled:opacity-50 text-rose-700 dark:text-rose-400 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>حذف از صف</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer Sync Action */}
        {items.length > 0 && (
          <div className="p-4 border-t border-stone-100 dark:border-slate-800 flex items-center justify-between gap-3">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {pendingCount > 0 && <span>{pendingCount} در انتظار</span>}
              {pendingCount > 0 && errorCount > 0 && <span> · </span>}
              {errorCount > 0 && (
                <span className="text-rose-600 dark:text-rose-400 font-semibold">
                  {errorCount} خطادار
                </span>
              )}
            </div>
            <button
              type="button"
              disabled={!isOnline || isSyncing}
              onClick={onSyncAll}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`}
              />
              <span>{isSyncing ? 'در حال همگام‌سازی...' : 'همگام‌سازی اکنون'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
