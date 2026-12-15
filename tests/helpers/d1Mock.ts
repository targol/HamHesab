import { DatabaseSync } from 'node:sqlite';
import type {
  D1Database,
  D1PreparedStatement,
  Env,
  PagesContext,
} from '../../functions/api/_types';
import { resetD1SchemaCache } from '../../functions/api/_types';

/**
 * Real in-memory SQLite adapter implementing Cloudflare D1Database interface
 * using Node 22's built-in `node:sqlite`. Executes genuine SQLite queries,
 * CHECK constraints, UNIQUE constraints, ON CONFLICT upserts, and PRAGMAs.
 */
export class InMemoryD1Database implements D1Database {
  public readonly sqlite: DatabaseSync;

  constructor() {
    this.sqlite = new DatabaseSync(':memory:');
    // Match Cloudflare D1 default behavior (foreign keys ON unless explicitly toggled)
    this.sqlite.exec('PRAGMA foreign_keys = ON;');
    resetD1SchemaCache();
  }

  prepare(query: string): D1PreparedStatement {
    return new InMemoryD1PreparedStatement(this.sqlite, query, []);
  }

  async batch<T = unknown>(statements: D1PreparedStatement[]): Promise<T[]> {
    const results: T[] = [];
    for (const stmt of statements) {
      const res = await stmt.run();
      results.push(res as unknown as T);
    }
    return results;
  }

  exec(sql: string): void {
    this.sqlite.exec(sql);
  }

  close(): void {
    this.sqlite.close();
  }
}

class InMemoryD1PreparedStatement implements D1PreparedStatement {
  private readonly sqlite: DatabaseSync;
  private readonly query: string;
  private readonly values: unknown[];

  constructor(sqlite: DatabaseSync, query: string, values: unknown[]) {
    this.sqlite = sqlite;
    this.query = query;
    this.values = values;
  }

  bind(...values: unknown[]): D1PreparedStatement {
    const normalized = values.map((v) => {
      if (v === undefined) return null;
      if (typeof v === 'boolean') return v ? 1 : 0;
      return v;
    });
    return new InMemoryD1PreparedStatement(this.sqlite, this.query, normalized);
  }

  async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
    const stmt = this.sqlite.prepare(this.query);
    const row = stmt.get(...(this.values as never[])) as
      | Record<string, unknown>
      | undefined;
    if (!row) return null;
    if (colName) {
      return (row[colName] ?? null) as T | null;
    }
    return { ...row } as T;
  }

  async all<T = Record<string, unknown>>(): Promise<{ results: T[] }> {
    const stmt = this.sqlite.prepare(this.query);
    const rows = stmt.all(...(this.values as never[])) as Record<
      string,
      unknown
    >[];
    return {
      results: rows.map((r) => ({ ...r }) as T),
    };
  }

  async run<T = Record<string, unknown>>(): Promise<{
    success: boolean;
    results?: T[];
  }> {
    const trimmed = this.query.trim().toUpperCase();
    // Statements with RETURNING or PRAGMA or SELECT should use .all(), otherwise .run()
    if (
      trimmed.startsWith('SELECT') ||
      trimmed.startsWith('PRAGMA') ||
      trimmed.includes('RETURNING')
    ) {
      const stmt = this.sqlite.prepare(this.query);
      const rows = stmt.all(...(this.values as never[])) as T[];
      return { success: true, results: rows };
    }
    const stmt = this.sqlite.prepare(this.query);
    stmt.run(...(this.values as never[]));
    return { success: true, results: [] };
  }
}

export function createPagesContext<
  Params extends Record<string, string> = Record<string, string>,
>(options: {
  url: string;
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
  env: Env;
  params?: Params;
}): PagesContext<Params> {
  const init: RequestInit = {
    method: options.method || 'GET',
    headers: {
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  };

  return {
    request: new Request(options.url, init),
    env: options.env,
    params: (options.params || {}) as Params,
  };
}

export class MemoryStorage implements Storage {
  private store = new Map<string, string>();

  get length(): number {
    return this.store.size;
  }

  clear(): void {
    this.store.clear();
  }

  getItem(key: string): string | null {
    return this.store.has(key) ? this.store.get(key)! : null;
  }

  key(index: number): string | null {
    return Array.from(this.store.keys())[index] ?? null;
  }

  removeItem(key: string): void {
    this.store.delete(key);
  }

  setItem(key: string, value: string): void {
    this.store.set(key, String(value));
  }
}
