import { File, Paths } from 'expo-file-system';
import { shareAsync } from 'expo-sharing';

import { createBackup, restoreBackup } from '@/db/backup';
import type { Database } from '@/db/database';
import { toLocalDate, type LocalDate } from '@/domain/dates';

export async function exportBackup(db: Database): Promise<void> {
  const file = new File(Paths.cache, `kitchen-backup-${toLocalDate(new Date())}.json`);
  if (file.exists) file.delete();
  file.create();
  await file.write(await createBackup(db));
  await shareAsync(file.uri, { mimeType: 'application/json', UTI: 'public.json' });
}

/** Returns the diary days affected, or null when the user closes the file picker. */
export async function pickAndRestoreBackup(db: Database): Promise<LocalDate[] | null> {
  const picked = await File.pickFileAsync({ mimeTypes: ['application/json'] });
  if (picked.canceled) return null;
  return restoreBackup(db, await picked.result.text());
}
