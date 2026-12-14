import type { Table } from '@/db/events';
import type { Db } from '@/db/types';
import { hardDeleteInspection } from '@/data/inspectionsRepo';
import { OUTBOX_TABLES } from '@/data/outbox';

/** What purgeInspection writes, for the caller's withWrite. */
export const PURGE_TABLES: Table[] = [...OUTBOX_TABLES, 'conflicts'];

/**
 * Removes every local trace of an inspection that no longer exists on the server. Its ops go
 * too: a photo op left without its parent could never run. Returns the orphaned file paths;
 * the caller deletes them after the transaction commits.
 */
export async function purgeInspection(tx: Db, id: string): Promise<string[]> {
  await tx.run('DELETE FROM outbox WHERE inspection_id = ?', [id]);
  await tx.run('DELETE FROM conflicts WHERE inspection_id = ?', [id]);
  return (await hardDeleteInspection(tx, id)).filePaths;
}

/** Never rejects: the rows are already gone, so a leftover file must not fail the sync. */
export async function deleteFilesBestEffort(
  deleteFiles: (relPaths: string[]) => Promise<void>,
  paths: string[],
): Promise<void> {
  if (paths.length === 0) return;
  try {
    await deleteFiles(paths);
  } catch (e) {
    console.error('Could not delete photo files', e);
  }
}
