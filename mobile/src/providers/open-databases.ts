import { importDatabaseFromAssetAsync, openDatabaseAsync } from 'expo-sqlite';

import type { Database } from '@/db/database';
import { migrate } from '@/db/migrations';

/** Raise the number whenever usda.db is rebuilt; an existing copy on the phone is never overwritten. */
const USDA_DATABASE = 'usda-1.db';

export type Databases = { db: Database; usda: Database };

export async function openDatabases(): Promise<Databases> {
  const db = await openDatabaseAsync('kitchen.db');
  await migrate(db);
  await importDatabaseFromAssetAsync(USDA_DATABASE, { assetId: require('../../assets/data/usda.db') });
  const usda = await openDatabaseAsync(USDA_DATABASE);
  await usda.execAsync('PRAGMA query_only = ON');
  return { db, usda };
}
