import { withWrite } from '@/db/events';
import type { Db } from '@/db/types';
import type { ServerRecord } from '@/domain/inspection';
import { getInspection, upsertFromServer } from '@/data/inspectionsRepo';
import { kvGet, kvSet } from '@/data/kv';
import { opsForInspection, recomputeSyncStatus } from '@/data/outbox';

import { PURGE_TABLES, deleteFilesBestEffort, purgeInspection } from './purge';
import type { ServerApi } from './serverApi';

const PAGE_SIZE = 100;
/** kv key: the server change sequence applied so far. */
export const CURSOR_KEY = 'pull_cursor';

export interface PullDeps {
  /** The root database, not a transaction handle (see withWrite). */
  db: Db;
  api: ServerApi;
  deleteFiles: (relPaths: string[]) => Promise<void>;
  /** Checked between pages. */
  isStopped: () => boolean;
}

/**
 * Applies the server's changes since the saved cursor, one transaction per page (TRD §5 Pull).
 * Returns how many records were applied. Records with unsent local changes are skipped.
 */
export async function pull(d: PullDeps): Promise<number> {
  let cursor = Number((await kvGet(d.db, CURSOR_KEY)) ?? 0);
  let applied = 0;
  let skippedAny = false;

  for (let hasMore = true; hasMore && !d.isStopped(); ) {
    const page = await d.api.getChanges(cursor, PAGE_SIZE);
    if (page.records.length > 0) {
      const filePaths = await withWrite(d.db, [...PURGE_TABLES, 'kv'], async (tx) => {
        const orphaned: string[] = [];
        for (const rec of page.records) {
          if (await hasLocalChanges(tx, rec.id)) {
            skippedAny = true;
            continue;
          }
          if (rec.deleted) orphaned.push(...(await purgeInspection(tx, rec.id)));
          else await applyRecord(tx, rec);
          applied++;
        }
        // Moving past a skipped record would lose that change: once its op is done, nothing
        // would fetch it again. So the saved cursor stays put and the next pull starts there.
        if (!skippedAny) await kvSet(tx, CURSOR_KEY, String(page.cursor));
        return orphaned;
      });
      await deleteFilesBestEffort(d.deleteFiles, filePaths);
    }
    cursor = page.cursor;
    hasMore = page.hasMore;
  }
  return applied;
}

/**
 * True while the record has an op of its own in any state, or is in its undo window. Its push
 * finds the remote change through baseVersion, so applying it here would hide the conflict.
 * Photo ops don't count: photos are not part of the record's version.
 */
async function hasLocalChanges(tx: Db, id: string): Promise<boolean> {
  const row = await getInspection(tx, id, { includeDeleted: true });
  if (row?.deletedAt) return true;
  return (await opsForInspection(tx, id)).some((op) => op.entityId === id);
}

async function applyRecord(tx: Db, rec: ServerRecord): Promise<void> {
  await upsertFromServer(tx, rec);
  // The upsert marks the row synced, but its photos may still be waiting to upload.
  await recomputeSyncStatus(tx, rec.id);
}
