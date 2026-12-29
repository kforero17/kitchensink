import { DatabaseSync } from 'node:sqlite';

import type { Database } from '@/db/database';
import { migrate } from '@/db/migrations';

export function wrap(sqlite: DatabaseSync): Database {
  return {
    execAsync: async (sql) => sqlite.exec(sql),
    runAsync: async (sql, params) => sqlite.prepare(sql).run(...params),
    getAllAsync: async <T>(sql: string, params: (string | number | null)[]) =>
      sqlite.prepare(sql).all(...params) as T[],
    getFirstAsync: async <T>(sql: string, params: (string | number | null)[]) =>
      (sqlite.prepare(sql).get(...params) as T | undefined) ?? null,
    withTransactionAsync: async (task) => {
      sqlite.exec('BEGIN');
      try {
        await task();
        sqlite.exec('COMMIT');
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

export async function openTestDatabase(): Promise<Database> {
  const db = wrap(new DatabaseSync(':memory:'));
  await migrate(db);
  return db;
}
