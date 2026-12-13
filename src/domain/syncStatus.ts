import type { SyncStatus } from './inspection';

export type OpState = 'queued' | 'in_flight' | 'failed' | 'conflict';

/** Precedence: conflict > failed > syncing > pending > synced. */
export function deriveSyncStatus(ops: { state: OpState }[]): SyncStatus {
  const has = (s: OpState) => ops.some((o) => o.state === s);
  if (has('conflict')) return 'conflict';
  if (has('failed')) return 'failed';
  if (has('in_flight')) return 'syncing';
  if (has('queued')) return 'pending';
  return 'synced';
}
