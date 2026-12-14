import type { Db, SqlParam } from '@/db/types';

export type PhotoUploadStatus = 'pending' | 'uploading' | 'uploaded' | 'failed';

export interface LocalPhoto {
  id: string;
  inspectionId: string;
  /** Relative to the documents directory. */
  localPath: string;
  /** Relative to the documents directory. */
  thumbPath: string;
  width: number;
  height: number;
  bytes: number;
  uploadedBytes: number;
  remoteUrl: string | null;
  uploadStatus: PhotoUploadStatus;
  createdAt: string;
  deletedAt: string | null;
}

interface PhotoRow {
  id: string;
  inspection_id: string;
  local_path: string;
  thumb_path: string;
  width: number;
  height: number;
  bytes: number;
  uploaded_bytes: number;
  remote_url: string | null;
  upload_status: PhotoUploadStatus;
  created_at: string;
  deleted_at: string | null;
}

/** Column for every LocalPhoto key except the primary key. */
const COLUMNS: Record<Exclude<keyof LocalPhoto, 'id'>, keyof PhotoRow> = {
  inspectionId: 'inspection_id',
  localPath: 'local_path',
  thumbPath: 'thumb_path',
  width: 'width',
  height: 'height',
  bytes: 'bytes',
  uploadedBytes: 'uploaded_bytes',
  remoteUrl: 'remote_url',
  uploadStatus: 'upload_status',
  createdAt: 'created_at',
  deletedAt: 'deleted_at',
};
const KEYS = Object.keys(COLUMNS) as (keyof typeof COLUMNS)[];

/** The single place that maps a photos row to a LocalPhoto. */
function rowToPhoto(r: PhotoRow): LocalPhoto {
  return {
    id: r.id,
    inspectionId: r.inspection_id,
    localPath: r.local_path,
    thumbPath: r.thumb_path,
    width: r.width,
    height: r.height,
    bytes: r.bytes,
    uploadedBytes: r.uploaded_bytes,
    remoteUrl: r.remote_url,
    uploadStatus: r.upload_status,
    createdAt: r.created_at,
    deletedAt: r.deleted_at,
  };
}

export async function insertPhoto(tx: Db, p: LocalPhoto): Promise<void> {
  const cols = ['id', ...KEYS.map((k) => COLUMNS[k])];
  const params: SqlParam[] = [p.id, ...KEYS.map((k) => p[k])];
  await tx.run(
    `INSERT INTO photos (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
    params,
  );
}

/** Photos of an inspection, oldest first. Removed ones are left out unless asked for. */
export async function listPhotos(
  db: Db,
  inspectionId: string,
  opts: { includeDeleted?: boolean } = {},
): Promise<LocalPhoto[]> {
  const live = opts.includeDeleted ? '' : 'AND deleted_at IS NULL';
  const rows = await db.getAll<PhotoRow>(
    `SELECT * FROM photos WHERE inspection_id = ? ${live} ORDER BY created_at, id`,
    [inspectionId],
  );
  return rows.map(rowToPhoto);
}

export async function getPhoto(db: Db, id: string): Promise<LocalPhoto | null> {
  const row = await db.getFirst<PhotoRow>('SELECT * FROM photos WHERE id = ?', [id]);
  return row ? rowToPhoto(row) : null;
}

/** Writes the patched keys that are not undefined. The id itself can't be changed. */
export async function updatePhoto(tx: Db, id: string, patch: Partial<LocalPhoto>): Promise<void> {
  const keys = KEYS.filter((k) => patch[k] !== undefined);
  if (keys.length === 0) return;
  const sets = keys.map((k) => `${COLUMNS[k]} = ?`).join(', ');
  const params: SqlParam[] = keys.map((k) => patch[k] as SqlParam);
  await tx.run(`UPDATE photos SET ${sets} WHERE id = ?`, [...params, id]);
}

export async function deletePhotoRow(tx: Db, id: string): Promise<void> {
  await tx.run('DELETE FROM photos WHERE id = ?', [id]);
}
