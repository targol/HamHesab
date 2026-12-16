import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createPagesContext, InMemoryD1Database } from './helpers/d1Mock';
import { ensureD1Schema, resetD1SchemaCache } from '../functions/api/_types';
import * as groupsApi from '../functions/api/groups/index';
import * as expensesApi from '../functions/api/groups/[id]/expenses';
import * as joinApi from '../functions/api/groups/[id]/join';
import * as categoriesApi from '../functions/api/groups/[id]/categories';
import * as credentialsApi from '../functions/api/auth/credentials';
import * as loginApi from '../functions/api/auth/login';
import * as linkCodeApi from '../functions/api/auth/link-code';
import * as redeemLinkApi from '../functions/api/auth/redeem-link';
import * as resetPasswordApi from '../functions/api/auth/reset-password';
import * as usersApi from '../functions/api/users';
import * as adminStatsApi from '../functions/api/admin/stats';
import * as adminResetApi from '../functions/api/admin/reset-db';
import * as adminResetUserPasswordApi from '../functions/api/admin/reset-user-password';

let db: InMemoryD1Database;

beforeEach(() => {
  db = new InMemoryD1Database();
});

afterEach(() => {
  db.close();
});

async function seedBasicGroup(options?: {
  groupId?: string;
  inviteCode?: string;
  creatorUserId?: string;
}) {
  const groupId = options?.groupId || 'g-test-1';
  const inviteCode = options?.inviteCode || 'H050110-AB2';
  const creatorUserId = options?.creatorUserId || 'u-alice';

  const res = await groupsApi.onRequestPost(
    createPagesContext({
      url: 'https://hamhesab.pages.dev/api/groups',
      method: 'POST',
      env: { DB: db },
      body: {
        creator: {
          userId: creatorUserId,
          displayName: 'آلیس',
          tag: '1001',
          avatarColor: '#0d9488',
          createdAt: '2026-04-01T10:00:00.000Z',
        },
        group: {
          id: groupId,
          inviteCode,
          name: 'سفر اصفهان',
          description: 'تست کامل',
          baseCurrency: 'IRT',
          permissionMode: 'open',
          defaultSplitMethod: 'equal',
          creatorUserId,
          createdAt: '2026-04-01T10:00:00.000Z',
          customCategories: [
            {
              id: 'food',
              nameFa: 'خوراک و رستوران',
              colorHex: '#0d9488',
              iconName: '🍽️',
              isDefault: true,
            },
            {
              id: 'custom-cafe',
              nameFa: 'کافه و چای',
              colorHex: '#d97706',
              iconName: '☕',
              isDefault: false,
            },
          ],
          members: [
            {
              id: 'm-alice',
              name: 'آلیس',
              linkedUserId: creatorUserId,
              linkedUserTag: '1001',
              isAdmin: true,
              defaultPercentage: 50,
              defaultShares: 1,
            },
            {
              id: 'm-bob',
              name: 'بابک',
              isAdmin: false,
              defaultPercentage: 50,
              defaultShares: 1,
            },
          ],
        },
      },
    })
  );

  assert.equal(res.status, 200);
  return { groupId, inviteCode, creatorUserId };
}

describe('D1 SQL Files & Legacy Schema Auto-Migration', () => {
  it('executes schema.sql and migrations/reset_all_tables.sql cleanly on real SQLite', () => {
    const schemaSql = fs.readFileSync(
      path.resolve(process.cwd(), 'schema.sql'),
      'utf8'
    );
    const resetSql = fs.readFileSync(
      path.resolve(process.cwd(), 'migrations/reset_all_tables.sql'),
      'utf8'
    );

    db.exec(schemaSql);
    const cols = db.sqlite
      .prepare('PRAGMA table_info(groups)')
      .all() as Array<{ name: string }>;
    const colNames = cols.map((c) => c.name);
    assert.equal(colNames.includes('type'), false, 'groups.type must not exist in schema.sql');
    assert.equal(colNames.includes('group_type'), false);
    assert.equal(colNames.includes('is_archived'), true);

    const expCols = db.sqlite
      .prepare('PRAGMA table_info(expenses)')
      .all() as Array<{ name: string }>;
    assert.equal(expCols.some((c) => c.name === 'client_id'), true);
    assert.equal(expCols.some((c) => c.name === 'items_json'), true);

    // Step 1: Executing reset_all_tables.sql drops all app tables and writes db_reset_epoch
    db.exec(resetSql);
    const epochRow = db.sqlite
      .prepare("SELECT value FROM app_meta WHERE key = 'db_reset_epoch'")
      .get() as { value?: string } | undefined;
    assert.ok(epochRow?.value, 'reset_all_tables.sql must write db_reset_epoch');

    // Step 2: Executing schema.sql recreates every table cleanly without wiping db_reset_epoch
    db.exec(schemaSql);
    const tables = db.sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all() as Array<{ name: string }>;
    const tableSet = new Set(tables.map((t) => t.name));
    for (const expected of [
      'users',
      'groups',
      'participants',
      'categories',
      'expenses',
      'expense_splits',
      'user_credentials',
      'device_link_codes',
      'app_meta',
    ]) {
      assert.equal(tableSet.has(expected), true, `Missing table ${expected}`);
    }
  });

  it('migrates a legacy D1 database with groups.type CHECK constraint & missing columns WITHOUT losing child rows', async () => {
    // Simulate legacy D1 schema before migrations
    db.exec(`
      CREATE TABLE users (
        user_id TEXT PRIMARY KEY,
        display_name TEXT NOT NULL,
        tag TEXT NOT NULL,
        avatar_color TEXT NOT NULL DEFAULT '#0d9488',
        muted_group_ids TEXT NOT NULL DEFAULT '[]',
        browser_notifications_enabled INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      CREATE TABLE groups (
        id TEXT PRIMARY KEY,
        invite_code TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'trip' CHECK (type IN ('trip', 'household')),
        description TEXT,
        base_currency TEXT NOT NULL DEFAULT 'IRT',
        permission_mode TEXT NOT NULL DEFAULT 'open',
        default_split_method TEXT NOT NULL DEFAULT 'equal',
        creator_user_id TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE participants (
        id TEXT NOT NULL,
        group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        linked_user_id TEXT,
        linked_user_tag TEXT,
        avatar_color TEXT,
        is_admin INTEGER NOT NULL DEFAULT 0,
        is_archived INTEGER NOT NULL DEFAULT 0,
        default_percentage REAL NOT NULL DEFAULT 0,
        default_shares REAL NOT NULL DEFAULT 1,
        PRIMARY KEY (id, group_id)
      );
      CREATE TABLE expenses (
        id TEXT PRIMARY KEY,
        group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
        type TEXT NOT NULL,
        title TEXT NOT NULL,
        category TEXT NOT NULL,
        amount REAL NOT NULL,
        currency TEXT NOT NULL,
        exchange_rate REAL NOT NULL DEFAULT 1,
        base_amount REAL NOT NULL,
        date TEXT NOT NULL,
        persian_month_key TEXT,
        payers_json TEXT NOT NULL,
        split_method TEXT NOT NULL,
        note TEXT,
        created_by_member_id TEXT NOT NULL,
        created_by_user_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT,
        is_deleted INTEGER NOT NULL DEFAULT 0,
        deleted_at TEXT,
        deleted_by_member_id TEXT,
        recurring_template_id TEXT
      );
      INSERT INTO users VALUES ('u1', 'علی', '1111', '#0d9488', '[]', 0, '2025-01-01T00:00:00Z');
      INSERT INTO groups VALUES ('g-leg', 'HAM-1234', 'سفر قدیم', 'trip', NULL, 'IRT', 'open', 'equal', 'u1', '2025-01-01T00:00:00Z');
      INSERT INTO participants VALUES ('m1', 'g-leg', 'علی', 'u1', '1111', '#0d9488', 1, 0, 100, 1);
      INSERT INTO expenses VALUES ('e1', 'g-leg', 'expense', 'ناهار', 'food', 100000, 'IRT', 1, 100000, '2025-01-02', '1403-10', '[{"memberId":"m1","amount":100000}]', 'equal', NULL, 'm1', 'u1', '2025-01-02T12:00:00Z', NULL, 0, NULL, NULL, NULL);
    `);

    resetD1SchemaCache();
    await ensureD1Schema(db);

    const groupCols = db.sqlite
      .prepare('PRAGMA table_info(groups)')
      .all() as Array<{ name: string }>;
    assert.equal(groupCols.some((c) => c.name === 'type'), false);
    assert.equal(groupCols.some((c) => c.name === 'is_archived'), true);

    const expCols = db.sqlite
      .prepare('PRAGMA table_info(expenses)')
      .all() as Array<{ name: string }>;
    assert.equal(expCols.some((c) => c.name === 'client_id'), true);
    assert.equal(expCols.some((c) => c.name === 'items_json'), true);

    // Crucial: verify zero child rows were lost during rebuild!
    const pCount = db.sqlite
      .prepare('SELECT COUNT(*) as c FROM participants WHERE group_id = ?')
      .get('g-leg') as { c: number };
    const eCount = db.sqlite
      .prepare('SELECT COUNT(*) as c FROM expenses WHERE group_id = ?')
      .get('g-leg') as { c: number };
    assert.equal(pCount.c, 1);
    assert.equal(eCount.c, 1);
  });
});

describe('API Integration — Groups, Isolation, Join, Archive Lock & Categories', () => {
  it('enforces strict user isolation, invite code lookup, join flows, archive lock & creator-only delete', async () => {
    const { groupId, inviteCode } = await seedBasicGroup();

    // Another unrelated user must NOT see Alice's group
    const outsiderRes = await groupsApi.onRequestGet(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/groups?userId=u-outsider',
        env: { DB: db },
      })
    );
    const outsiderData = (await outsiderRes.json()) as { groups: unknown[] };
    assert.equal(outsiderData.groups.length, 0);

    // Lookup by invite code (hyphen/case insensitive)
    const inviteRes = await groupsApi.onRequestGet(
      createPagesContext({
        url: `https://hamhesab.pages.dev/api/groups?inviteCode=${inviteCode.toLowerCase().replace('-', '')}`,
        env: { DB: db },
      })
    );
    assert.equal(inviteRes.status, 200);
    const inviteData = (await inviteRes.json()) as { group: { id: string } };
    assert.equal(inviteData.group.id, groupId);

    // Bob claims existing placeholder slot m-bob
    const joinRes = await joinApi.onRequestPost(
      createPagesContext({
        url: `https://hamhesab.pages.dev/api/groups/${groupId}/join`,
        method: 'POST',
        env: { DB: db },
        params: { id: groupId },
        body: {
          user: {
            userId: 'u-bob',
            displayName: 'بابک واقعی',
            tag: '2002',
            avatarColor: '#2563eb',
          },
          mode: 'claim_existing',
          targetParticipantId: 'm-bob',
          log: {
            id: 'log-join-1',
            actorMemberId: 'm-bob',
            actorUserId: 'u-bob',
            actorName: 'بابک واقعی',
            actorTag: '2002',
            actionType: 'member_joined',
            targetTitle: 'بابک واقعی',
            description: 'به گروه پیوست',
            timestamp: '2026-04-01T11:00:00.000Z',
          },
        },
      })
    );
    assert.equal(joinRes.status, 200);

    // Now Bob sees the group
    const bobRes = await groupsApi.onRequestGet(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/groups?userId=u-bob',
        env: { DB: db },
      })
    );
    const bobData = (await bobRes.json()) as { groups: Array<{ id: string }> };
    assert.equal(bobData.groups.length, 1);
    assert.equal(bobData.groups[0].id, groupId);

    // Non-creator Bob CANNOT delete the group (403)
    const bobDelRes = await groupsApi.onRequestDelete(
      createPagesContext({
        url: `https://hamhesab.pages.dev/api/groups?groupId=${groupId}&userId=u-bob`,
        method: 'DELETE',
        env: { DB: db },
      })
    );
    assert.equal(bobDelRes.status, 403);

    // Archive group
    const archiveRes = await groupsApi.onRequestPut(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/groups',
        method: 'PUT',
        env: { DB: db },
        body: {
          group: {
            id: groupId,
            inviteCode,
            name: 'سفر اصفهان',
            baseCurrency: 'IRT',
            permissionMode: 'open',
            defaultSplitMethod: 'equal',
            isArchived: true,
            archivedAt: '2026-04-02T00:00:00.000Z',
            members: [
              { id: 'm-alice', name: 'آلیس', linkedUserId: 'u-alice', isAdmin: true, defaultPercentage: 50, defaultShares: 1 },
              { id: 'm-bob', name: 'بابک واقعی', linkedUserId: 'u-bob', isAdmin: false, defaultPercentage: 50, defaultShares: 1 },
            ],
          },
        },
      })
    );
    assert.equal(archiveRes.status, 200);

    // While archived, adding expense or updating group while still archived returns 403
    const lockedPutRes = await groupsApi.onRequestPut(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/groups',
        method: 'PUT',
        env: { DB: db },
        body: {
          group: {
            id: groupId,
            inviteCode,
            name: 'تغییر غیرمجاز',
            baseCurrency: 'IRT',
            permissionMode: 'open',
            isArchived: true,
            members: [],
          },
        },
      })
    );
    assert.equal(lockedPutRes.status, 403);

    const lockedJoinRes = await joinApi.onRequestPost(
      createPagesContext({
        url: `https://hamhesab.pages.dev/api/groups/${groupId}/join`,
        method: 'POST',
        env: { DB: db },
        params: { id: groupId },
        body: {
          user: { userId: 'u-c', displayName: 'سیما', tag: '3003', avatarColor: '#7c3aed' },
          mode: 'join_as_new',
          log: { id: 'l2', actorMemberId: 'm3', actorUserId: 'u-c', actorName: 'سیما', actorTag: '3003', actionType: 'member_joined', targetTitle: 'سیما', description: 'join', timestamp: '2026-04-02T01:00:00Z' },
        },
      })
    );
    assert.equal(lockedJoinRes.status, 403);

    // Unlocking group (`isArchived: false`) succeeds
    const unlockRes = await groupsApi.onRequestPut(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/groups',
        method: 'PUT',
        env: { DB: db },
        body: {
          group: {
            id: groupId,
            inviteCode,
            name: 'سفر اصفهان',
            baseCurrency: 'IRT',
            permissionMode: 'open',
            defaultSplitMethod: 'equal',
            isArchived: false,
            members: [
              { id: 'm-alice', name: 'آلیس', linkedUserId: 'u-alice', isAdmin: true, defaultPercentage: 50, defaultShares: 1 },
              { id: 'm-bob', name: 'بابک واقعی', linkedUserId: 'u-bob', isAdmin: false, defaultPercentage: 50, defaultShares: 1 },
            ],
          },
        },
      })
    );
    assert.equal(unlockRes.status, 200);

    // Creator CAN cascade delete the group
    const aliceDelRes = await groupsApi.onRequestDelete(
      createPagesContext({
        url: `https://hamhesab.pages.dev/api/groups?groupId=${groupId}&userId=u-alice`,
        method: 'DELETE',
        env: { DB: db },
      })
    );
    assert.equal(aliceDelRes.status, 200);

    const afterDel = await groupsApi.onRequestGet(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/groups?userId=u-alice',
        env: { DB: db },
      })
    );
    const afterDelJson = (await afterDel.json()) as { groups: unknown[] };
    assert.equal(afterDelJson.groups.length, 0);
  });

  it('enforces strict category deletion guard when category is referenced by an expense', async () => {
    const { groupId } = await seedBasicGroup();

    // Create expense using custom-cafe
    const expRes = await expensesApi.onRequestPost(
      createPagesContext({
        url: `https://hamhesab.pages.dev/api/groups/${groupId}/expenses`,
        method: 'POST',
        env: { DB: db },
        params: { id: groupId },
        body: {
          transaction: {
            id: 'tx-cafe-1',
            type: 'expense',
            title: 'قهوه',
            category: 'custom-cafe',
            amount: 180000,
            currency: 'IRT',
            exchangeRate: 1,
            baseAmount: 180000,
            date: '2026-04-02',
            persianMonthKey: '1405-01',
            payers: [{ memberId: 'm-alice', amount: 180000 }],
            splitMethod: 'equal',
            splits: [
              { memberId: 'm-alice', amount: 90000 },
              { memberId: 'm-bob', amount: 90000 },
            ],
            createdByMemberId: 'm-alice',
            createdAt: '2026-04-02T10:00:00.000Z',
          },
        },
      })
    );
    assert.equal(expRes.status, 200);

    // Attempt to delete used category -> 400 blocked
    const delUsedRes = await categoriesApi.onRequestDelete(
      createPagesContext({
        url: `https://hamhesab.pages.dev/api/groups/${groupId}/categories?categoryId=custom-cafe`,
        method: 'DELETE',
        env: { DB: db },
        params: { id: groupId },
      })
    );
    assert.equal(delUsedRes.status, 400);

    // Create unused category and delete it -> 200 allowed
    const createUnused = await categoriesApi.onRequestPost(
      createPagesContext({
        url: `https://hamhesab.pages.dev/api/groups/${groupId}/categories`,
        method: 'POST',
        env: { DB: db },
        params: { id: groupId },
        body: {
          category: {
            id: 'custom-temp',
            nameFa: 'موقت',
            colorHex: '#64748b',
            iconName: '📦',
          },
        },
      })
    );
    assert.equal(createUnused.status, 200);

    const delUnusedRes = await categoriesApi.onRequestDelete(
      createPagesContext({
        url: `https://hamhesab.pages.dev/api/groups/${groupId}/categories?categoryId=custom-temp`,
        method: 'DELETE',
        env: { DB: db },
        params: { id: groupId },
      })
    );
    assert.equal(delUnusedRes.status, 200);
  });
});

describe('API Integration — Expenses, Multi-Payer, Itemized Receipt & Offline Idempotency', () => {
  it('persists multi-payer + itemized receipt, rejects income, deduplicates by client_id, and returns 404 for deleted groups', async () => {
    const { groupId } = await seedBasicGroup();

    // Reject legacy 'income' type with 400
    const incomeRes = await expensesApi.onRequestPost(
      createPagesContext({
        url: `https://hamhesab.pages.dev/api/groups/${groupId}/expenses`,
        method: 'POST',
        env: { DB: db },
        params: { id: groupId },
        body: {
          transaction: {
            id: 'tx-inc',
            type: 'income',
            title: 'درآمد',
            category: 'other',
            amount: 100000,
            currency: 'IRT',
            exchangeRate: 1,
            baseAmount: 100000,
            date: '2026-04-02',
            payers: [{ memberId: 'm-alice', amount: 100000 }],
            splitMethod: 'equal',
            splits: [{ memberId: 'm-alice', amount: 100000 }],
            createdByMemberId: 'm-alice',
            createdAt: '2026-04-02T10:00:00Z',
          },
        },
      })
    );
    assert.equal(incomeRes.status, 400);

    // Reject negative / invalid amount with 400
    const negAmountRes = await expensesApi.onRequestPost(
      createPagesContext({
        url: `https://hamhesab.pages.dev/api/groups/${groupId}/expenses`,
        method: 'POST',
        env: { DB: db },
        params: { id: groupId },
        body: {
          transaction: {
            id: 'tx-neg',
            type: 'expense',
            title: 'منفی',
            category: 'food',
            amount: -5000,
            currency: 'IRT',
            exchangeRate: 1,
            baseAmount: -5000,
            date: '2026-04-02',
            payers: [{ memberId: 'm-alice', amount: 5000 }],
            splitMethod: 'equal',
            splits: [{ memberId: 'm-alice', amount: 5000 }],
            createdByMemberId: 'm-alice',
            createdAt: '2026-04-02T10:00:00Z',
          },
        },
      })
    );
    assert.equal(negAmountRes.status, 400);

    // Create itemized multi-payer expense with offline clientId
    const clientUuid = '550e8400-e29b-41d4-a716-446655440000';
    const txPayload = {
      transaction: {
        id: 'tx-receipt-1',
        clientId: clientUuid,
        type: 'expense',
        title: 'رستوران شب اول',
        category: 'food',
        amount: 550000,
        currency: 'IRT',
        exchangeRate: 1,
        baseAmount: 550000,
        date: '2026-04-02',
        persianMonthKey: '1405-01',
        payers: [
          { memberId: 'm-alice', amount: 350000 },
          { memberId: 'm-bob', amount: 200000 },
        ],
        splitMethod: 'itemized',
        splits: [
          { memberId: 'm-alice', amount: 330000 },
          { memberId: 'm-bob', amount: 220000 },
        ],
        itemizedData: {
          items: [
            { id: 'i1', title: 'کباب', amount: 300000, consumerMemberIds: ['m-alice'] },
            { id: 'i2', title: 'پیتزا', amount: 200000, consumerMemberIds: ['m-bob'] },
          ],
          adjustmentKind: 'tax',
          adjustmentMode: 'percent',
          adjustmentValue: 10,
        },
        createdByMemberId: 'm-alice',
        createdByUserId: 'u-alice',
        createdAt: '2026-04-02T20:00:00.000Z',
      },
    };

    const firstPost = await expensesApi.onRequestPost(
      createPagesContext({
        url: `https://hamhesab.pages.dev/api/groups/${groupId}/expenses`,
        method: 'POST',
        env: { DB: db },
        params: { id: groupId },
        body: txPayload,
      })
    );
    assert.equal(firstPost.status, 200);
    const firstJson = (await firstPost.json()) as { ok: boolean; transactionId: string };
    assert.equal(firstJson.ok, true);

    // Retry same clientId with a different tx.id (simulating flaky mobile offline retry)
    const duplicatePost = await expensesApi.onRequestPost(
      createPagesContext({
        url: `https://hamhesab.pages.dev/api/groups/${groupId}/expenses`,
        method: 'POST',
        env: { DB: db },
        params: { id: groupId },
        body: {
          transaction: {
            ...txPayload.transaction,
            id: 'tx-receipt-duplicate-retry',
          },
        },
      })
    );
    assert.equal(duplicatePost.status, 200);
    const dupJson = (await duplicatePost.json()) as {
      ok: boolean;
      deduplicated: boolean;
      transactionId: string;
    };
    assert.equal(dupJson.deduplicated, true);
    assert.equal(dupJson.transactionId, 'tx-receipt-1');

    // Read back via GET /api/groups?userId=u-alice and verify only 1 row + full round-trip
    const getRes = await groupsApi.onRequestGet(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/groups?userId=u-alice',
        env: { DB: db },
      })
    );
    const getData = (await getRes.json()) as {
      transactions: Array<{
        id: string;
        clientId?: string;
        payers: Array<{ memberId: string; amount: number }>;
        itemizedData?: { items: unknown[]; adjustmentValue: number };
      }>;
    };
    assert.equal(getData.transactions.length, 1);
    assert.equal(getData.transactions[0].clientId, clientUuid);
    assert.equal(getData.transactions[0].payers.length, 2);
    assert.equal(getData.transactions[0].itemizedData?.items.length, 2);
    assert.equal(getData.transactions[0].itemizedData?.adjustmentValue, 10);

    // Posting to a deleted / non-existent group returns clean 404 for offline queue
    const missingGroupRes = await expensesApi.onRequestPost(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/groups/g-does-not-exist/expenses',
        method: 'POST',
        env: { DB: db },
        params: { id: 'g-does-not-exist' },
        body: {
          transaction: {
            ...txPayload.transaction,
            id: 'tx-orphan',
            clientId: '550e8400-e29b-41d4-a716-446655449999',
          },
        },
      })
    );
    assert.equal(missingGroupRes.status, 404);

    // PUT expense rejects invalid amount (400) and nonexistent group (404)
    const badPutRes = await expensesApi.onRequestPut(
      createPagesContext({
        url: `https://hamhesab.pages.dev/api/groups/${groupId}/expenses`,
        method: 'PUT',
        env: { DB: db },
        params: { id: groupId },
        body: {
          transaction: { ...txPayload.transaction, amount: 0 },
        },
      })
    );
    assert.equal(badPutRes.status, 400);

    const missingPutRes = await expensesApi.onRequestPut(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/groups/g-nope/expenses',
        method: 'PUT',
        env: { DB: db },
        params: { id: 'g-nope' },
        body: { transaction: txPayload.transaction },
      })
    );
    assert.equal(missingPutRes.status, 404);

    // Valid PUT updates title & amount cleanly, and DELETE removes expense + splits
    const goodPutRes = await expensesApi.onRequestPut(
      createPagesContext({
        url: `https://hamhesab.pages.dev/api/groups/${groupId}/expenses`,
        method: 'PUT',
        env: { DB: db },
        params: { id: groupId },
        body: {
          transaction: {
            ...txPayload.transaction,
            title: 'رستوران شب اول (ویرایش)',
          },
        },
      })
    );
    assert.equal(goodPutRes.status, 200);

    const delTxRes = await expensesApi.onRequestDelete(
      createPagesContext({
        url: `https://hamhesab.pages.dev/api/groups/${groupId}/expenses?transactionId=tx-receipt-1`,
        method: 'DELETE',
        env: { DB: db },
        params: { id: groupId },
      })
    );
    assert.equal(delTxRes.status, 200);

    const remainingSplits = db.sqlite
      .prepare('SELECT COUNT(*) as c FROM expense_splits WHERE expense_id = ?')
      .get('tx-receipt-1') as { c: number };
    assert.equal(remainingSplits.c, 0);
  });
});

describe('API Integration — Cross-Device Auth (PBKDF2 Credentials & Single-Use Link Codes)', () => {
  it('registers credentials, prevents duplicate identifier takeover, logs in case-insensitively, and enforces single-use & non-expired link codes', async () => {
    const user = {
      userId: 'u-targol',
      displayName: 'ترگل مسعود',
      tag: '7777',
      avatarColor: '#0d9488',
      createdAt: '2026-04-01T10:00:00.000Z',
    };

    // Set credentials
    const setRes = await credentialsApi.onRequestPost(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/auth/credentials',
        method: 'POST',
        env: { DB: db },
        body: {
          user,
          identifier: 'Targol@Example.com',
          password: 'StrongPassword123',
        },
      })
    );
    assert.equal(setRes.status, 200);

    // Updating existing credentials WITHOUT currentPassword must be rejected (401/403)
    const updateWithoutCurrent = await credentialsApi.onRequestPost(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/auth/credentials',
        method: 'POST',
        env: { DB: db },
        body: {
          user,
          identifier: 'targol@example.com',
          password: 'NewPassword456',
        },
      })
    );
    assert.ok(updateWithoutCurrent.status === 401 || updateWithoutCurrent.status === 403);

    // Another user cannot steal the same identifier
    const hijackRes = await credentialsApi.onRequestPost(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/auth/credentials',
        method: 'POST',
        env: { DB: db },
        body: {
          user: { ...user, userId: 'u-attacker', displayName: 'مهاجم' },
          identifier: 'targol@example.com',
          password: 'AnotherPassword123',
        },
      })
    );
    assert.equal(hijackRes.status, 409);

    // Wrong password -> 401
    const badLogin = await loginApi.onRequestPost(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/auth/login',
        method: 'POST',
        env: { DB: db },
        body: {
          identifier: 'targol@example.com',
          password: 'WrongPassword999',
        },
      })
    );
    assert.equal(badLogin.status, 401);

    // Correct password (case-insensitive identifier) -> 200 + full profile
    const goodLogin = await loginApi.onRequestPost(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/auth/login',
        method: 'POST',
        env: { DB: db },
        body: {
          identifier: '  TARGOL@EXAMPLE.COM ',
          password: 'StrongPassword123',
        },
      })
    );
    assert.equal(goodLogin.status, 200);
    const loginJson = (await goodLogin.json()) as {
      ok: boolean;
      user: { userId: string; displayName: string };
    };
    assert.equal(loginJson.user.userId, 'u-targol');
    assert.equal(loginJson.user.displayName, 'ترگل مسعود');

    // Generate single-use device link code
    const linkRes = await linkCodeApi.onRequestPost(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/auth/link-code',
        method: 'POST',
        env: { DB: db },
        body: { user },
      })
    );
    assert.equal(linkRes.status, 200);
    const linkJson = (await linkRes.json()) as { ok: boolean; code: string };
    assert.match(linkJson.code, /^[A-Z0-9]{4}-[A-Z0-9]{4}$/);

    // First redemption succeeds
    const redeem1 = await redeemLinkApi.onRequestPost(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/auth/redeem-link',
        method: 'POST',
        env: { DB: db },
        body: { code: linkJson.code.toLowerCase().replace('-', '') },
      })
    );
    assert.equal(redeem1.status, 200);
    const redeem1Json = (await redeem1.json()) as {
      ok: boolean;
      user: { userId: string };
    };
    assert.equal(redeem1Json.user.userId, 'u-targol');

    // Replay of the exact same code MUST fail with 401!
    const redeemReplay = await redeemLinkApi.onRequestPost(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/auth/redeem-link',
        method: 'POST',
        env: { DB: db },
        body: { code: linkJson.code },
      })
    );
    assert.equal(redeemReplay.status, 401);

    // Expired link code MUST fail with 401!
    const linkRes2 = await linkCodeApi.onRequestPost(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/auth/link-code',
        method: 'POST',
        env: { DB: db },
        body: { user },
      })
    );
    const linkJson2 = (await linkRes2.json()) as { code: string };
    db.sqlite
      .prepare(`UPDATE device_link_codes SET expires_at = '2020-01-01T00:00:00.000Z'`)
      .run();
    const expiredRedeem = await redeemLinkApi.onRequestPost(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/auth/redeem-link',
        method: 'POST',
        env: { DB: db },
        body: { code: linkJson2.code },
      })
    );
    assert.equal(expiredRedeem.status, 401);
  });
});

describe('API Integration — Admin Security & Full Database Reset', () => {
  it('protects stats & reset-db with constant-time ADMIN_PASSWORD, validates confirm phrase, and resets DB cleanly with new dbEpoch', async () => {
    await seedBasicGroup();

    // Missing ADMIN_PASSWORD env -> 401
    const noEnvRes = await adminStatsApi.onRequestGet(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/admin/stats',
        env: { DB: db },
        headers: { 'X-Admin-Password': 'secret' },
      })
    );
    assert.equal(noEnvRes.status, 401);

    // Wrong password -> 401
    const wrongPassRes = await adminStatsApi.onRequestGet(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/admin/stats',
        env: { DB: db, ADMIN_PASSWORD: 'super-secret-password' },
        headers: { 'X-Admin-Password': 'wrong-password' },
      })
    );
    assert.equal(wrongPassRes.status, 401);

    // Correct password -> 200 with accurate group count = 1
    const statsRes = await adminStatsApi.onRequestGet(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/admin/stats',
        env: { DB: db, ADMIN_PASSWORD: 'super-secret-password' },
        headers: { 'X-Admin-Password': 'super-secret-password' },
      })
    );
    assert.equal(statsRes.status, 200);
    const statsJson = (await statsRes.json()) as { groups: { total: number } };
    assert.equal(statsJson.groups.total, 1);

    // Reset with wrong confirm string -> 400
    const badConfirmRes = await adminResetApi.onRequestPost(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/admin/reset-db',
        method: 'POST',
        env: { DB: db, ADMIN_PASSWORD: 'super-secret-password' },
        headers: { 'X-Admin-Password': 'super-secret-password' },
        body: { confirm: 'WRONG' },
      })
    );
    assert.equal(badConfirmRes.status, 400);

    // Valid reset -> 200, wipes all tables, recreates schema, updates dbEpoch
    const resetRes = await adminResetApi.onRequestPost(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/admin/reset-db',
        method: 'POST',
        env: { DB: db, ADMIN_PASSWORD: 'super-secret-password' },
        headers: { 'X-Admin-Password': 'super-secret-password' },
        body: { confirm: 'RESET_ALL_DATA' },
      })
    );
    assert.equal(resetRes.status, 200);
    const resetJson = (await resetRes.json()) as { ok: boolean; dbEpoch: string };
    assert.equal(resetJson.ok, true);
    assert.ok(resetJson.dbEpoch.length > 0);

    // Verify GET /api/groups?meta=epoch returns the exact new epoch
    const epochRes = await groupsApi.onRequestGet(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/groups?meta=epoch',
        env: { DB: db },
      })
    );
    const epochJson = (await epochRes.json()) as { dbEpoch: string };
    assert.equal(epochJson.dbEpoch, resetJson.dbEpoch);

    // Verify stats now reports 0 groups
    const afterStatsRes = await adminStatsApi.onRequestGet(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/admin/stats',
        env: { DB: db, ADMIN_PASSWORD: 'super-secret-password' },
        headers: { 'X-Admin-Password': 'super-secret-password' },
      })
    );
    const afterStatsJson = (await afterStatsRes.json()) as { groups: { total: number } };
    assert.equal(afterStatsJson.groups.total, 0);
  });
});

describe('API Integration — Password Recovery Codes & Admin Temporary Password Reset', () => {
  it('migrates legacy user_credentials tables missing recovery columns without losing credentials', async () => {
    db.exec(`
      CREATE TABLE user_credentials (
        user_id TEXT PRIMARY KEY,
        identifier TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        password_salt TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      INSERT INTO user_credentials VALUES ('u-old', 'old@example.com', 'deadbeef', '00112233', '2025-01-01T00:00:00.000Z');
    `);

    resetD1SchemaCache();
    await ensureD1Schema(db);

    const cols = db.sqlite
      .prepare('PRAGMA table_info(user_credentials)')
      .all() as Array<{ name: string }>;
    const colNames = new Set(cols.map((c) => c.name));
    assert.equal(colNames.has('recovery_code_hash'), true);
    assert.equal(colNames.has('recovery_code_salt'), true);
    assert.equal(colNames.has('must_change_password'), true);

    const row = db.sqlite
      .prepare('SELECT identifier, must_change_password FROM user_credentials WHERE user_id = ?')
      .get('u-old') as { identifier: string; must_change_password: number };
    assert.equal(row.identifier, 'old@example.com');
    assert.equal(row.must_change_password, 0);
  });

  it('issues single-use salted PBKDF2 recovery codes, rotates on reset, and blocks replay', async () => {
    const user = {
      userId: 'u-recovery-1',
      displayName: 'مسعود',
      tag: '4242',
      avatarColor: '#0d9488',
      createdAt: '2026-04-01T10:00:00.000Z',
    };

    const setRes = await credentialsApi.onRequestPost(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/auth/credentials',
        method: 'POST',
        env: { DB: db },
        body: {
          user,
          identifier: 'masoud@example.com',
          password: 'InitialPassword1',
        },
      })
    );
    assert.equal(setRes.status, 200);
    const setJson = (await setRes.json()) as {
      ok: boolean;
      loginIdentifier: string;
      recoveryCode: string;
      mustChangePassword: boolean;
    };
    assert.equal(setJson.ok, true);
    assert.equal(setJson.mustChangePassword, false);
    assert.match(setJson.recoveryCode, /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);

    // Ensure plaintext recovery code is NEVER stored in D1
    const rawRow = db.sqlite
      .prepare('SELECT recovery_code_hash, recovery_code_salt FROM user_credentials WHERE user_id = ?')
      .get(user.userId) as { recovery_code_hash: string; recovery_code_salt: string };
    assert.ok(rawRow.recovery_code_hash && rawRow.recovery_code_hash.length === 64);
    assert.notEqual(rawRow.recovery_code_hash, setJson.recoveryCode);
    assert.notEqual(rawRow.recovery_code_hash, setJson.recoveryCode.replace(/-/g, ''));

    // Wrong recovery code -> 401
    const wrongCodeRes = await resetPasswordApi.onRequestPost(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/auth/reset-password',
        method: 'POST',
        env: { DB: db },
        body: {
          identifier: 'masoud@example.com',
          recoveryCode: 'AAAA-BBBB-CCCC',
          newPassword: 'ResetPassword2',
        },
      })
    );
    assert.equal(wrongCodeRes.status, 401);

    // Unknown identifier -> 401 (generic timing-safe rejection)
    const unknownIdRes = await resetPasswordApi.onRequestPost(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/auth/reset-password',
        method: 'POST',
        env: { DB: db },
        body: {
          identifier: 'nobody@example.com',
          recoveryCode: setJson.recoveryCode,
          newPassword: 'ResetPassword2',
        },
      })
    );
    assert.equal(unknownIdRes.status, 401);

    // Valid recovery code (case & hyphen insensitive) resets password and rotates code
    const resetRes = await resetPasswordApi.onRequestPost(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/auth/reset-password',
        method: 'POST',
        env: { DB: db },
        body: {
          identifier: 'MASOUD@EXAMPLE.COM',
          recoveryCode: setJson.recoveryCode.toLowerCase().replace(/-/g, ''),
          newPassword: 'ResetPassword2',
        },
      })
    );
    assert.equal(resetRes.status, 200);
    const resetJson = (await resetRes.json()) as {
      ok: boolean;
      recoveryCode: string;
      user: { userId: string; mustChangePassword: boolean };
    };
    assert.equal(resetJson.ok, true);
    assert.equal(resetJson.user.userId, user.userId);
    assert.equal(resetJson.user.mustChangePassword, false);
    assert.match(resetJson.recoveryCode, /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    assert.notEqual(resetJson.recoveryCode, setJson.recoveryCode);

    // Replaying the used recovery code MUST fail (401)
    const replayRes = await resetPasswordApi.onRequestPost(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/auth/reset-password',
        method: 'POST',
        env: { DB: db },
        body: {
          identifier: 'masoud@example.com',
          recoveryCode: setJson.recoveryCode,
          newPassword: 'AnotherPassword3',
        },
      })
    );
    assert.equal(replayRes.status, 401);

    // Old password fails, new password succeeds
    const oldLoginRes = await loginApi.onRequestPost(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/auth/login',
        method: 'POST',
        env: { DB: db },
        body: { identifier: 'masoud@example.com', password: 'InitialPassword1' },
      })
    );
    assert.equal(oldLoginRes.status, 401);

    const newLoginRes = await loginApi.onRequestPost(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/auth/login',
        method: 'POST',
        env: { DB: db },
        body: { identifier: 'masoud@example.com', password: 'ResetPassword2' },
      })
    );
    assert.equal(newLoginRes.status, 200);
  });

  it('supports admin-issued temporary passwords with forced password change on first login', async () => {
    const user = {
      userId: 'u-admin-reset-1',
      displayName: 'سارا',
      tag: '5151',
      avatarColor: '#2563eb',
      createdAt: '2026-04-01T10:00:00.000Z',
    };

    const setRes = await credentialsApi.onRequestPost(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/auth/credentials',
        method: 'POST',
        env: { DB: db },
        body: {
          user,
          identifier: '09123456789',
          password: 'OldUserPass99',
        },
      })
    );
    assert.equal(setRes.status, 200);

    // Unauthorized admin call -> 401
    const unauthRes = await adminResetUserPasswordApi.onRequestPost(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/admin/reset-user-password',
        method: 'POST',
        env: { DB: db, ADMIN_PASSWORD: 'admin-master-secret' },
        headers: { 'X-Admin-Password': 'wrong' },
        body: { identifier: '09123456789' },
      })
    );
    assert.equal(unauthRes.status, 401);

    // Nonexistent identifier -> 404
    const notFoundRes = await adminResetUserPasswordApi.onRequestPost(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/admin/reset-user-password',
        method: 'POST',
        env: { DB: db, ADMIN_PASSWORD: 'admin-master-secret' },
        headers: { 'X-Admin-Password': 'admin-master-secret' },
        body: { identifier: '09999999999' },
      })
    );
    assert.equal(notFoundRes.status, 404);

    // Valid admin temporary password issuance (also normalizes Persian digits!)
    const tempRes = await adminResetUserPasswordApi.onRequestPost(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/admin/reset-user-password',
        method: 'POST',
        env: { DB: db, ADMIN_PASSWORD: 'admin-master-secret' },
        headers: { 'X-Admin-Password': 'admin-master-secret' },
        body: { identifier: '۰۹۱۲۳۴۵۶۷۸۹' },
      })
    );
    assert.equal(tempRes.status, 200);
    const tempJson = (await tempRes.json()) as {
      ok: boolean;
      identifier: string;
      temporaryPassword: string;
    };
    assert.equal(tempJson.ok, true);
    assert.equal(tempJson.identifier, '09123456789');
    assert.match(tempJson.temporaryPassword, /^[A-Z0-9]{5}-[A-Z0-9]{5}$/);

    // Old password no longer works
    const oldLogin = await loginApi.onRequestPost(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/auth/login',
        method: 'POST',
        env: { DB: db },
        body: { identifier: '09123456789', password: 'OldUserPass99' },
      })
    );
    assert.equal(oldLogin.status, 401);

    // Login with temporary password succeeds AND sets mustChangePassword = true
    const tempLogin = await loginApi.onRequestPost(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/auth/login',
        method: 'POST',
        env: { DB: db },
        body: {
          identifier: '09123456789',
          password: tempJson.temporaryPassword,
        },
      })
    );
    assert.equal(tempLogin.status, 200);
    const tempLoginJson = (await tempLogin.json()) as {
      ok: boolean;
      user: { userId: string; mustChangePassword: boolean };
    };
    assert.equal(tempLoginJson.user.userId, user.userId);
    assert.equal(tempLoginJson.user.mustChangePassword, true);

    // GET /api/users also reports mustChangePassword = true (prevents reload bypass)
    const userGetBefore = await usersApi.onRequestGet(
      createPagesContext({
        url: `https://hamhesab.pages.dev/api/users?userId=${user.userId}`,
        env: { DB: db },
      })
    );
    const userGetBeforeJson = (await userGetBefore.json()) as {
      user: { mustChangePassword: boolean };
    };
    assert.equal(userGetBeforeJson.user.mustChangePassword, true);

    // Reusing the exact same temporary password as new password is rejected (400)
    const samePassRes = await credentialsApi.onRequestPost(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/auth/credentials',
        method: 'POST',
        env: { DB: db },
        body: {
          user,
          identifier: '09123456789',
          currentPassword: tempJson.temporaryPassword,
          password: tempJson.temporaryPassword,
        },
      })
    );
    assert.equal(samePassRes.status, 400);

    // Setting a new permanent password clears mustChangePassword and issues a fresh recovery code
    const changeRes = await credentialsApi.onRequestPost(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/auth/credentials',
        method: 'POST',
        env: { DB: db },
        body: {
          user,
          identifier: '09123456789',
          currentPassword: tempJson.temporaryPassword,
          password: 'FreshPermanentPass2026',
        },
      })
    );
    assert.equal(changeRes.status, 200);
    const changeJson = (await changeRes.json()) as {
      ok: boolean;
      mustChangePassword: boolean;
      recoveryCode: string;
    };
    assert.equal(changeJson.ok, true);
    assert.equal(changeJson.mustChangePassword, false);
    assert.match(changeJson.recoveryCode, /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);

    // Subsequent login & GET /api/users return mustChangePassword = false
    const finalLogin = await loginApi.onRequestPost(
      createPagesContext({
        url: 'https://hamhesab.pages.dev/api/auth/login',
        method: 'POST',
        env: { DB: db },
        body: {
          identifier: '09123456789',
          password: 'FreshPermanentPass2026',
        },
      })
    );
    assert.equal(finalLogin.status, 200);
    const finalLoginJson = (await finalLogin.json()) as {
      user: { mustChangePassword: boolean };
    };
    assert.equal(finalLoginJson.user.mustChangePassword, false);

    const userGetAfter = await usersApi.onRequestGet(
      createPagesContext({
        url: `https://hamhesab.pages.dev/api/users?userId=${user.userId}`,
        env: { DB: db },
      })
    );
    const userGetAfterJson = (await userGetAfter.json()) as {
      user: { mustChangePassword: boolean };
    };
    assert.equal(userGetAfterJson.user.mustChangePassword, false);
  });
});
