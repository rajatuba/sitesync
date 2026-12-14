import type { Inspection, InspectionFields, ServerRecord } from '@/domain/inspection';

/**
 * The backend contract (TRD 8). Calls that take an idempotencyKey can be retried safely:
 * the same key always gets the first definite answer again, errors included.
 */
export interface ServerApi {
  createInspection(r: { idempotencyKey: string; inspection: Inspection }): Promise<ServerRecord>;
  updateInspection(r: {
    idempotencyKey: string;
    id: string;
    baseVersion: number;
    patch: Partial<InspectionFields>;
  }): Promise<ServerRecord>;
  deleteInspection(r: { idempotencyKey: string; id: string; baseVersion: number }): Promise<void>;
  getPhotoUploadStatus(photoId: string): Promise<{ receivedBytes: number }>;
  uploadPhotoChunk(r: {
    photoId: string;
    inspectionId: string;
    offset: number;
    length: number;
    totalBytes: number;
  }): Promise<{ receivedBytes: number }>;
  completePhoto(r: {
    idempotencyKey: string;
    photoId: string;
    inspectionId: string;
  }): Promise<{ remoteUrl: string }>;
  deletePhoto(r: { idempotencyKey: string; photoId: string }): Promise<void>;
  getChanges(
    since: number,
    limit: number,
  ): Promise<{ records: ServerRecord[]; cursor: number; hasMore: boolean }>;
}
