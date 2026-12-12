import {
  ActivityLogItem,
  AppNotification,
  OfflineQueueItem,
  Transaction,
} from '../types';

const OFFLINE_QUEUE_STORAGE_KEY = 'hamhesab_offline_tx_queue_v1';

const queueListeners = new Set<() => void>();

let isFlushingQueue = false;

function notifyQueueListeners(): void {
  queueListeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // Ignore subscriber errors
    }
  });
}

export function generateClientId(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID();
  }
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.getRandomValues === 'function'
  ) {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(
      ''
    );
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(
      12,
      16
    )}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  return `cid-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function readRawQueue(): OfflineQueueItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is OfflineQueueItem =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof item.clientId === 'string' &&
        item.clientId.length > 0 &&
        typeof item.userId === 'string' &&
        typeof item.groupId === 'string' &&
        Boolean(item.transaction) &&
        typeof item.transaction.id === 'string'
    );
  } catch {
    return [];
  }
}

function writeRawQueue(items: OfflineQueueItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(OFFLINE_QUEUE_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
  notifyQueueListeners();
}

export interface OfflineSyncSendResult {
  ok: boolean;
  isNetworkError?: boolean;
  status?: number;
  error?: string;
}

export interface FlushQueueSummary {
  syncedCount: number;
  failedCount: number;
  remainingPendingCount: number;
  stoppedOnNetworkError: boolean;
  skippedConcurrent: boolean;
  firstErrorMessage?: string;
}

export const offlineQueueService = {
  subscribe(listener: () => void): () => void {
    queueListeners.add(listener);
    return () => {
      queueListeners.delete(listener);
    };
  },

  isSyncing(): boolean {
    return isFlushingQueue;
  },

  getUserQueue(userId: string): OfflineQueueItem[] {
    if (!userId) return [];
    return readRawQueue()
      .filter((item) => item.userId === userId)
      .sort((a, b) => (a.queuedAt || '').localeCompare(b.queuedAt || ''));
  },

  findItem(
    userId: string,
    clientIdOrTxId?: string
  ): OfflineQueueItem | undefined {
    if (!userId || !clientIdOrTxId) return undefined;
    return readRawQueue().find(
      (item) =>
        item.userId === userId &&
        (item.clientId === clientIdOrTxId ||
          item.transaction.id === clientIdOrTxId)
    );
  },

  enqueue(
    params: Omit<OfflineQueueItem, 'queuedAt' | 'status' | 'errorMessage' | 'httpStatus'>
  ): OfflineQueueItem[] {
    const all = readRawQueue();
    const existingIdx = all.findIndex(
      (i) => i.userId === params.userId && i.clientId === params.clientId
    );
    const nextItem: OfflineQueueItem = {
      ...params,
      transaction: {
        ...params.transaction,
        clientId: params.clientId,
        syncStatus: 'pending',
        syncError: undefined,
      },
      queuedAt:
        existingIdx >= 0
          ? all[existingIdx].queuedAt
          : new Date().toISOString(),
      status: 'pending',
      errorMessage: undefined,
      httpStatus: undefined,
    };

    if (existingIdx >= 0) {
      all[existingIdx] = nextItem;
    } else {
      all.push(nextItem);
    }

    writeRawQueue(all);
    return this.getUserQueue(params.userId);
  },

  updateQueuedTransaction(
    userId: string,
    clientIdOrTxId: string,
    transaction: Transaction,
    log?: ActivityLogItem,
    notifications?: AppNotification[]
  ): OfflineQueueItem | null {
    const all = readRawQueue();
    const idx = all.findIndex(
      (i) =>
        i.userId === userId &&
        (i.clientId === clientIdOrTxId || i.transaction.id === clientIdOrTxId)
    );
    if (idx < 0) return null;

    const current = all[idx];
    const updated: OfflineQueueItem = {
      ...current,
      transaction: {
        ...transaction,
        clientId: current.clientId,
        syncStatus: 'pending',
        syncError: undefined,
      },
      log: log ?? current.log,
      notifications: notifications ?? current.notifications,
      status: 'pending',
      errorMessage: undefined,
      httpStatus: undefined,
    };
    all[idx] = updated;
    writeRawQueue(all);
    return updated;
  },

  markError(
    userId: string,
    clientId: string,
    errorMessage: string,
    httpStatus?: number
  ): OfflineQueueItem[] {
    const all = readRawQueue();
    const next = all.map((item) =>
      item.userId === userId && item.clientId === clientId
        ? {
            ...item,
            status: 'error' as const,
            errorMessage,
            httpStatus,
            transaction: {
              ...item.transaction,
              syncStatus: 'error' as const,
              syncError: errorMessage,
            },
          }
        : item
    );
    writeRawQueue(next);
    return this.getUserQueue(userId);
  },

  resetToPending(userId: string, clientId?: string): OfflineQueueItem[] {
    const all = readRawQueue();
    const next = all.map((item) => {
      if (item.userId !== userId) return item;
      if (clientId && item.clientId !== clientId) return item;
      if (item.status !== 'error') return item;
      return {
        ...item,
        status: 'pending' as const,
        errorMessage: undefined,
        httpStatus: undefined,
        transaction: {
          ...item.transaction,
          syncStatus: 'pending' as const,
          syncError: undefined,
        },
      };
    });
    writeRawQueue(next);
    return this.getUserQueue(userId);
  },

  removeItem(userId: string, clientIdOrTxId: string): OfflineQueueItem[] {
    const all = readRawQueue();
    const next = all.filter(
      (item) =>
        !(
          item.userId === userId &&
          (item.clientId === clientIdOrTxId ||
            item.transaction.id === clientIdOrTxId)
        )
    );
    if (next.length !== all.length) {
      writeRawQueue(next);
    }
    return this.getUserQueue(userId);
  },

  clearAll(): void {
    writeRawQueue([]);
  },

  /**
   * Reconciles server transactions with the local offline queue:
   * - Automatically prunes queued items that already exist on the server (matched by clientId or id).
   * - Preserves remaining pending/error queued transactions on top of the list so balances & UI never lose them on refresh.
   */
  reconcileWithTransactions(
    userId: string,
    baseTransactions: Transaction[],
    opts?: { pruneConfirmed?: boolean }
  ): Transaction[] {
    if (!userId) return baseTransactions;
    const all = readRawQueue();
    const userItems = all
      .filter((item) => item.userId === userId)
      .sort((a, b) => (a.queuedAt || '').localeCompare(b.queuedAt || ''));

    if (userItems.length === 0) return baseTransactions;

    const existingIds = new Set(baseTransactions.map((t) => t.id));
    const existingClientIds = new Set(
      baseTransactions
        .map((t) => t.clientId)
        .filter((cid): cid is string => Boolean(cid))
    );

    const confirmedClientIds = new Set<string>();
    const pendingToPrepend: Transaction[] = [];

    for (const item of userItems) {
      const alreadyInBase =
        existingClientIds.has(item.clientId) ||
        existingIds.has(item.transaction.id);

      if (alreadyInBase) {
        if (opts?.pruneConfirmed) {
          confirmedClientIds.add(item.clientId);
        }
        continue;
      }

      pendingToPrepend.push({
        ...item.transaction,
        clientId: item.clientId,
        syncStatus: item.status,
        syncError: item.errorMessage,
      });
    }

    if (opts?.pruneConfirmed && confirmedClientIds.size > 0) {
      const prunedAll = all.filter(
        (item) =>
          !(item.userId === userId && confirmedClientIds.has(item.clientId))
      );
      writeRawQueue(prunedAll);
    }

    // Also attach syncStatus onto any baseTransaction that is still in the queue (when offline reading local cache)
    const itemByKey = new Map<string, OfflineQueueItem>();
    for (const item of userItems) {
      if (!confirmedClientIds.has(item.clientId)) {
        itemByKey.set(item.clientId, item);
        itemByKey.set(item.transaction.id, item);
      }
    }

    const annotatedBase = baseTransactions.map((tx) => {
      const match =
        (tx.clientId ? itemByKey.get(tx.clientId) : undefined) ||
        itemByKey.get(tx.id);
      if (match) {
        return {
          ...tx,
          clientId: match.clientId,
          syncStatus: match.status,
          syncError: match.errorMessage,
        };
      }
      if (tx.syncStatus) {
        const { syncStatus: _s, syncError: _e, ...clean } = tx;
        void _s;
        void _e;
        return clean;
      }
      return tx;
    });

    // Put newest queued transactions first
    return [...pendingToPrepend.reverse(), ...annotatedBase];
  },

  /**
   * Sequentially flushes pending queued items in chronological order (FIFO).
   * Uses a mutex guard to prevent concurrent double-flushes.
   */
  async flushQueue(
    userId: string,
    sendItem: (item: OfflineQueueItem) => Promise<OfflineSyncSendResult>,
    options?: { includeErrored?: boolean }
  ): Promise<FlushQueueSummary> {
    if (!userId || isFlushingQueue) {
      return {
        syncedCount: 0,
        failedCount: 0,
        remainingPendingCount: this.getUserQueue(userId).filter(
          (i) => i.status === 'pending'
        ).length,
        stoppedOnNetworkError: false,
        skippedConcurrent: isFlushingQueue,
      };
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return {
        syncedCount: 0,
        failedCount: 0,
        remainingPendingCount: this.getUserQueue(userId).filter(
          (i) => i.status === 'pending'
        ).length,
        stoppedOnNetworkError: true,
        skippedConcurrent: false,
      };
    }

    const candidates = this.getUserQueue(userId).filter((item) =>
      options?.includeErrored ? true : item.status === 'pending'
    );

    if (candidates.length === 0) {
      return {
        syncedCount: 0,
        failedCount: 0,
        remainingPendingCount: 0,
        stoppedOnNetworkError: false,
        skippedConcurrent: false,
      };
    }

    isFlushingQueue = true;
    notifyQueueListeners();

    let syncedCount = 0;
    let failedCount = 0;
    let stoppedOnNetworkError = false;
    let firstErrorMessage: string | undefined;

    try {
      for (const item of candidates) {
        // Re-check online state before each item
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          stoppedOnNetworkError = true;
          break;
        }

        // Re-check item still exists in queue (could have been deleted by user)
        const freshItem = this.findItem(userId, item.clientId);
        if (!freshItem) continue;

        const res = await sendItem(freshItem);
        if (res.ok) {
          this.removeItem(userId, freshItem.clientId);
          syncedCount += 1;
        } else if (res.isNetworkError) {
          stoppedOnNetworkError = true;
          break;
        } else {
          // Permanent / logical server error (e.g., 403 archived group, 404 group deleted, 400 validation)
          const msg =
            res.error ||
            'سرور این تراکنش را نپذیرفت. می‌توانید آن را از صف حذف کنید.';
          this.markError(userId, freshItem.clientId, msg, res.status);
          failedCount += 1;
          if (!firstErrorMessage) firstErrorMessage = msg;
        }
      }
    } finally {
      isFlushingQueue = false;
      notifyQueueListeners();
    }

    const remainingPendingCount = this.getUserQueue(userId).filter(
      (i) => i.status === 'pending'
    ).length;

    return {
      syncedCount,
      failedCount,
      remainingPendingCount,
      stoppedOnNetworkError,
      skippedConcurrent: false,
      firstErrorMessage,
    };
  },
};
