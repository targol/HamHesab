import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildPersianShareSummaryText,
  calculateGroupBalances,
  computeItemizedReceiptSplits,
  rebalanceMemberPercentages,
  simplifyGroupDebts,
} from '../src/utils/financeEngine';
import { Group, Transaction } from '../src/types';

/**
 * ============================================================================
 * HamHesab (هم‌حساب) — Living Feature Completeness & Non-Regression Guard Suite
 * ============================================================================
 * Rule:
 *   - Every delivered feature is registered here and verified on every test run.
 *   - NEVER delete or weaken an existing feature entry unless the user
 *     explicitly requests removing that feature.
 *   - Whenever a new feature is added, append a new entry to FEATURE_REGISTRY
 *     (and add corresponding behavioral tests in the domain test suites).
 *
 * Run all tests:          npm test
 * Run feature guard only: npm run test:features
 * ============================================================================
 */

const ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  const fullPath = path.resolve(ROOT, relPath);
  assert.equal(
    fs.existsSync(fullPath),
    true,
    `Required file is missing: ${relPath}`
  );
  return fs.readFileSync(fullPath, 'utf8');
}

interface FeatureCheck {
  id: string;
  name: string;
  file: string;
  requiredSnippets: string[];
}

const FEATURE_REGISTRY: FeatureCheck[] = [
  // 1. Core Groups, Invites, Archive Lock & Members
  {
    id: 'groups-and-invites',
    name: 'Group creation, invite-code join & member management',
    file: 'src/App.tsx',
    requiredSnippets: [
      'NewGroupModal',
      'JoinGroupByInviteModal',
      'MembersAndSettingsView',
      'BalancesView',
      'AnalyticsAndRecurringView',
    ],
  },
  {
    id: 'group-archive-and-categories',
    name: 'Group archive (read-only lock) & custom categories guard',
    file: 'src/components/MembersAndSettingsView.tsx',
    requiredSnippets: [
      'isArchived',
      'getGroupCategories',
      'isCategoryUsedInGroup',
      'onSaveCategory',
      'onDeleteCategory',
    ],
  },

  // 2. Expense Split Methods (including Itemized Receipt + "همه" + Tax/Discount)
  {
    id: 'all-split-methods-and-itemized',
    name: 'All 5 split methods (equal, exact, percentage, shares, itemized) + tax/discount + "همه"',
    file: 'src/components/TransactionModal.tsx',
    requiredSnippets: [
      "'equal'",
      "'exact'",
      "'percentage'",
      "'shares'",
      "'itemized'",
      'adjustmentType',
      'adjustmentMode',
      'همه',
      'PersianDatePicker',
      'CurrencySelect',
    ],
  },

  // 3. Balances, Smart Settlements, Text Share & PNG Image Export
  {
    id: 'balances-and-settlement-image-export',
    name: 'Balances view, smart debt simplification & PNG settlement card export',
    file: 'src/components/BalancesView.tsx',
    requiredSnippets: ['renderSettlementSummaryPng', 'settlements'],
  },

  // 4. Multi-Sheet RTL Persian Excel Export
  {
    id: 'excel-export',
    name: 'Multi-sheet RTL Persian Excel (.xlsx) export utility',
    file: 'src/utils/excelExport.ts',
    requiredSnippets: ['exportGroupToExcel', 'RTL: true'],
  },

  // 5. Offline-First Queue & Sync Modal
  {
    id: 'offline-sync-queue',
    name: 'Offline write queue, idempotency (clientId) & sync queue modal',
    file: 'src/App.tsx',
    requiredSnippets: [
      'OfflineSyncQueueModal',
      'offlineQueueService',
      'syncOfflineQueue',
    ],
  },

  // 6. PWA & Mobile Installation (Android PWA + iOS Safari Guide)
  {
    id: 'pwa-and-ios-install-guide',
    name: 'Android PWA install button & iOS Safari Add-to-Home-Screen guide modal',
    file: 'src/App.tsx',
    requiredSnippets: ['IOSInstallGuideModal', 'usePWAInstall'],
  },
  {
    id: 'profile-pwa-install-button',
    name: 'Install button wired inside Profile modal',
    file: 'src/components/ProfileAndOnboardingModal.tsx',
    requiredSnippets: ['PWAInstallButton'],
  },

  // 7. Cross-Device Auth, Emergency Recovery Code & Forced Password Change
  {
    id: 'cross-device-auth-and-recovery-ui',
    name: 'Cross-device login (code & password), recovery code issuance & forgot-password UI',
    file: 'src/components/ProfileAndOnboardingModal.tsx',
    requiredSnippets: [
      'createDeviceLinkCode',
      'redeemDeviceLinkCode',
      'loginWithCredentials',
      'setUserCredentials',
      'resetPasswordWithRecoveryCode',
      'issuedRecoveryCode',
      'رمز عبور را فراموش کرده‌اید؟',
    ],
  },
  {
    id: 'forced-password-change-modal',
    name: 'Mandatory ForcePasswordChangeModal wired in App.tsx',
    file: 'src/App.tsx',
    requiredSnippets: ['ForcePasswordChangeModal', 'mustChangePassword'],
  },
  {
    id: 'admin-temp-password-reset-ui',
    name: 'Admin dashboard stats, DB reset & temporary user password issuance UI',
    file: 'src/components/AdminDashboard.tsx',
    requiredSnippets: [
      '/api/admin/stats',
      '/api/admin/reset-db',
      '/api/admin/reset-user-password',
      'handleIssueTemporaryPassword',
    ],
  },
  {
    id: 'admin-route-and-sw',
    name: '/admin route & service worker registration in main.tsx',
    file: 'src/main.tsx',
    requiredSnippets: ["pathname === '/admin'", 'AdminDashboard', "'/sw.js'"],
  },

  // 8. Categorized Quick Help Modal (Globally + TransactionModal)
  {
    id: 'help-modal-categories',
    name: 'Quick Help modal with all 4 categories (groups, splits, settlements, sync)',
    file: 'src/components/HelpModal.tsx',
    requiredSnippets: [
      "id: 'groups'",
      "id: 'splits'",
      "id: 'settlements'",
      "id: 'sync'",
      'کد بازیابی اضطراری و فراموشی رمز',
    ],
  },
  {
    id: 'help-modal-global-and-contextual-triggers',
    name: 'Quick Help modal wired globally in App.tsx and contextually in TransactionModal.tsx',
    file: 'src/App.tsx',
    requiredSnippets: ['HelpModal', 'isHelpModalOpen', 'onOpenHelp'],
  },

  // 9. Notifications & Developer Credit Attribution
  {
    id: 'notifications-center',
    name: 'In-app Notification Center & polling',
    file: 'src/App.tsx',
    requiredSnippets: ['NotificationCenterPopover', 'notificationService'],
  },
  {
    id: 'developer-credit-attribution',
    name: 'Developer credit with ترگل مسعود, @targolmasoud & خانه برزک links',
    file: 'src/components/DeveloperCredit.tsx',
    requiredSnippets: [
      'ترگل مسعود',
      'https://t.me/targolmasoud',
      'https://t.me/barzokhouselodge',
      'خانه برزک',
    ],
  },
  {
    id: 'developer-credit-mounted',
    name: 'DeveloperCredit mounted in main app & profile modal',
    file: 'src/App.tsx',
    requiredSnippets: ['<DeveloperCredit'],
  },
  {
    id: 'developer-credit-mounted-profile',
    name: 'DeveloperCredit mounted inside ProfileAndOnboardingModal',
    file: 'src/components/ProfileAndOnboardingModal.tsx',
    requiredSnippets: ['<DeveloperCredit'],
  },
];

describe('Feature Completeness & Non-Regression Guard', () => {
  it('verifies every registered feature remains present and wired in the codebase', () => {
    for (const feature of FEATURE_REGISTRY) {
      const content = readProjectFile(feature.file);
      for (const snippet of feature.requiredSnippets) {
        assert.equal(
          content.includes(snippet),
          true,
          `Regression detected in [${feature.id}] (${feature.name}): expected "${snippet}" in ${feature.file}`
        );
      }
    }
  });

  it('verifies all Cloudflare Pages API endpoints export their required HTTP handlers', async () => {
    const endpointSpecs: Array<{
      modulePath: string;
      exports: string[];
    }> = [
      {
        modulePath: '../functions/api/users.ts',
        exports: ['onRequestGet', 'onRequestPost'],
      },
      {
        modulePath: '../functions/api/notifications.ts',
        exports: ['onRequestGet', 'onRequestPut'],
      },
      {
        modulePath: '../functions/api/groups/index.ts',
        exports: ['onRequestGet', 'onRequestPost', 'onRequestPut', 'onRequestDelete'],
      },
      {
        modulePath: '../functions/api/groups/[id]/expenses.ts',
        exports: ['onRequestPost', 'onRequestPut', 'onRequestDelete'],
      },
      {
        modulePath: '../functions/api/groups/[id]/join.ts',
        exports: ['onRequestPost'],
      },
      {
        modulePath: '../functions/api/groups/[id]/categories.ts',
        exports: ['onRequestPost', 'onRequestPut', 'onRequestDelete'],
      },
      {
        modulePath: '../functions/api/auth/credentials.ts',
        exports: ['onRequestPost'],
      },
      {
        modulePath: '../functions/api/auth/login.ts',
        exports: ['onRequestPost'],
      },
      {
        modulePath: '../functions/api/auth/reset-password.ts',
        exports: ['onRequestPost'],
      },
      {
        modulePath: '../functions/api/auth/link-code.ts',
        exports: ['onRequestPost'],
      },
      {
        modulePath: '../functions/api/auth/redeem-link.ts',
        exports: ['onRequestPost'],
      },
      {
        modulePath: '../functions/api/admin/stats.ts',
        exports: ['onRequestGet'],
      },
      {
        modulePath: '../functions/api/admin/reset-db.ts',
        exports: ['onRequestPost'],
      },
      {
        modulePath: '../functions/api/admin/reset-user-password.ts',
        exports: ['onRequestPost'],
      },
      {
        modulePath: '../functions/api/analytics/ping.ts',
        exports: ['onRequestPost'],
      },
      {
        modulePath: '../functions/api/analytics/download.ts',
        exports: ['onRequestPost'],
      },
    ];

    for (const spec of endpointSpecs) {
      const mod = (await import(spec.modulePath)) as Record<string, unknown>;
      for (const fnName of spec.exports) {
        assert.equal(
          typeof mod[fnName],
          'function',
          `API regression: ${spec.modulePath} must export function ${fnName}`
        );
      }
    }
  });

  it('verifies D1 schema.sql and all additive migration SQL files remain intact', () => {
    const schemaSql = readProjectFile('schema.sql');
    const expectedTables = [
      'users',
      'groups',
      'participants',
      'categories',
      'expenses',
      'expense_splits',
      'recurring_expenses',
      'activity_logs',
      'notifications',
      'analytics_devices',
      'analytics_counters',
      'user_credentials',
      'device_link_codes',
      'app_meta',
    ];
    for (const table of expectedTables) {
      assert.equal(
        schemaSql.includes(`CREATE TABLE IF NOT EXISTS ${table}`),
        true,
        `schema.sql missing table definition: ${table}`
      );
    }

    const expectedColumns = [
      'is_archived',
      'items_json',
      'client_id',
      'recovery_code_hash',
      'recovery_code_salt',
      'must_change_password',
    ];
    for (const col of expectedColumns) {
      assert.equal(
        schemaSql.includes(col),
        true,
        `schema.sql missing additive column: ${col}`
      );
    }

    const expectedMigrations = [
      'migrations/0002_drop_groups_type.sql',
      'migrations/0003_add_groups_is_archived.sql',
      'migrations/0004_add_expenses_items_json.sql',
      'migrations/0005_add_expenses_client_id.sql',
      'migrations/0006_add_password_recovery_columns.sql',
      'migrations/reset_all_tables.sql',
    ];
    for (const file of expectedMigrations) {
      const sql = readProjectFile(file);
      assert.ok(sql.trim().length > 10, `Migration file is unexpectedly empty: ${file}`);
    }
  });

  it('verifies PWA, iOS icon, and Android TWA static assets are present and valid JSON', () => {
    const requiredAssets = [
      'public/sw.js',
      'public/icon.svg',
      'public/apple-touch-icon.png',
      'public/pwa-192x192.png',
      'public/pwa-512x512.png',
      'public/pwa-maskable-512x512.png',
    ];
    for (const asset of requiredAssets) {
      assert.equal(
        fs.existsSync(path.resolve(ROOT, asset)),
        true,
        `Missing static PWA/TWA asset: ${asset}`
      );
    }

    const manifestJson = JSON.parse(readProjectFile('public/manifest.json')) as {
      name?: string;
      icons?: unknown[];
    };
    assert.ok(manifestJson.name, 'public/manifest.json must define name');
    assert.ok(
      Array.isArray(manifestJson.icons) && manifestJson.icons.length > 0,
      'public/manifest.json must include icons'
    );

    const webmanifest = JSON.parse(
      readProjectFile('public/manifest.webmanifest')
    ) as { name?: string };
    assert.ok(webmanifest.name, 'public/manifest.webmanifest must define name');

    const assetLinks = JSON.parse(
      readProjectFile('public/.well-known/assetlinks.json')
    ) as unknown[];
    assert.ok(
      Array.isArray(assetLinks) && assetLinks.length > 0,
      'public/.well-known/assetlinks.json must remain a non-empty array for Android TWA'
    );
  });

  it('runs an end-to-end financial smoke invariant across itemized split, rebalancing, balances & settlement simplification', () => {
    const members = [
      { id: 'm1', name: 'آلیس', isAdmin: true, defaultPercentage: 50, defaultShares: 1 },
      { id: 'm2', name: 'بابک', isAdmin: false, defaultPercentage: 50, defaultShares: 1 },
      { id: 'm3', name: 'سارا', isAdmin: false, defaultPercentage: 0, defaultShares: 1 },
    ];
    const rebalanced = rebalanceMemberPercentages(members, 'm3');
    const pctSum = rebalanced.reduce((acc, m) => acc + (m.defaultPercentage || 0), 0);
    assert.ok(Math.abs(pctSum - 100) < 0.01, `Rebalanced percentages must sum to 100, got ${pctSum}`);

    const itemized = computeItemizedReceiptSplits(
      {
        items: [
          { id: 'i1', title: 'سالاد مشترک (همه)', amount: 300000, consumerMemberIds: ['m1', 'm2', 'm3'] },
          { id: 'i2', title: 'کباب آلیس', amount: 400000, consumerMemberIds: ['m1'] },
          { id: 'i3', title: 'پیتزا بابک', amount: 300000, consumerMemberIds: ['m2'] },
        ],
        adjustmentType: 'tax',
        adjustmentMode: 'percent',
        adjustmentValue: 10,
      },
      rebalanced,
      'IRT'
    );
    assert.equal(itemized.isValid, true);
    assert.equal(itemized.totalAmount, 1100000);

    const group: Group = {
      id: 'g-smoke',
      inviteCode: 'HAM-SMK1',
      name: 'گروه تست سلامت',
      baseCurrency: 'IRT',
      permissionMode: 'open',
      members: rebalanced,
      defaultSplitMethod: 'equal',
      creatorUserId: 'u1',
      createdAt: '2026-04-01T10:00:00.000Z',
      activeMemberId: 'm1',
    };

    const txs: Transaction[] = [
      {
        id: 'tx-smoke-1',
        groupId: 'g-smoke',
        type: 'expense',
        title: 'رستوران',
        category: 'food',
        amount: itemized.totalAmount,
        currency: 'IRT',
        exchangeRate: 1,
        baseAmount: itemized.totalAmount,
        date: '2026-04-02',
        payers: [{ memberId: 'm1', amount: itemized.totalAmount }],
        splitMethod: 'itemized',
        splits: itemized.splits,
        createdByMemberId: 'm1',
        createdAt: '2026-04-02T12:00:00.000Z',
      },
    ];

    const { balances } = calculateGroupBalances(group, txs);
    const netSum = balances.reduce((s, b) => s + b.netBalanceBase, 0);
    assert.ok(Math.abs(netSum) < 0.01, `Zero-sum balance invariant failed: ${netSum}`);

    const settlements = simplifyGroupDebts(balances);
    assert.equal(settlements.length, 2);
    const settledTotal = settlements.reduce((s, t) => s + t.amountBase, 0);
    assert.equal(settledTotal, 550000); // m2 owes 440,000 + m3 owes 110,000 = 550,000 to m1

    const shareText = buildPersianShareSummaryText(group, balances, settlements, 'all');
    assert.ok(shareText.includes('گروه تست سلامت'));
    assert.ok(shareText.includes('آلیس'));
    assert.ok(shareText.includes('بابک'));
  });
});
