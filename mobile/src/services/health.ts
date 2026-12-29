import {
  deleteObjects, isHealthDataAvailable, queryQuantitySamples, requestAuthorization, saveQuantitySample,
} from '@kingstinct/react-native-healthkit';

import type { Database } from '@/db/database';
import { getSetting, listDay, saveWeight, setSetting } from '@/db/diary';
import { addDays, fromLocalDate, toLocalDate, type LocalDate } from '@/domain/dates';
import { sumNutrients } from '@/domain/nutrients';

const ENABLED_KEY = 'healthEnabled';
const WEIGHT_TYPE = 'HKQuantityTypeIdentifierBodyMass';
const WEIGHT_IMPORT_DAYS = 365;

const DIETARY_TYPES = [
  { key: 'kcal', type: 'HKQuantityTypeIdentifierDietaryEnergyConsumed', unit: 'kcal' },
  { key: 'protein', type: 'HKQuantityTypeIdentifierDietaryProtein', unit: 'g' },
  { key: 'carbs', type: 'HKQuantityTypeIdentifierDietaryCarbohydrates', unit: 'g' },
  { key: 'fat', type: 'HKQuantityTypeIdentifierDietaryFatTotal', unit: 'g' },
  { key: 'fiber', type: 'HKQuantityTypeIdentifierDietaryFiber', unit: 'g' },
] as const;

export const isHealthAvailable = () => isHealthDataAvailable();
export const isHealthEnabled = async (db: Database) => (await getSetting<boolean>(db, ENABLED_KEY)) ?? false;

export async function enableHealth(db: Database): Promise<void> {
  await requestAuthorization({ toRead: [WEIGHT_TYPE], toShare: DIETARY_TYPES.map(({ type }) => type) });
  await setSetting(db, ENABLED_KEY, true);
  await importWeights(db);
}

export async function disableHealth(db: Database): Promise<void> {
  await setSetting(db, ENABLED_KEY, false);
}

export async function importWeights(db: Database): Promise<void> {
  if (!(await isHealthEnabled(db))) return;
  const today = toLocalDate(new Date());
  const samples = await queryQuantitySamples(WEIGHT_TYPE, {
    unit: 'kg', limit: 0, ascending: true,
    filter: { date: { startDate: fromLocalDate(addDays(today, -WEIGHT_IMPORT_DAYS)), endDate: new Date() } },
  });
  for (const sample of samples) {
    await saveWeight(db, { localDate: toLocalDate(sample.startDate), weightKg: sample.quantity, source: 'health' });
  }
}

let pendingSync: Promise<void> = Promise.resolve();

/** Rewrites this app's totals for the day, so edits and deletions are reflected. Runs one at a time. */
export function syncDayToHealth(db: Database, date: LocalDate): Promise<void> {
  const run = async () => {
    if (!(await isHealthEnabled(db))) return;
    const startDate = new Date(fromLocalDate(date).setHours(0, 0, 0, 0));
    const endDate = new Date(fromLocalDate(addDays(date, 1)).setHours(0, 0, 0, 0));
    const total = sumNutrients((await listDay(db, date)).map((entry) => entry.nutrients));
    const noon = fromLocalDate(date);
    for (const { key, type, unit } of DIETARY_TYPES) {
      // HealthKit only lets an app delete samples that it saved itself.
      await deleteObjects(type, { date: { startDate, endDate } });
      const value = total[key];
      if (value !== null && value > 0) await saveQuantitySample(type, unit, value, noon, noon);
    }
  };
  const result = pendingSync.then(run);
  pendingSync = result.catch(() => undefined);
  return result;
}
