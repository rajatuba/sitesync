/**
 * The pretend backend (TRD 8), on its own SQLite file. The sync engine's "no duplicates, no
 * lost edits" guarantee rests on two rules here: a key always gets its first answer back, and
 * a write based on an old version is refused.
 */
import { migrate } from '@/db/migrate';
import type { Db } from '@/db/types';
import {
  EDITABLE_FIELDS,
  NOTES_MAX,
  STATUSES,
  inspectionFieldsSchema,
  pickFields,
  type Inspection,
  type InspectionFields,
  type ServerRecord,
} from '@/domain/inspection';
import { ConflictError, GoneError, ValidationError } from '@/sync/errors';
import type { ServerApi } from '@/sync/serverApi';

import { SERVER_MIGRATIONS } from './serverSchema';

export interface MockServer extends ServerApi {
  migrate(): Promise<void>;
  /** Adds records at version 1. Ids that already exist are left alone, so a repeated seed is harmless. */
  seed(records: Inspection[]): Promise<void>;
  /** Empties everything and restarts the change sequence, so clients must drop their pull cursor too. */
  reset(): Promise<void>;
  /** Stands in for another user's edit. */
  simulateRemoteEdit(id: string): Promise<ServerRecord>;
  /** Tombstones included (deleted = true); null for an unknown id. */
  getRecord(id: string): Promise<ServerRecord | null>;
  /** Live records only. */
  countRecords(): Promise<number>;
}

type StoredRecord = Omit<ServerRecord, 'photoIds'>;

const COLUMNS: Record<keyof StoredRecord, string> = {
  id: 'id',
  title: 'title',
  siteName: 'site_name',
  address: 'address',
  inspector: 'inspector',
  category: 'category',
  status: 'status',
  priority: 'priority',
  scheduledFor: 'scheduled_for',
  notes: 'notes',
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  version: 'version',
  deleted: 'deleted',
};
const RECORD_KEYS = Object.keys(COLUMNS) as (keyof StoredRecord)[];

interface RecordRow extends Omit<StoredRecord, 'deleted'> {
  deleted: number;
  seq: number;
  photoIdsJson: string;
}

const SELECT_RECORD = `
  SELECT ${RECORD_KEYS.map((k) => `r.${COLUMNS[k]} AS ${k}`).join(', ')}, r.seq,
    (SELECT json_group_array(id) FROM
      (SELECT p.id FROM photos p WHERE p.inspection_id = r.id AND p.completed = 1 ORDER BY p.rowid)
    ) AS photoIdsJson
  FROM records r`;

const INSERT_RECORD = `
  INSERT INTO records (${RECORD_KEYS.map((k) => COLUMNS[k]).join(', ')}, seq)
  VALUES (${RECORD_KEYS.map(() => '?').join(', ')}, ?)
  ON CONFLICT (id) DO`;
const INSERT_IF_NEW = `${INSERT_RECORD} NOTHING`;
const UPSERT = `${INSERT_RECORD} UPDATE SET ${[...RECORD_KEYS.map((k) => COLUMNS[k]), 'seq']
  .filter((c) => c !== 'id')
  .map((c) => `${c} = excluded.${c}`)
  .join(', ')}`;

function toRecord(row: RecordRow): ServerRecord {
  const { deleted, photoIdsJson, seq, ...rest } = row;
  return { ...rest, deleted: deleted === 1, photoIds: JSON.parse(photoIdsJson) as string[] };
}

const recordParams = (rec: StoredRecord, seq: number) => [
  ...RECORD_KEYS.map((k) => (k === 'deleted' ? Number(rec.deleted) : rec[k])),
  seq,
];

async function findRecord(db: Db, id: string): Promise<ServerRecord | null> {
  const row = await db.getFirst<RecordRow>(`${SELECT_RECORD} WHERE r.id = ?`, [id]);
  return row ? toRecord(row) : null;
}

async function requireLive(tx: Db, id: string): Promise<ServerRecord> {
  const rec = await findRecord(tx, id);
  if (!rec || rec.deleted) throw new GoneError('The inspection no longer exists on the server');
  return rec;
}

async function requireVersion(tx: Db, id: string, baseVersion: number): Promise<ServerRecord> {
  const rec = await requireLive(tx, id);
  if (rec.version !== baseVersion) throw new ConflictError(rec);
  return rec;
}

/** Reserves count sequence numbers and returns the last one. */
async function advanceSeq(tx: Db, count = 1): Promise<number> {
  await tx.run(
    `INSERT INTO meta (key, value) VALUES ('seq', ?)
     ON CONFLICT (key) DO UPDATE SET value = value + excluded.value`,
    [count],
  );
  const row = await tx.getFirst<{ value: number }>("SELECT value FROM meta WHERE key = 'seq'");
  return row!.value;
}

/** Writes the record under a new seq, so every client's next pull picks it up. */
async function saveRecord(tx: Db, rec: ServerRecord): Promise<ServerRecord> {
  await tx.run(UPSERT, recordParams(rec, await advanceSeq(tx)));
  return rec;
}

function parseFields(input: InspectionFields): InspectionFields {
  const parsed = inspectionFieldsSchema.safeParse(input);
  if (!parsed.success) throw new ValidationError(parsed.error.issues[0].message);
  return parsed.data;
}

function applyPatch(current: InspectionFields, patch: Partial<InspectionFields>): InspectionFields {
  const sent = EDITABLE_FIELDS.filter((k) => patch[k] !== undefined).map((k) => [k, patch[k]]);
  return { ...pickFields(current), ...Object.fromEntries(sent) };
}

type StoredError =
  | { name: 'ConflictError'; payload: ServerRecord }
  | { name: 'GoneError' | 'ValidationError'; payload: string };
type Outcome<T> = { ok: T } | { err: StoredError };

/** Rethrows anything that isn't a definite answer, so it rolls back and the key stays unused. */
function encodeError(e: unknown): StoredError {
  if (e instanceof ConflictError) return { name: 'ConflictError', payload: e.serverRecord };
  if (e instanceof GoneError) return { name: 'GoneError', payload: e.message };
  if (e instanceof ValidationError) return { name: 'ValidationError', payload: e.message };
  throw e;
}

function decodeError(err: StoredError): Error {
  switch (err.name) {
    case 'ConflictError':
      return new ConflictError(err.payload);
    case 'GoneError':
      return new GoneError(err.payload);
    case 'ValidationError':
      return new ValidationError(err.payload);
  }
}

function remoteEditNotes(notes: string, at: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const suffix = `\n[Remote] Updated by supervisor at ${pad(at.getHours())}:${pad(at.getMinutes())}`;
  // Trimmed like every other stored value (empty notes would leave a leading newline), or the
  // client's next edit would trim it and send a notes change the user never made.
  return (notes.slice(0, NOTES_MAX - suffix.length) + suffix).trim();
}

/** db must be the root database, not a transaction handle: every write opens its own transaction. */
export function createMockServer(db: Db, opts: { now: () => number }): MockServer {
  const nowIso = () => new Date(opts.now()).toISOString();

  /**
   * Runs apply once per key and replays its outcome afterwards. Domain errors are returned from
   * the transaction and thrown after it: throwing inside would roll the key back. That commits
   * whatever apply did, so apply must make all its checks before its first write.
   */
  async function once<T>(key: string, apply: (tx: Db) => Promise<T>): Promise<T> {
    const outcome = await db.transaction(async (tx): Promise<Outcome<T>> => {
      const stored = await tx.getFirst<{ response_json: string }>(
        'SELECT response_json FROM idempotency WHERE key = ?',
        [key],
      );
      if (stored) return JSON.parse(stored.response_json) as Outcome<T>;

      const fresh = await apply(tx).then(
        (ok): Outcome<T> => ({ ok }),
        (e: unknown): Outcome<T> => ({ err: encodeError(e) }),
      );
      await tx.run('INSERT INTO idempotency (key, response_json) VALUES (?, ?)', [
        key,
        JSON.stringify(fresh),
      ]);
      return fresh;
    });
    if ('err' in outcome) throw decodeError(outcome.err);
    return outcome.ok;
  }

  return {
    createInspection: ({ idempotencyKey, inspection }) =>
      once(idempotencyKey, async (tx) => {
        const existing = await findRecord(tx, inspection.id);
        if (existing && !existing.deleted) return existing;
        return saveRecord(tx, {
          ...parseFields(inspection),
          id: inspection.id,
          createdAt: inspection.createdAt,
          updatedAt: inspection.updatedAt,
          version: existing ? existing.version + 1 : 1,
          deleted: false,
          photoIds: [],
        });
      }),

    updateInspection: ({ idempotencyKey, id, baseVersion, patch }) =>
      once(idempotencyKey, async (tx) => {
        const current = await requireVersion(tx, id, baseVersion);
        const fields = parseFields(applyPatch(current, patch));
        return saveRecord(tx, {
          ...current,
          ...fields,
          updatedAt: nowIso(),
          version: current.version + 1,
        });
      }),

    deleteInspection: ({ idempotencyKey, id, baseVersion }) =>
      once(idempotencyKey, async (tx) => {
        const current = await requireVersion(tx, id, baseVersion);
        await tx.run('DELETE FROM photos WHERE inspection_id = ?', [id]);
        await saveRecord(tx, { ...current, updatedAt: nowIso(), deleted: true });
      }),

    async getPhotoUploadStatus(photoId) {
      const photo = await db.getFirst<{ received_bytes: number }>(
        'SELECT received_bytes FROM photos WHERE id = ?',
        [photoId],
      );
      return { receivedBytes: photo?.received_bytes ?? 0 };
    },

    // No key needed: a repeated chunk no longer matches received_bytes, so it changes nothing.
    uploadPhotoChunk: ({ photoId, inspectionId, offset, length, totalBytes }) =>
      db.transaction(async (tx) => {
        await requireLive(tx, inspectionId);
        await tx.run(
          `INSERT INTO photos (id, inspection_id, total_bytes) VALUES (?, ?, ?)
           ON CONFLICT (id) DO NOTHING`,
          [photoId, inspectionId, totalBytes],
        );
        await tx.run(
          `UPDATE photos SET received_bytes = MIN(received_bytes + ?, total_bytes)
           WHERE id = ? AND received_bytes = ?`,
          [length, photoId, offset],
        );
        const photo = await tx.getFirst<{ received_bytes: number }>(
          'SELECT received_bytes FROM photos WHERE id = ?',
          [photoId],
        );
        return { receivedBytes: photo!.received_bytes };
      }),

    // Attaching or deleting a photo leaves version and seq alone: photos are a sub-collection,
    // and bumping them would make photo uploads conflict with text edits.
    completePhoto: ({ idempotencyKey, photoId, inspectionId }) =>
      once(idempotencyKey, async (tx) => {
        await requireLive(tx, inspectionId);
        const photo = await tx.getFirst<{ total_bytes: number; received_bytes: number }>(
          'SELECT total_bytes, received_bytes FROM photos WHERE id = ? AND inspection_id = ?',
          [photoId, inspectionId],
        );
        if (!photo || photo.received_bytes < photo.total_bytes) {
          throw new ValidationError('The photo has not been fully uploaded');
        }
        await tx.run('UPDATE photos SET completed = 1 WHERE id = ?', [photoId]);
        return { remoteUrl: `mock://photos/${photoId}` };
      }),

    // Succeeds for unknown ids too: the client may be cleaning up an upload that never got here.
    deletePhoto: ({ idempotencyKey, photoId }) =>
      once(idempotencyKey, async (tx) => {
        await tx.run('DELETE FROM photos WHERE id = ?', [photoId]);
      }),

    async getChanges(since, limit) {
      // One row more than asked for tells whether another page exists.
      const rows = await db.getAll<RecordRow>(
        `${SELECT_RECORD} WHERE r.seq > ? ORDER BY r.seq LIMIT ?`,
        [since, limit + 1],
      );
      const page = rows.slice(0, limit);
      return {
        records: page.map(toRecord),
        cursor: page.at(-1)?.seq ?? since,
        hasMore: rows.length > limit,
      };
    },

    migrate: () => migrate(db, SERVER_MIGRATIONS),

    seed: (records) =>
      db.transaction(async (tx) => {
        const firstSeq = (await advanceSeq(tx, records.length)) - records.length + 1;
        for (const [i, rec] of records.entries()) {
          await tx.run(INSERT_IF_NEW, recordParams({ ...rec, version: 1, deleted: false }, firstSeq + i));
        }
      }),

    reset: () =>
      db.transaction(async (tx) => {
        for (const table of ['records', 'photos', 'idempotency', 'meta']) {
          await tx.run(`DELETE FROM ${table}`);
        }
      }),

    simulateRemoteEdit: (id) =>
      db.transaction(async (tx) => {
        const current = await requireLive(tx, id);
        return saveRecord(tx, {
          ...current,
          notes: remoteEditNotes(current.notes, new Date(opts.now())),
          status: STATUSES[(STATUSES.indexOf(current.status) + 1) % STATUSES.length],
          updatedAt: nowIso(),
          version: current.version + 1,
        });
      }),

    getRecord: (id) => findRecord(db, id),

    async countRecords() {
      const row = await db.getFirst<{ n: number }>(
        'SELECT COUNT(*) AS n FROM records WHERE deleted = 0',
      );
      return row?.n ?? 0;
    },
  };
}
