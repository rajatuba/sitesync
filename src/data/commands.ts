/**
 * Commands: the only way the UI writes (TRD §2). Each one changes the rows and queues the
 * sync op in one transaction, then, only if it wrote something, calls `onWrite` (which
 * requests a sync) and deletes any files the write orphaned.
 */
import type { Db } from '@/db/types';
import { withWrite, type Table } from '@/db/events';
import { diffFields } from '@/domain/diff';
import { inspectionFieldsSchema, pickFields, type InspectionFields } from '@/domain/inspection';
import { settleConflictForDelete } from '@/sync/conflicts';
import { PURGE_TABLES } from '@/sync/purge';

import {
  getInspection,
  hardDeleteInspection,
  insertInspection,
  setDeletedAt,
  updateFields,
} from './inspectionsRepo';
import {
  OUTBOX_TABLES,
  enqueue,
  enqueueDelete,
  enqueuePhotoDelete,
  listActiveOps,
  opsForInspection,
  retryFailed,
} from './outbox';
import { deletePhotoRow, getPhoto, insertPhoto, listPhotos, updatePhoto } from './photosRepo';

export const MAX_PHOTOS = 3;

export interface CommandDeps {
  /** The root database, not a transaction handle (see withWrite). */
  db: Db;
  /** Epoch ms. */
  now: () => number;
  /** Generates record ids and idempotency keys. */
  newId: () => string;
  /** Paths are relative to the documents directory. */
  deleteFiles: (relPaths: string[]) => Promise<void>;
  /** Called once after commit by every command that wrote something. */
  onWrite: () => void;
}

/** A photo already resized and stored on disk; paths are relative to the documents directory. */
export interface ProcessedPhoto {
  id: string;
  localPath: string;
  thumbPath: string;
  width: number;
  height: number;
  bytes: number;
}

export class PhotoLimitError extends Error {
  constructor() {
    super(`An inspection can have at most ${MAX_PHOTOS} photos`);
    this.name = 'PhotoLimitError';
  }
}

/** An inspection that was filled in before it was first saved, with the photos taken for it. */
export interface InspectionDraft {
  /** The id the inspection gets. The photos are stored under it. */
  id: string;
  /** In the order they are shown. */
  photos: ProcessedPhoto[];
}

/** What a command's transaction did: whether it wrote, and which files it orphaned. */
interface Outcome {
  wrote: boolean;
  filePaths?: string[];
}

const NO_OP: Outcome = { wrote: false };
const WROTE: Outcome = { wrote: true };

/** In the undo window: the row is soft-deleted and its delete is not in the outbox yet. */
async function isInUndoWindow(tx: Db, id: string): Promise<boolean> {
  const row = await getInspection(tx, id, { includeDeleted: true });
  if (!row?.deletedAt) return false;
  const ops = await opsForInspection(tx, id);
  return !ops.some((op) => op.opType === 'delete');
}

/** Inspections whose undo window started at or before `cutoff` (ISO) and is still open. */
async function expiredDeleteIds(db: Db, cutoff: string): Promise<string[]> {
  const rows = await db.getAll<{ id: string }>(
    `SELECT id FROM inspections
     WHERE deleted_at <= ?
       AND NOT EXISTS (SELECT 1 FROM outbox o WHERE o.entity_id = inspections.id AND o.op_type = 'delete')
     ORDER BY deleted_at, id`,
    [cutoff],
  );
  return rows.map((r) => r.id);
}

export function createCommands(d: CommandDeps) {
  const nowIso = () => new Date(d.now()).toISOString();

  async function write(tables: Table[], fn: (tx: Db) => Promise<Outcome>): Promise<void> {
    const { wrote, filePaths = [] } = await withWrite(d.db, tables, fn);
    if (!wrote) return;
    // The write has committed, so nothing below may fail the command.
    try {
      d.onWrite();
    } catch (e) {
      console.error('onWrite threw', e);
    }
    if (filePaths.length === 0) return;
    try {
      await d.deleteFiles(filePaths);
    } catch (e) {
      console.error('Could not delete photo files', e);
    }
  }

  /** Queues the delete, or purges a record the server doesn't have. Returns the orphaned files. */
  async function commitDeleteIn(tx: Db, id: string): Promise<string[]> {
    const purgedFiles = await settleConflictForDelete(tx, id);
    if (purgedFiles) return purgedFiles;
    const { purgedLocally } = await enqueueDelete(tx, id, d.now(), d.newId);
    if (purgedLocally) return (await hardDeleteInspection(tx, id)).filePaths;
    // Unblocks the delete if it sits behind a failed op. enqueueDelete keeps that op because it
    // may have been sent, and Retry keeps its key, so re-sending it tells the client the
    // record's real version and the delete doesn't hit a false version conflict.
    await retryFailed(tx, id);
    return [];
  }

  async function insertNewPhoto(tx: Db, inspectionId: string, p: ProcessedPhoto, createdAt: string) {
    await insertPhoto(tx, {
      id: p.id,
      inspectionId,
      localPath: p.localPath,
      thumbPath: p.thumbPath,
      width: p.width,
      height: p.height,
      bytes: p.bytes,
      uploadedBytes: 0,
      remoteUrl: null,
      uploadStatus: 'pending',
      createdAt,
      deletedAt: null,
    });
    await enqueue(tx, { opType: 'photo_upload', entityId: p.id, inspectionId }, d.now(), d.newId);
  }

  return {
    /**
     * Returns the new id. A draft's photos are saved in the same transaction, so the inspection
     * never exists without them; the caller owns their files until this resolves. Throws ZodError
     * if the fields are invalid, or PhotoLimitError.
     */
    async createInspection(fields: InspectionFields, draft?: InspectionDraft): Promise<string> {
      const valid = inspectionFieldsSchema.parse(fields);
      const { id, photos } = draft ?? { id: d.newId(), photos: [] };
      if (photos.length > MAX_PHOTOS) throw new PhotoLimitError();
      const createdMs = d.now();
      const at = new Date(createdMs).toISOString();
      await write(OUTBOX_TABLES, async (tx) => {
        await insertInspection(tx, {
          ...valid,
          id,
          createdAt: at,
          updatedAt: at,
          serverVersion: null,
          base: null,
          syncStatus: 'pending',
          lastError: null,
          deletedAt: null,
        });
        await enqueue(tx, { opType: 'create', entityId: id, inspectionId: id }, d.now(), d.newId);
        for (const [i, photo] of photos.entries()) {
          // Photos are shown by creation time, so equal times would mix up their order.
          await insertNewPhoto(tx, id, photo, new Date(createdMs + i).toISOString());
        }
        return WROTE;
      });
      return id;
    },

    /**
     * Keys that are missing or undefined keep their value. Does nothing if no field changes.
     * Throws ZodError if the merged fields are invalid, or Error if the inspection is
     * missing or deleted.
     */
    async updateInspection(id: string, fields: Partial<InspectionFields>): Promise<void> {
      await write(OUTBOX_TABLES, async (tx) => {
        const row = await getInspection(tx, id);
        if (!row) throw new Error(`Cannot update inspection ${id}: it does not exist or is deleted`);
        const given = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
        const valid = inspectionFieldsSchema.parse({ ...pickFields(row), ...given });
        const changes = diffFields(row, valid);
        if (Object.keys(changes).length === 0) return NO_OP;

        await updateFields(tx, id, changes, nowIso());
        await enqueue(tx, { opType: 'update', entityId: id, inspectionId: id }, d.now(), d.newId);
        // The new op would otherwise stay blocked behind a failed one. The failed op keeps its
        // key, so if it had reached the server the new op still builds on the right version.
        await retryFailed(tx, id);
        return WROTE;
      });
    },

    /** Hides the inspection and starts its undo window; nothing of it syncs until commit or undo. */
    async softDeleteInspection(id: string): Promise<void> {
      await write(OUTBOX_TABLES, async (tx) => {
        if (!(await getInspection(tx, id))) return NO_OP;
        await setDeletedAt(tx, id, nowIso());
        return WROTE;
      });
    },

    /** Does nothing once the delete has been committed (a late Undo tap). */
    async undoDelete(id: string): Promise<void> {
      await write(OUTBOX_TABLES, async (tx) => {
        if (!(await isInUndoWindow(tx, id))) return NO_OP;
        await setDeletedAt(tx, id, null);
        return WROTE;
      });
    },

    /** Does nothing if the delete was undone or already committed (a late snackbar expiry). */
    async commitDelete(id: string): Promise<void> {
      await write(PURGE_TABLES, async (tx) => {
        if (!(await isInUndoWindow(tx, id))) return NO_OP;
        return { wrote: true, filePaths: await commitDeleteIn(tx, id) };
      });
    },

    /** Commits, in one transaction, every delete whose undo window started at or before cutoffMs. */
    async commitExpiredDeletes(cutoffMs: number): Promise<void> {
      const cutoff = new Date(cutoffMs).toISOString();
      // Runs at the start of every sync, so skip the transaction and change event when idle.
      if ((await expiredDeleteIds(d.db, cutoff)).length === 0) return;
      await write(PURGE_TABLES, async (tx) => {
        // Read again inside the transaction: an undo may have landed in between.
        const ids = await expiredDeleteIds(tx, cutoff);
        const filePaths: string[] = [];
        for (const id of ids) filePaths.push(...(await commitDeleteIn(tx, id)));
        return { wrote: ids.length > 0, filePaths };
      });
    },

    /**
     * Throws PhotoLimitError if the inspection already has MAX_PHOTOS photos, or Error if it
     * is missing or deleted. The caller owns the files until this resolves.
     */
    async addPhoto(inspectionId: string, p: ProcessedPhoto): Promise<void> {
      await write(OUTBOX_TABLES, async (tx) => {
        if (!(await getInspection(tx, inspectionId))) {
          throw new Error(`Cannot add a photo to inspection ${inspectionId}: it does not exist or is deleted`);
        }
        if ((await listPhotos(tx, inspectionId)).length >= MAX_PHOTOS) throw new PhotoLimitError();
        await insertNewPhoto(tx, inspectionId, p, nowIso());
        return WROTE;
      });
    },

    /**
     * A photo that was never sent is removed at once, files included. Otherwise it is hidden,
     * and the sync engine removes its row and files when the photo_delete op completes.
     * Does nothing if the photo is already removed, or its inspection is (the photo goes with it).
     */
    async removePhoto(photoId: string): Promise<void> {
      await write(OUTBOX_TABLES, async (tx) => {
        const photo = await getPhoto(tx, photoId);
        if (!photo || photo.deletedAt !== null) return NO_OP;
        if (!(await getInspection(tx, photo.inspectionId))) return NO_OP;

        const { purgedLocally } = await enqueuePhotoDelete(tx, photoId, photo.inspectionId, d.now(), d.newId);
        if (purgedLocally) {
          await deletePhotoRow(tx, photoId);
          return { wrote: true, filePaths: [photo.localPath, photo.thumbPath] };
        }
        await updatePhoto(tx, photoId, { deletedAt: nowIso() });
        return WROTE;
      });
    },

    /** Re-queues the inspection's failed ops, its photos' included. */
    async retry(inspectionId: string): Promise<void> {
      await write(OUTBOX_TABLES, async (tx) => {
        const ops = await opsForInspection(tx, inspectionId);
        if (!ops.some((op) => op.state === 'failed')) return NO_OP;
        await retryFailed(tx, inspectionId);
        return WROTE;
      });
    },

    /** Re-queues every failed op. */
    async retryAll(): Promise<void> {
      await write(OUTBOX_TABLES, async (tx) => {
        const ops = await listActiveOps(tx);
        if (!ops.some((op) => op.state === 'failed')) return NO_OP;
        await retryFailed(tx);
        return WROTE;
      });
    },
  };
}

export type Commands = ReturnType<typeof createCommands>;
