import type { Db } from '@/db/types';
import { markConflict, type OutboxOp } from '@/data/outbox';

import { ConflictError, type GoneError } from './errors';

type ConflictKind = 'edit' | 'deleted_remotely' | 'delete_vs_edit';

/**
 * The server refused an update or delete because the record changed or is gone (TRD §6).
 * Parks the op and stores the conflict for the user to resolve. Writes outbox, inspections
 * and conflicts; the caller emits them.
 *
 * Stub: Task 10 adds the three-way auto-merge, which is what `newKey` and 'auto_merged' are for.
 */
export async function handleConflict(
  tx: Db,
  op: OutboxOp,
  err: ConflictError | GoneError,
  newKey: () => string,
  now: number,
): Promise<'auto_merged' | 'needs_user'> {
  const serverRecord = err instanceof ConflictError ? err.serverRecord : null;
  const kind: ConflictKind =
    op.opType === 'delete' ? 'delete_vs_edit' : serverRecord ? 'edit' : 'deleted_remotely';

  await markConflict(tx, op.id);
  await tx.run(
    `INSERT INTO conflicts (inspection_id, kind, server_json, detected_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (inspection_id) DO UPDATE SET
       kind = excluded.kind, server_json = excluded.server_json, detected_at = excluded.detected_at`,
    [op.inspectionId, kind, serverRecord && JSON.stringify(serverRecord), now],
  );
  return 'needs_user';
}
