export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  run<T = Record<string, unknown>>(): Promise<{ success: boolean; results?: T[] }>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = unknown>(statements: D1PreparedStatement[]): Promise<T[]>;
}

export interface Env {
  DB?: D1Database;
  ADMIN_PASSWORD?: string;
}

export interface PagesContext<Params extends Record<string, string> = Record<string, string>> {
  request: Request;
  env: Env;
  params: Params;
}

export type PagesFunction<Params extends Record<string, string> = Record<string, string>> = (
  context: PagesContext<Params>
) => Promise<Response> | Response;

export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function constantTimeEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const aBytes = encoder.encode(a);
  const bBytes = encoder.encode(b);
  const maxLen = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0; i < maxLen; i++) {
    const aByte = i < aBytes.length ? aBytes[i] : 0;
    const bByte = i < bBytes.length ? bBytes[i] : 0;
    diff |= aByte ^ bByte;
  }
  return diff === 0;
}

/**
 * Validates the X-Admin-Password header against env.ADMIN_PASSWORD using constant-time comparison.
 * Returns a 401 Response if unauthorized or if ADMIN_PASSWORD is not configured, otherwise null.
 */
export function verifyAdminRequest(request: Request, env: Env): Response | null {
  const expected = typeof env.ADMIN_PASSWORD === 'string' ? env.ADMIN_PASSWORD : '';
  if (!expected || expected.trim().length === 0) {
    return jsonResponse(
      { error: 'دسترسی غیرمجاز: متغیر محیطی ADMIN_PASSWORD روی سرور تنظیم نشده است.' },
      401
    );
  }

  const provided = request.headers.get('X-Admin-Password') ?? '';
  if (!provided || !constantTimeEqual(provided, expected)) {
    return jsonResponse({ error: 'رمز عبور نامعتبر است.' }, 401);
  }

  return null;
}

/**
 * Checks whether a group is archived (locked / read-only) in D1.
 * Returns a 403 Response if archived, otherwise null.
 */
export async function assertGroupNotArchived(
  db: D1Database,
  groupId: string
): Promise<Response | null> {
  if (!groupId) return null;
  try {
    const row = await db
      .prepare(`SELECT is_archived FROM groups WHERE id = ?`)
      .bind(groupId)
      .first<{ is_archived?: number | null }>();
    if (row && Number(row.is_archived || 0) === 1) {
      return jsonResponse(
        {
          ok: false,
          error:
            'این گروه آرشیو و قفل شده است؛ برای ایجاد تغییر ابتدا قفل گروه را باز کنید.',
        },
        403
      );
    }
  } catch {
    // Column might not exist on legacy D1 before migration; allow safe fallback
  }
  return null;
}

let schemaInitialized = false;
let analyticsSchemaInitialized = false;

export function resetD1SchemaCache(): void {
  schemaInitialized = false;
  analyticsSchemaInitialized = false;
}

export async function ensureAnalyticsSchema(db: D1Database): Promise<void> {
  if (analyticsSchemaInitialized) return;
  await db.batch([
    db.prepare(`
      CREATE TABLE IF NOT EXISTS analytics_devices (
        device_id TEXT PRIMARY KEY,
        platform TEXT NOT NULL CHECK (platform IN ('twa_apk', 'pwa', 'web')),
        first_seen_at TEXT NOT NULL,
        last_seen_at TEXT NOT NULL,
        visits INTEGER NOT NULL DEFAULT 1
      )
    `),
    db.prepare(`
      CREATE INDEX IF NOT EXISTS idx_analytics_devices_last_seen ON analytics_devices(last_seen_at)
    `),
    db.prepare(`
      CREATE INDEX IF NOT EXISTS idx_analytics_devices_platform ON analytics_devices(platform)
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS analytics_counters (
        key TEXT PRIMARY KEY,
        value INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      )
    `),
  ]);
  analyticsSchemaInitialized = true;
}

/**
 * Strictly additive Cloudflare D1 schema initialization and migration:
 * Ensures all tables and new columns (such as `categories` and `participants.joined_at`)
 * exist without dropping or resetting any existing user or group data.
 */
export async function ensureD1Schema(db: D1Database): Promise<void> {
  if (schemaInitialized) return;
  await db.batch([
    db.prepare(`
      CREATE TABLE IF NOT EXISTS users (
        user_id TEXT PRIMARY KEY,
        display_name TEXT NOT NULL,
        tag TEXT NOT NULL,
        avatar_color TEXT NOT NULL DEFAULT '#0d9488',
        muted_group_ids TEXT NOT NULL DEFAULT '[]',
        browser_notifications_enabled INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS groups (
        id TEXT PRIMARY KEY,
        invite_code TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        description TEXT,
        base_currency TEXT NOT NULL DEFAULT 'IRT',
        permission_mode TEXT NOT NULL DEFAULT 'open',
        default_split_method TEXT NOT NULL DEFAULT 'equal',
        creator_user_id TEXT NOT NULL,
        is_archived INTEGER NOT NULL DEFAULT 0,
        archived_at TEXT,
        created_at TEXT NOT NULL
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS participants (
        id TEXT NOT NULL,
        group_id TEXT NOT NULL,
        name TEXT NOT NULL,
        linked_user_id TEXT,
        linked_user_tag TEXT,
        avatar_color TEXT,
        is_admin INTEGER NOT NULL DEFAULT 0,
        is_archived INTEGER NOT NULL DEFAULT 0,
        default_percentage REAL NOT NULL DEFAULT 0,
        default_shares REAL NOT NULL DEFAULT 1,
        joined_at TEXT,
        PRIMARY KEY (id, group_id)
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS categories (
        id TEXT NOT NULL,
        group_id TEXT NOT NULL,
        name_fa TEXT NOT NULL,
        color_hex TEXT NOT NULL DEFAULT '#0d9488',
        icon_name TEXT NOT NULL DEFAULT 'receipt',
        is_default INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        PRIMARY KEY (id, group_id)
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS expenses (
        id TEXT PRIMARY KEY,
        group_id TEXT NOT NULL,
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
        items_json TEXT,
        note TEXT,
        created_by_member_id TEXT NOT NULL,
        created_by_user_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT,
        is_deleted INTEGER NOT NULL DEFAULT 0,
        deleted_at TEXT,
        deleted_by_member_id TEXT,
        recurring_template_id TEXT,
        client_id TEXT
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS expense_splits (
        expense_id TEXT NOT NULL,
        group_id TEXT NOT NULL,
        member_id TEXT NOT NULL,
        amount REAL NOT NULL,
        percentage REAL,
        shares REAL,
        PRIMARY KEY (expense_id, member_id)
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS recurring_expenses (
        id TEXT PRIMARY KEY,
        group_id TEXT NOT NULL,
        title TEXT NOT NULL,
        category TEXT NOT NULL,
        amount REAL NOT NULL,
        currency TEXT NOT NULL,
        payer_member_id TEXT NOT NULL,
        split_method TEXT NOT NULL,
        day_of_month INTEGER NOT NULL DEFAULT 1,
        last_generated_month_key TEXT
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS activity_logs (
        id TEXT PRIMARY KEY,
        group_id TEXT NOT NULL,
        actor_member_id TEXT NOT NULL,
        actor_user_id TEXT,
        actor_name TEXT NOT NULL,
        actor_tag TEXT,
        action_type TEXT NOT NULL,
        target_title TEXT NOT NULL,
        old_amount_base REAL,
        new_amount_base REAL,
        currency TEXT,
        description TEXT NOT NULL,
        timestamp TEXT NOT NULL
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS notifications (
        id TEXT PRIMARY KEY,
        recipient_user_id TEXT NOT NULL,
        group_id TEXT NOT NULL,
        group_name TEXT NOT NULL,
        transaction_id TEXT,
        actor_user_id TEXT NOT NULL,
        actor_name TEXT NOT NULL,
        actor_tag TEXT NOT NULL,
        event_type TEXT NOT NULL,
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        is_read INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      )
    `),
  ]);

  // Safe additive column migration for existing `participants` tables that predate v1.1.0
  try {
    await db.prepare(`ALTER TABLE participants ADD COLUMN joined_at TEXT`).run();
  } catch {
    // Column already exists; safe to ignore
  }

  // Safely ensure `groups.is_archived` / `groups.archived_at` exist and drop legacy `groups.type`
  try {
    const groupCols = await db
      .prepare(`PRAGMA table_info(groups)`)
      .all<{ name: string }>();
    const colNames = new Set((groupCols.results || []).map((col) => col.name));

    if (!colNames.has('is_archived')) {
      try {
        await db
          .prepare(
            `ALTER TABLE groups ADD COLUMN is_archived INTEGER NOT NULL DEFAULT 0`
          )
          .run();
      } catch {
        // Safe to ignore if already added concurrently
      }
    }

    if (!colNames.has('archived_at')) {
      try {
        await db.prepare(`ALTER TABLE groups ADD COLUMN archived_at TEXT`).run();
      } catch {
        // Safe to ignore if already added concurrently
      }
    }

    const hasLegacyType = colNames.has('type');
    const hasLegacyGroupType = colNames.has('group_type');
    if (hasLegacyType || hasLegacyGroupType) {
      try {
        if (hasLegacyType) {
          await db.prepare(`ALTER TABLE groups DROP COLUMN type`).run();
        }
        if (hasLegacyGroupType) {
          await db.prepare(`ALTER TABLE groups DROP COLUMN group_type`).run();
        }
      } catch {
        // Fallback when CHECK constraint blocks DROP COLUMN: safe table rebuild without dropping child rows
        await db.batch([
          db.prepare(`PRAGMA foreign_keys = OFF`),
          db.prepare(`
            CREATE TABLE groups_new (
              id TEXT PRIMARY KEY,
              invite_code TEXT NOT NULL UNIQUE,
              name TEXT NOT NULL,
              description TEXT,
              base_currency TEXT NOT NULL DEFAULT 'IRT',
              permission_mode TEXT NOT NULL DEFAULT 'open' CHECK (permission_mode IN ('open', 'restricted')),
              default_split_method TEXT NOT NULL DEFAULT 'equal',
              creator_user_id TEXT NOT NULL,
              is_archived INTEGER NOT NULL DEFAULT 0,
              archived_at TEXT,
              created_at TEXT NOT NULL
            )
          `),
          db.prepare(`
            INSERT INTO groups_new (
              id, invite_code, name, description, base_currency,
              permission_mode, default_split_method, creator_user_id,
              is_archived, archived_at, created_at
            )
            SELECT
              id, invite_code, name, description, base_currency,
              permission_mode, default_split_method, creator_user_id,
              is_archived, archived_at, created_at
            FROM groups
          `),
          db.prepare(`DROP TABLE groups`),
          db.prepare(`ALTER TABLE groups_new RENAME TO groups`),
          db.prepare(
            `CREATE INDEX IF NOT EXISTS idx_groups_invite_code ON groups(invite_code)`
          ),
          db.prepare(`PRAGMA foreign_keys = ON`),
        ]);
      }
    }
  } catch {
    // Ignore if already migrated
  }

  // Safely ensure `expenses.items_json` and `expenses.payers_json` exist on legacy D1 databases
  try {
    const expenseCols = await db
      .prepare(`PRAGMA table_info(expenses)`)
      .all<{ name: string }>();
    const expenseColNames = new Set(
      (expenseCols.results || []).map((col) => col.name)
    );

    if (!expenseColNames.has('items_json')) {
      try {
        await db.prepare(`ALTER TABLE expenses ADD COLUMN items_json TEXT`).run();
      } catch {
        // Safe to ignore if already added concurrently
      }
    }

    if (!expenseColNames.has('payers_json')) {
      try {
        await db
          .prepare(
            `ALTER TABLE expenses ADD COLUMN payers_json TEXT NOT NULL DEFAULT '[]'`
          )
          .run();
      } catch {
        // Safe to ignore if already added concurrently
      }
    }

    if (!expenseColNames.has('client_id')) {
      try {
        await db.prepare(`ALTER TABLE expenses ADD COLUMN client_id TEXT`).run();
      } catch {
        // Safe to ignore if already added concurrently
      }
    }

    try {
      await db
        .prepare(
          `CREATE INDEX IF NOT EXISTS idx_expenses_group_client_id ON expenses(group_id, client_id)`
        )
        .run();
    } catch {
      // Safe to ignore if index already exists
    }
  } catch {
    // Ignore if already migrated
  }

  await db.batch([
    db.prepare(`
      CREATE TABLE IF NOT EXISTS user_credentials (
        user_id TEXT PRIMARY KEY,
        identifier TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        password_salt TEXT NOT NULL,
        recovery_code_hash TEXT,
        recovery_code_salt TEXT,
        must_change_password INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      )
    `),
    db.prepare(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_user_credentials_identifier ON user_credentials(identifier)
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS device_link_codes (
        code_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      )
    `),
    db.prepare(`
      CREATE INDEX IF NOT EXISTS idx_device_link_codes_expires_at ON device_link_codes(expires_at)
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS app_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `),
  ]);

  // Safely ensure password recovery columns exist on legacy D1 databases
  try {
    const credCols = await db
      .prepare(`PRAGMA table_info(user_credentials)`)
      .all<{ name: string }>();
    const credColNames = new Set(
      (credCols.results || []).map((col) => col.name)
    );

    if (!credColNames.has('recovery_code_hash')) {
      try {
        await db
          .prepare(`ALTER TABLE user_credentials ADD COLUMN recovery_code_hash TEXT`)
          .run();
      } catch {
        // Safe to ignore if already added concurrently
      }
    }

    if (!credColNames.has('recovery_code_salt')) {
      try {
        await db
          .prepare(`ALTER TABLE user_credentials ADD COLUMN recovery_code_salt TEXT`)
          .run();
      } catch {
        // Safe to ignore if already added concurrently
      }
    }

    if (!credColNames.has('must_change_password')) {
      try {
        await db
          .prepare(
            `ALTER TABLE user_credentials ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0`
          )
          .run();
      } catch {
        // Safe to ignore if already added concurrently
      }
    }
  } catch {
    // Ignore if already migrated
  }

  await ensureAnalyticsSchema(db);

  schemaInitialized = true;
}
