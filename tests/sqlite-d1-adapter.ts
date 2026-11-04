import { DatabaseSync } from 'node:sqlite';
import * as fs from 'node:fs';
import * as path from 'node:path';

export function createTestDatabase(): { db: DatabaseSync; d1: D1Database } {
  const db = new DatabaseSync(':memory:');
  const migrationPath = path.resolve(__dirname, '../migrations/0001_init.sql');
  const migrationSql = fs.readFileSync(migrationPath, 'utf-8');
  db.exec(migrationSql);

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

  return { db, d1 };
}
