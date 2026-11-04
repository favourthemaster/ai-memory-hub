import { DatabaseSync } from 'node:sqlite';
import * as fs from 'node:fs';
import * as path from 'node:path';

export function createMockR2Bucket(): R2Bucket {
  const store = new Map<string, string>();
  return {
    async put(key: string, value: unknown): Promise<unknown> {
      const text = typeof value === 'string' ? value : String(value);
      store.set(key, text);
      return { key, size: text.length };
    },
    async get(key: string): Promise<unknown> {
      const text = store.get(key);
      if (text === undefined) return null;
      return {
        key,
        size: text.length,
        async text() {
          return text;
        }
      };
    }
  } as unknown as R2Bucket;
}

export function createTestDatabase(): { db: DatabaseSync; d1: D1Database; r2: R2Bucket } {
  const db = new DatabaseSync(':memory:');
  const migration1 = fs.readFileSync(path.resolve(__dirname, '../migrations/0001_init.sql'), 'utf-8');
  db.exec(migration1);

  const migration2Path = path.resolve(__dirname, '../migrations/0002_add_blobs.sql');
  if (fs.existsSync(migration2Path)) {
    const migration2 = fs.readFileSync(migration2Path, 'utf-8');
    db.exec(migration2);
  }

  const d1 = {
    prepare(sql: string) {
      let boundParams: unknown[] = [];
      return {
        bind(...params: unknown[]) {
          boundParams = params.map(p => (p === undefined ? null : p));
          return this;
        },
        async first<T = unknown>(colName?: string): Promise<T | null> {
          const stmt = db.prepare(sql);
          const row = (stmt.get as any)(...boundParams) as Record<string, unknown> | undefined;
          if (!row) return null;
          if (colName) return row[colName] as T;
          return row as T;
        },
        async all<T = unknown>(): Promise<{ results: T[] }> {
          const stmt = db.prepare(sql);
          const rows = (stmt.all as any)(...boundParams) as T[];
          return { results: rows };
        },
        async run(): Promise<{ success: boolean }> {
          const stmt = db.prepare(sql);
          (stmt.run as any)(...boundParams);
          return { success: true };
        }
      };
    }
  } as unknown as D1Database;

  const r2 = createMockR2Bucket();

  return { db, d1, r2 };
}
