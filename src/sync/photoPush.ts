/**
 * Sends photo ops (TRD §5). An upload is many requests: ask the server what it has, send 128 KiB
 * chunks from there, complete. After each answer a short transaction stores the progress and
 * decides whether to go on, so text edits never wait for more than one chunk and an interrupted
 * upload resumes where it stopped.
 *
 * During any request the op can vanish (its inspection was deleted, purged or restored). A
 * restore even starts the photo over under a new op. So every transaction first checks that this
 * op is still in_flight, and otherwise writes nothing.
 */
import { withWrite } from '@/db/events';
import type { Db } from '@/db/types';
import { getInspection } from '@/data/inspectionsRepo';
import {
  OUTBOX_TABLES,
  complete,
  enqueuePhotoDelete,
  giveWay,
  isInFlight,
  isPhotoOp,
  markFailed,
  markInFlight,
  nextEligible,
  resetAttempts,
  type OutboxOp,
} from '@/data/outbox';
import { deletePhotoRow, getPhoto, updatePhoto, type LocalPhoto } from '@/data/photosRepo';
import { CHUNK_SIZE } from '@/photos/paths';

import { GoneError, ValidationError } from './errors';
import { deleteFilesBestEffort } from './purge';
import type { PushDeps } from './push';

type KeyDeps = Pick<PushDeps, 'now' | 'newId'>;

export interface PhotoClaim {
  op: OutboxOp;
  /** The photo as it was when the op went in_flight. */
  photo: LocalPhoto;
}

/** Marks the op in_flight, or returns null if there turned out to be nothing to send. */
export async function claimPhotoOp(tx: Db, op: OutboxOp, d: KeyDeps): Promise<PhotoClaim | null> {
  const photo = await getPhoto(tx, op.entityId);
  if (!photo) {
    console.error(`Dropping ${op.opType} op: photo ${op.entityId} has no local row`);
    await complete(tx, op.id);
    return null;
  }
  // Removed during an upload that the app then never finished (it was killed).
  if (op.opType === 'photo_upload' && (await dropUploadIfRemoved(tx, op, d))) return null;
  await markInFlight(tx, op.id);
  return { op: { ...op, state: 'in_flight' }, photo };
}

/**
 * If the user removed the photo while its upload was in_flight, drops the upload, so the
 * photo_delete queued behind it can go. Call it when the upload is back in the queue or failed.
 * Never call it for an op that is gone: its inspection's delete may have dropped the photo ops,
 * and this would queue one again.
 */
export async function dropUploadIfRemoved(tx: Db, upload: OutboxOp, d: KeyDeps): Promise<boolean> {
  const photo = await getPhoto(tx, upload.entityId);
  if (!photo?.deletedAt) return false;
  await enqueuePhotoDelete(tx, photo.id, photo.inspectionId, d.now(), d.newId);
  return true;
}

/** Throws whatever it couldn't settle; the caller turns that into a retry. */
export async function sendPhotoOp(d: PushDeps, claim: PhotoClaim): Promise<'pushed' | 'settled'> {
  return claim.op.opType === 'photo_delete' ? deletePhoto(d, claim) : uploadPhoto(d, claim);
}

async function uploadPhoto(d: PushDeps, claim: PhotoClaim): Promise<'pushed' | 'settled'> {
  const { op, photo } = claim;
  const { id: photoId, inspectionId, bytes } = photo;
  try {
    let received = photo.uploadedBytes;
    if (received < bytes) {
      received = (await d.api.getPhotoUploadStatus(photoId)).receivedBytes;
      if (!(await saveProgress(d, claim, received))) return 'settled';
    }
    while (received < bytes) {
      const length = Math.min(CHUNK_SIZE, bytes - received);
      const chunk = { photoId, inspectionId, offset: received, length, totalBytes: bytes };
      // The server's count is what matters: if the offset was wrong, sending resumes from there.
      received = (await d.api.uploadPhotoChunk(chunk)).receivedBytes;
      if (!(await saveProgress(d, claim, received))) return 'settled';
    }
    const { remoteUrl } = await d.api.completePhoto({ idempotencyKey: op.idempotencyKey, photoId, inspectionId });
    const stored = await settle(d, op, async (tx) => {
      await updatePhoto(tx, photoId, { remoteUrl });
      await complete(tx, op.id);
    });
    return stored ? 'pushed' : 'settled';
  } catch (e) {
    if (e instanceof GoneError) {
      // The inspection was deleted on the server. The next pull purges it, or the user restores
      // it, which queues its photos again.
      await settle(d, op, async (tx) => {
        await updatePhoto(tx, photoId, { uploadedBytes: 0, remoteUrl: null });
        await complete(tx, op.id);
      });
      return 'settled';
    }
    if (e instanceof ValidationError) {
      // The server doesn't have every byte after all, so Retry has to start over.
      await settle(d, op, async (tx) => {
        await updatePhoto(tx, photoId, { uploadedBytes: 0 });
        await markFailed(tx, op.id, e.message);
        await dropUploadIfRemoved(tx, op, d);
      });
      return 'settled';
    }
    throw e;
  }
}

/**
 * Stores what the server has and returns whether to carry on. If not, the op is already back in
 * the queue, dropped or gone. Bytes the server didn't have when this attempt started reset the
 * attempt count: only failures in a row without progress make an upload fail.
 */
async function saveProgress(d: PushDeps, { op, photo }: PhotoClaim, received: number): Promise<boolean> {
  let goOn = false;
  await settle(d, op, async (tx) => {
    await updatePhoto(tx, photo.id, { uploadedBytes: received });
    if (received > photo.uploadedBytes) await resetAttempts(tx, op.id);
    goOn = !(await shouldGiveWay(tx, d, photo));
    if (goOn) return;
    await giveWay(tx, op.id);
    await dropUploadIfRemoved(tx, op, d);
  });
  return goOn;
}

async function shouldGiveWay(tx: Db, d: PushDeps, photo: LocalPhoto): Promise<boolean> {
  if (d.isStopped()) return true;
  // Removed by the user: what is left would only be uploaded to be deleted.
  if ((await getPhoto(tx, photo.id))?.deletedAt) return true;
  // In its undo window, nothing of an inspection is sent.
  if ((await getInspection(tx, photo.inspectionId, { includeDeleted: true }))?.deletedAt) return true;
  // Text first. The next op sent is then that one, so giving way can't loop.
  const next = await nextEligible(tx, d.now());
  return next !== null && !isPhotoOp(next);
}

async function deletePhoto(d: PushDeps, { op, photo }: PhotoClaim): Promise<'pushed' | 'settled'> {
  await d.api.deletePhoto({ idempotencyKey: op.idempotencyKey, photoId: photo.id });
  const deleted = await settle(d, op, async (tx) => {
    await deletePhotoRow(tx, photo.id);
    await complete(tx, op.id);
  });
  if (!deleted) return 'settled';
  await deleteFilesBestEffort(d.deleteFiles, [photo.localPath, photo.thumbPath]);
  return 'pushed';
}

/** Runs fn in a transaction if the op is still in_flight. Returns whether it ran. */
async function settle(d: PushDeps, op: OutboxOp, fn: (tx: Db) => Promise<void>): Promise<boolean> {
  return withWrite(d.db, OUTBOX_TABLES, async (tx) => {
    if (!(await isInFlight(tx, op.id))) return false;
    await fn(tx);
    return true;
  });
}
