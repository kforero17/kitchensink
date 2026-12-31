import { NO_RULES, type DietaryCheck, type DietaryRules } from '@/domain/dietary';
import type { Database } from './database';
import { getSetting, setSetting } from './diary';

const RULES_KEY = 'dietaryRules';

export type DietaryProfile = { rules: DietaryRules; checks: DietaryCheck[] };

export async function loadDietaryProfile(db: Database): Promise<DietaryProfile> {
  return {
    rules: (await getSetting<DietaryRules>(db, RULES_KEY)) ?? NO_RULES,
    checks: await db.getAllAsync<DietaryCheck>('SELECT key, trait FROM dietary_check ORDER BY key, trait', []),
  };
}

export async function saveDietaryRules(db: Database, rules: DietaryRules): Promise<void> {
  await setSetting(db, RULES_KEY, rules);
}

export async function addDietaryChecks(db: Database, checks: readonly DietaryCheck[]): Promise<void> {
  await db.withTransactionAsync(async () => {
    for (const { key, trait } of checks) {
      await db.runAsync('INSERT OR IGNORE INTO dietary_check (key, trait) VALUES (?, ?)', [key, trait]);
    }
  });
}

export async function removeDietaryChecks(db: Database, key: string): Promise<void> {
  await db.runAsync('DELETE FROM dietary_check WHERE key = ?', [key]);
}
