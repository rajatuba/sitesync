/** Debug action of the network sheet: changes an inspection on the mock server, as if by someone else. */
import type { Db } from '@/db/types';
import type { SyncStatus } from '@/domain/inspection';
import { getServices } from '@/services';
import { GoneError } from '@/sync/errors';

const TARGET_COUNT = 20;

export interface RemoteEditTarget {
  id: string;
  title: string;
  siteName: string;
  syncStatus: SyncStatus;
}

// One that was never uploaded can't be changed on the server.
const SELECT_TARGETS = `
  SELECT id, title, site_name AS siteName, sync_status AS syncStatus FROM inspections
  WHERE deleted_at IS NULL AND server_version IS NOT NULL`;

export async function listRecentTargets(db: Db): Promise<RemoteEditTarget[]> {
  return db.getAll<RemoteEditTarget>(`${SELECT_TARGETS} ORDER BY updated_at DESC, id LIMIT ?`, [TARGET_COUNT]);
}

async function randomSyncedTarget(db: Db): Promise<RemoteEditTarget | null> {
  return db.getFirst<RemoteEditTarget>(`${SELECT_TARGETS} AND sync_status = 'synced' ORDER BY RANDOM() LIMIT 1`);
}

/** gone: no longer on the server. noneSynced: there was nothing to pick at random. */
export type RemoteEditResult =
  | { kind: 'done' | 'gone'; title: string }
  | { kind: 'noneSynced' | 'failed' };

/** Goes straight to the server, past the simulated network, so it works in every mode. Never rejects. */
export async function simulateRemoteEdit(target: RemoteEditTarget | 'random'): Promise<RemoteEditResult> {
  const { db, server } = getServices();
  let title = '';
  try {
    const picked = target === 'random' ? await randomSyncedTarget(db) : target;
    if (!picked) return { kind: 'noneSynced' };
    title = picked.title;
    await server.simulateRemoteEdit(picked.id);
    return { kind: 'done', title };
  } catch (e) {
    if (e instanceof GoneError) return { kind: 'gone', title };
    console.error('Simulated remote edit failed', e);
    return { kind: 'failed' };
  }
}
