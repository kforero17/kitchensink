import type { Database, SqlValue } from './database';
import { SCHEMA_VERSION } from './migrations';

/** Parents come before children so that restoring satisfies foreign keys. */
const TABLES = ['food', 'food_barcode', 'log_entry', 'nutrition_target', 'weight_entry', 'setting'] as const;
const BACKUP_FORMAT = 'kitchen-backup';

type Row = Record<string, SqlValue>;
type Backup = { format: typeof BACKUP_FORMAT; schemaVersion: number; exportedAt: string; tables: Record<string, Row[]> };

export async function createBackup(db: Database): Promise<string> {
  const tables: Record<string, Row[]> = {};
  for (const table of TABLES) tables[table] = await db.getAllAsync<Row>(`SELECT * FROM ${table}`, []);
  const backup: Backup = {
    format: BACKUP_FORMAT, schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(), tables,
  };
  return JSON.stringify(backup);
}

function parseBackup(json: string): Backup {
  let value: Partial<Backup> | null;
  try {
    value = JSON.parse(json);
  } catch (cause) {
    throw new Error('This file is not a backup.', { cause });
  }
  if (value?.format !== BACKUP_FORMAT || typeof value.tables !== 'object' || value.tables === null) {
    throw new Error('This file is not a backup.');
  }
  if (typeof value.schemaVersion !== 'number' || value.schemaVersion > SCHEMA_VERSION) {
    throw new Error('This backup was made by a newer version of the app.');
  }
  const isSameVersion = value.schemaVersion === SCHEMA_VERSION;
  for (const table of TABLES) {
    if (isSameVersion && !Array.isArray(value.tables[table])) {
      throw new Error(`This backup is missing ${table}.`);
    }
  }
  return value as Backup;
}

/** Replaces everything. The transaction leaves current data intact if any row is invalid. */
export async function restoreBackup(db: Database, json: string): Promise<void> {
  const backup = parseBackup(json);
  await db.withTransactionAsync(async () => {
    for (const table of [...TABLES].reverse()) await db.execAsync(`DELETE FROM ${table}`);
    for (const table of TABLES) {
      const columns = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`, []);
      // Columns added since an older backup are left out so their defaults apply.
      for (const row of backup.tables[table] ?? []) {
        const names = columns.map((column) => column.name).filter((name) => name in row);
        await db.runAsync(
          `INSERT INTO ${table} (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`,
          names.map((name) => row[name]),
        );
      }
    }
  });
}
