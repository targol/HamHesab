import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStorage } from './helpers/d1Mock';
import {
  generateClientId,
  offlineQueueService,
} from '../src/services/offlineQueueService';
import {
  migrateLocalStorage,
  storageService,
} from '../src/services/storageService';
import type { AppDatabase, Group, Transaction } from '../src/types';

let originalWindow: unknown;
let originalLocalStorage: unknown;
let originalNavigator: unknown;
let originalFetch: typeof globalThis.fetch;
let memoryStorage: MemoryStorage;

function setOnlineState(isOnline: boolean): void {
  Object.defineProperty(globalThis, 'navigator', {
    value: { onLine: isOnline },
    configurable: true,
    writable: true,
  });
}

function makeOfflineTx(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: overrides.id || 'tx-off-1',
    groupId: overrides.groupId || 'g-1',
    type: overrides.type || 'expense',
    title: overrides.title || 'نان و صبحانه',
    category: 'food',
    amount: 120000,
    currency: 'IRT',
    exchangeRate: 1,
    baseAmount: 120000,
    date: '2026-04-12',
    persianMonthKey: '1405-01',
    payers: [{ memberId: 'm1', amount: 120000 }],
    splitMethod: 'equal',
    splits: [
      { memberId: 'm1', amount: 60000 },
      { memberId: 'm2', amount: 60000 },
    ],
    createdByMemberId: 'm1',
    createdByUserId: 'u-1',
    createdAt: '2026-04-12T08:00:00.000Z',
    ...overrides,
  };
}

beforeEach(() => {
  originalWindow = (globalThis as Record<string, unknown>).window;
  originalLocalStorage = (globalThis as Record<string, unknown>).localStorage;
  originalNavigator = (globalThis as Record<string, unknown>).navigator;
  originalFetch = globalThis.fetch;

  memoryStorage = new MemoryStorage();
  Object.defineProperty(globalThis, 'window', {
    value: {},
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'localStorage', {
    value: memoryStorage,
    configurable: true,
    writable: true,
  });
  setOnlineState(true);
});

afterEach(() => {
  Object.defineProperty(globalThis, 'window', {
    value: originalWindow,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'localStorage', {
    value: originalLocalStorage,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'navigator', {
    value: originalNavigator,
    configurable: true,
    writable: true,
  });
  globalThis.fetch = originalFetch;
});

describe('Offline Write Queue & Sync Service', () => {
  it('enqueues FIFO items, deduplicates by clientId, isolates per user, and edits/removes cleanly', async () => {
    const cid1 = generateClientId();
    const cid2 = generateClientId();
    assert.notEqual(cid1, cid2);

    offlineQueueService.enqueue({
      clientId: cid1,
      userId: 'u-1',
      groupId: 'g-1',
      groupName: 'گروه ۱',
      transaction: makeOfflineTx({ id: 'tx-1', title: 'اول' }),
    });
    await new Promise((r) => setTimeout(r, 5));
    offlineQueueService.enqueue({
      clientId: cid2,
      userId: 'u-1',
      groupId: 'g-1',
      groupName: 'گروه ۱',
      transaction: makeOfflineTx({ id: 'tx-2', title: 'دوم' }),
    });
    // Another user's item should be isolated
    offlineQueueService.enqueue({
      clientId: 'cid-other-user',
      userId: 'u-2',
      groupId: 'g-2',
      groupName: 'گروه ۲',
      transaction: makeOfflineTx({ id: 'tx-other', groupId: 'g-2' }),
    });
    // Duplicate enqueue with same clientId updates in place without duplicating
    offlineQueueService.enqueue({
      clientId: cid1,
      userId: 'u-1',
      groupId: 'g-1',
      groupName: 'گروه ۱',
      transaction: makeOfflineTx({ id: 'tx-1', title: 'اول ویرایش‌شده' }),
    });

    const u1Queue = offlineQueueService.getUserQueue('u-1');
    assert.equal(u1Queue.length, 2);
    assert.equal(u1Queue[0].clientId, cid1);
    assert.equal(u1Queue[0].transaction.title, 'اول ویرایش‌شده');
    assert.equal(u1Queue[1].clientId, cid2);

    // Edit queued tx
    const edited = offlineQueueService.updateQueuedTransaction(
      'u-1',
      'tx-2',
      makeOfflineTx({ id: 'tx-2', title: 'دوم آپدیت' })
    );
    assert.equal(edited?.transaction.title, 'دوم آپدیت');

    // Remove item
    offlineQueueService.removeItem('u-1', cid1);
    assert.equal(offlineQueueService.getUserQueue('u-1').length, 1);
    assert.equal(offlineQueueService.getUserQueue('u-2').length, 1);
  });

  it('reconciles server transactions: preserves pending items and prunes confirmed items by clientId', () => {
    offlineQueueService.enqueue({
      clientId: 'cid-confirmed',
      userId: 'u-1',
      groupId: 'g-1',
      groupName: 'گروه ۱',
      transaction: makeOfflineTx({ id: 'tx-local-1', title: 'ثبت‌شده' }),
    });
    offlineQueueService.enqueue({
      clientId: 'cid-still-pending',
      userId: 'u-1',
      groupId: 'g-1',
      groupName: 'گروه ۱',
      transaction: makeOfflineTx({ id: 'tx-local-2', title: 'هنوز در صف' }),
    });

    const serverTxs: Transaction[] = [
      makeOfflineTx({
        id: 'tx-server-99',
        clientId: 'cid-confirmed',
        title: 'ثبت‌شده',
      }),
    ];

    const reconciled = offlineQueueService.reconcileWithTransactions(
      'u-1',
      serverTxs,
      { pruneConfirmed: true }
    );

    assert.equal(reconciled.length, 2);
    assert.equal(reconciled[0].clientId, 'cid-still-pending');
    assert.equal(reconciled[0].syncStatus, 'pending');
    assert.equal(reconciled[1].id, 'tx-server-99');
    assert.equal(reconciled[1].syncStatus, undefined);

    // Queue should have pruned cid-confirmed automatically
    const remainingQueue = offlineQueueService.getUserQueue('u-1');
    assert.equal(remainingQueue.length, 1);
    assert.equal(remainingQueue[0].clientId, 'cid-still-pending');
  });

  it('flushes queue sequentially, stops on network error, marks 4xx logical errors, and guards concurrency', async () => {
    offlineQueueService.enqueue({
      clientId: 'cid-a',
      userId: 'u-1',
      groupId: 'g-1',
      groupName: 'گروه ۱',
      transaction: makeOfflineTx({ id: 'tx-a' }),
    });
    await new Promise((r) => setTimeout(r, 5));
    offlineQueueService.enqueue({
      clientId: 'cid-b',
      userId: 'u-1',
      groupId: 'g-archived',
      groupName: 'گروه آرشیو',
      transaction: makeOfflineTx({ id: 'tx-b', groupId: 'g-archived' }),
    });
    await new Promise((r) => setTimeout(r, 5));
    offlineQueueService.enqueue({
      clientId: 'cid-c',
      userId: 'u-1',
      groupId: 'g-1',
      groupName: 'گروه ۱',
      transaction: makeOfflineTx({ id: 'tx-c' }),
    });

    const order: string[] = [];
    // Test concurrent flush mutex guard alongside sequential behavior
    const p1 = offlineQueueService.flushQueue('u-1', async (item) => {
      order.push(item.clientId);
      await new Promise((r) => setTimeout(r, 15));
      if (item.clientId === 'cid-a') return { ok: true };
      if (item.clientId === 'cid-b') {
        return {
          ok: false,
          status: 403,
          error: 'این گروه آرشیو و قفل شده است.',
          isNetworkError: false,
        };
      }
      return { ok: false, isNetworkError: true, error: 'قطع اینترنت' };
    });

    const p2 = offlineQueueService.flushQueue('u-1', async () => ({ ok: true }));
    const [res1, res2] = await Promise.all([p1, p2]);

    assert.equal(res2.skippedConcurrent, true);
    assert.deepEqual(order, ['cid-a', 'cid-b', 'cid-c']);
    assert.equal(res1.syncedCount, 1);
    assert.equal(res1.failedCount, 1);
    assert.equal(res1.stoppedOnNetworkError, true);
    assert.equal(res1.remainingPendingCount, 1);

    const remaining = offlineQueueService.getUserQueue('u-1');
    assert.equal(remaining.length, 2);
    assert.equal(remaining[0].clientId, 'cid-b');
    assert.equal(remaining[0].status, 'error');
    assert.equal(remaining[0].httpStatus, 403);
    assert.equal(remaining[1].clientId, 'cid-c');
    assert.equal(remaining[1].status, 'pending');

    // Reset error item back to pending and flush again
    offlineQueueService.resetToPending('u-1', 'cid-b');
    assert.equal(offlineQueueService.findItem('u-1', 'cid-b')?.status, 'pending');

    const res3 = await offlineQueueService.flushQueue('u-1', async () => ({ ok: true }));
    assert.equal(res3.syncedCount, 2);
    assert.equal(offlineQueueService.getUserQueue('u-1').length, 0);
  });
});

describe('Storage Service — Migrations, Offline Cache & DB Reset Epoch Safety', () => {
  it('strips legacy group type/group_type and filters out legacy income transactions on migration & import', async () => {
    const legacyRaw = {
      users: [{ userId: 'u1', displayName: 'علی', tag: '1001', avatarColor: '#0d9488' }],
      currentUserId: 'u1',
      hasCompletedOnboarding: true,
      groups: [
        {
          id: 'g-legacy',
          name: 'گروه قدیمی',
          type: 'trip',
          group_type: 'household',
          baseCurrency: 'IRT',
          permissionMode: 'open',
          defaultSplitMethod: 'equal',
          creatorUserId: 'u1',
          createdAt: '2025-01-01T00:00:00.000Z',
          activeMemberId: 'm1',
          members: [{ id: 'm1', name: 'علی', linkedUserId: 'u1' }],
        } as unknown as Group,
      ],
      transactions: [
        makeOfflineTx({ id: 't-exp', groupId: 'g-legacy', type: 'expense' }),
        makeOfflineTx({ id: 't-trf', groupId: 'g-legacy', type: 'transfer' }),
        {
          ...makeOfflineTx({ id: 't-inc', groupId: 'g-legacy' }),
          type: 'income',
        } as unknown as Transaction,
      ],
    };

    const migrated = migrateLocalStorage(legacyRaw as Partial<AppDatabase>);
    assert.equal('type' in migrated.groups[0], false);
    assert.equal('group_type' in migrated.groups[0], false);
    assert.equal(migrated.transactions.length, 2);
    assert.ok(migrated.transactions.every((t) => t.type === 'expense' || t.type === 'transfer'));

    // Also verify importGroupJson strips legacy fields and income transactions
    await storageService.saveDatabase(migrated);
    const importPayload = JSON.stringify({
      group: { ...legacyRaw.groups[0], id: 'g-imported' },
      transactions: legacyRaw.transactions.map((t) => ({ ...t, groupId: 'g-imported' })),
    });
    const { db: afterImport, importedGroup } = await storageService.importGroupJson(importPayload);
    assert.equal('type' in importedGroup, false);
    assert.equal('group_type' in importedGroup, false);
    const importedTxs = afterImport.transactions.filter((t) => t.groupId === 'g-imported');
    assert.equal(importedTxs.length, 2);
  });

  it('serves cached groups + pending offline transactions when offline without throwing', async () => {
    const db: AppDatabase = {
      schemaVersion: 3,
      users: [
        {
          userId: 'u-1',
          displayName: 'ترگل',
          tag: '1234',
          avatarColor: '#0d9488',
          mutedGroupIds: [],
          browserNotificationsEnabled: false,
          createdAt: '2026-04-01T00:00:00.000Z',
        },
      ],
      currentUserId: 'u-1',
      hasCompletedOnboarding: true,
      groups: [
        {
          id: 'g-1',
          inviteCode: 'H050101-AAA',
          name: 'سفر شیراز',
          baseCurrency: 'IRT',
          permissionMode: 'open',
          defaultSplitMethod: 'equal',
          creatorUserId: 'u-1',
          createdAt: '2026-04-01T00:00:00.000Z',
          activeMemberId: 'm1',
          members: [{ id: 'm1', name: 'ترگل', linkedUserId: 'u-1', isAdmin: true }],
        },
      ],
      transactions: [makeOfflineTx({ id: 'tx-cached-1' })],
      recurringTemplates: [],
      activityLogs: [],
      notifications: [],
      selectedGroupId: 'g-1',
    };
    await storageService.saveDatabase(db);
    offlineQueueService.enqueue({
      clientId: 'cid-offline-new',
      userId: 'u-1',
      groupId: 'g-1',
      groupName: 'سفر شیراز',
      transaction: makeOfflineTx({ id: 'tx-offline-new', title: 'کافه آفلاین' }),
    });

    setOnlineState(false);
    const loaded = await storageService.loadDatabase();
    assert.equal(loaded.groups.length, 1);
    assert.equal(loaded.transactions.length, 2);
    assert.equal(loaded.transactions[0].title, 'کافه آفلاین');
    assert.equal(loaded.transactions[0].syncStatus, 'pending');
  });

  it('wipes stale pre-reset browser cache when server dbEpoch changes (and does NOT re-upload old groups)', async () => {
    const oldResetEpoch = String(Date.now());
    const staleDb: AppDatabase = {
      schemaVersion: 3,
      users: [
        {
          userId: 'u-old',
          displayName: 'کاربر تستی قدیمی',
          tag: '9999',
          avatarColor: '#0d9488',
          mutedGroupIds: [],
          browserNotificationsEnabled: false,
          createdAt: '2025-01-01T00:00:00.000Z',
        },
      ],
      currentUserId: 'u-old',
      hasCompletedOnboarding: true,
      groups: [
        {
          id: 'g-old-test',
          inviteCode: 'H040101-OLD',
          name: 'گروه تستی قدیمی',
          baseCurrency: 'IRT',
          permissionMode: 'open',
          defaultSplitMethod: 'equal',
          creatorUserId: 'u-old',
          createdAt: '2025-01-01T00:00:00.000Z',
          activeMemberId: 'm1',
          members: [{ id: 'm1', name: 'کاربر تستی قدیمی', linkedUserId: 'u-old' }],
        },
      ],
      transactions: [],
      recurringTemplates: [],
      activityLogs: [],
      notifications: [],
      selectedGroupId: 'g-old-test',
    };
    await storageService.saveDatabase(staleDb);

    let postGroupsCalled = false;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === 'POST' && url.includes('/api/groups')) {
        postGroupsCalled = true;
      }
      if (url.startsWith('/api/groups?userId=')) {
        return new Response(
          JSON.stringify({
            dbEpoch: oldResetEpoch,
            groups: [],
            transactions: [],
            recurringTemplates: [],
            activityLogs: [],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.startsWith('/api/notifications?userId=')) {
        return new Response(JSON.stringify({ notifications: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.startsWith('/api/users?userId=')) {
        return new Response(JSON.stringify({ user: null }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('{}', {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof globalThis.fetch;

    const loaded = await storageService.loadDatabase();
    assert.equal(postGroupsCalled, false, 'Stale pre-reset groups must NEVER be re-uploaded');
    assert.equal(loaded.currentUserId, '');
    assert.equal(loaded.hasCompletedOnboarding, false);
    assert.equal(loaded.groups.length, 0);
  });

  it('does NOT wipe a freshly logged-in / post-reset user whose local dbEpoch was not yet stored', async () => {
    const resetEpoch = String(Date.now() - 60_000); // DB was reset 1 minute ago
    const freshUserCreatedAt = new Date().toISOString(); // User registered/logged in AFTER reset

    const freshDb: AppDatabase = {
      schemaVersion: 3,
      users: [
        {
          userId: 'u-brand-new',
          displayName: 'کاربر جدید بعد از ریست',
          tag: '4321',
          avatarColor: '#0d9488',
          mutedGroupIds: [],
          browserNotificationsEnabled: false,
          createdAt: freshUserCreatedAt,
        },
      ],
      currentUserId: 'u-brand-new',
      hasCompletedOnboarding: true,
      groups: [],
      transactions: [],
      recurringTemplates: [],
      activityLogs: [],
      notifications: [],
      selectedGroupId: '',
    };
    await storageService.saveDatabase(freshDb);
    // Simulate brand-new browser that completed onboarding / login before meta=epoch was saved
    memoryStorage.removeItem('hamhesab_db_epoch_v1');

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('/api/groups?userId=')) {
        return new Response(
          JSON.stringify({
            dbEpoch: resetEpoch,
            groups: [],
            transactions: [],
            recurringTemplates: [],
            activityLogs: [],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.startsWith('/api/notifications?userId=')) {
        return new Response(JSON.stringify({ notifications: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.startsWith('/api/users?userId=')) {
        return new Response(
          JSON.stringify({ user: freshDb.users[0] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('{}', {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof globalThis.fetch;

    const loaded = await storageService.loadDatabase();
    assert.equal(
      loaded.currentUserId,
      'u-brand-new',
      'Fresh post-reset user must NOT be kicked back to onboarding!'
    );
    assert.equal(loaded.hasCompletedOnboarding, true);
    assert.equal(memoryStorage.getItem('hamhesab_db_epoch_v1'), resetEpoch);
  });
});
