import {
  EDITABLE_FIELDS,
  SYNC_STATUSES,
  pickFields,
  type Category,
  type Inspection,
  type InspectionFields,
  type InspectionStatus,
  type Priority,
  type ServerRecord,
  type SyncStatus,
} from '@/domain/inspection';
import type { Db, SqlParam } from '@/db/types';

export interface LocalInspection extends Inspection {
  /** null = never reached the server. */
  serverVersion: number | null;
  /** Last server-acknowledged fields: the common ancestor for the three-way merge. */
  base: InspectionFields | null;
  syncStatus: SyncStatus;
  lastError: string | null;
  /** Local tombstone; the row is hidden from lists while set. */
  deletedAt: string | null;
}

/** Light row for the list screen (no notes). */
export interface InspectionListItem {
  id: string;
  title: string;
  siteName: string;
  status: InspectionStatus;
  priority: Priority;
  category: Category;
  scheduledFor: string;
  updatedAt: string;
  syncStatus: SyncStatus;
  /** Waiting to sync, and an earlier attempt failed. */
  retrying: boolean;
  thumbPath: string | null;
  photoCount: number;
}

export type SortKey = 'updated_desc' | 'scheduled_asc' | 'priority_desc';

/** An empty array means "no filter on that group"; an empty (or blank) search means no search. */
export interface ListQuery {
  search: string;
  statuses: InspectionStatus[];
  priorities: Priority[];
  syncStatuses: SyncStatus[];
  sort: SortKey;
}

interface InspectionRow {
  id: string;
  title: string;
  site_name: string;
  address: string;
  inspector: string;
  category: Category;
  status: InspectionStatus;
  priority: Priority;
  scheduled_for: string;
  notes: string;
  created_at: string;
  updated_at: string;
  server_version: number | null;
  base_json: string | null;
  sync_status: SyncStatus;
  last_error: string | null;
  deleted_at: string | null;
}

const FIELD_COLUMNS: Record<keyof InspectionFields, keyof InspectionRow> = {
  title: 'title',
  siteName: 'site_name',
  address: 'address',
  inspector: 'inspector',
  category: 'category',
  status: 'status',
  priority: 'priority',
  scheduledFor: 'scheduled_for',
  notes: 'notes',
};

/** Every inspections column, in the order insertInspection and upsertFromServer bind them. */
const ALL_COLUMNS = [
  'id',
  ...EDITABLE_FIELDS.map((k) => FIELD_COLUMNS[k]),
  'created_at',
  'updated_at',
  'server_version',
  'base_json',
  'sync_status',
  'last_error',
  'deleted_at',
];

/** The single place that maps an inspections row to a LocalInspection. */
function rowToInspection(r: InspectionRow): LocalInspection {
  return {
    id: r.id,
    title: r.title,
    siteName: r.site_name,
    address: r.address,
    inspector: r.inspector,
    category: r.category,
    status: r.status,
    priority: r.priority,
    scheduledFor: r.scheduled_for,
    notes: r.notes,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    serverVersion: r.server_version,
    base: r.base_json === null ? null : (JSON.parse(r.base_json) as InspectionFields),
    syncStatus: r.sync_status,
    lastError: r.last_error,
    deletedAt: r.deleted_at,
  };
}

function encodeBase(base: InspectionFields | null): string | null {
  return base === null ? null : JSON.stringify(pickFields(base));
}

const placeholders = (n: number) => Array.from({ length: n }, () => '?').join(', ');

export async function insertInspection(tx: Db, row: LocalInspection): Promise<void> {
  const params: SqlParam[] = [
    row.id,
    ...EDITABLE_FIELDS.map((k) => row[k]),
    row.createdAt,
    row.updatedAt,
    row.serverVersion,
    encodeBase(row.base),
    row.syncStatus,
    row.lastError,
    row.deletedAt,
  ];
  await tx.run(
    `INSERT INTO inspections (${ALL_COLUMNS.join(', ')}) VALUES (${placeholders(ALL_COLUMNS.length)})`,
    params,
  );
}

export async function getInspection(
  db: Db,
  id: string,
  opts: { includeDeleted?: boolean } = {},
): Promise<LocalInspection | null> {
  const sql = opts.includeDeleted
    ? 'SELECT * FROM inspections WHERE id = ?'
    : 'SELECT * FROM inspections WHERE id = ? AND deleted_at IS NULL';
  const row = await db.getFirst<InspectionRow>(sql, [id]);
  return row ? rowToInspection(row) : null;
}

const ORDER_BY: Record<SortKey, string> = {
  updated_desc: 'i.updated_at DESC, i.id',
  scheduled_asc: 'i.scheduled_for ASC, i.updated_at DESC, i.id',
  priority_desc:
    "CASE i.priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, i.updated_at DESC, i.id",
};

/** Own-property lookup, so an unknown key (or one like 'toString') falls back to updated_desc. */
function orderBy(sort: SortKey): string {
  return Object.prototype.hasOwnProperty.call(ORDER_BY, sort) ? ORDER_BY[sort] : ORDER_BY.updated_desc;
}

/** Escapes LIKE wildcards so the term matches literally (used with ESCAPE '\'). */
function escapeLike(term: string): string {
  return term.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/**
 * Live (not soft-deleted) inspections matching q. Filters AND across groups and OR within
 * a group. Search is a case-insensitive (ASCII) substring match on title, site, address
 * and inspector. Columns are aliased to InspectionListItem keys.
 */
export async function listInspections(db: Db, q: ListQuery): Promise<InspectionListItem[]> {
  const where = ['i.deleted_at IS NULL'];
  const params: SqlParam[] = [];

  const term = q.search.trim();
  if (term) {
    const pattern = `%${escapeLike(term)}%`;
    where.push(
      "(i.title LIKE ? ESCAPE '\\' OR i.site_name LIKE ? ESCAPE '\\'" +
        " OR i.address LIKE ? ESCAPE '\\' OR i.inspector LIKE ? ESCAPE '\\')",
    );
    params.push(pattern, pattern, pattern, pattern);
  }
  const inFilter = (column: string, values: string[]) => {
    if (values.length === 0) return;
    where.push(`${column} IN (${placeholders(values.length)})`);
    params.push(...values);
  };
  inFilter('i.status', q.statuses);
  inFilter('i.priority', q.priorities);
  inFilter('i.sync_status', q.syncStatuses);

  const sql = `
    SELECT i.id, i.title, i.site_name AS siteName, i.status, i.priority, i.category,
      i.scheduled_for AS scheduledFor, i.updated_at AS updatedAt, i.sync_status AS syncStatus,
      (i.sync_status = 'pending' AND i.last_error IS NOT NULL) AS retrying,
      (SELECT p.thumb_path FROM photos p
        WHERE p.inspection_id = i.id AND p.deleted_at IS NULL
        ORDER BY p.created_at, p.id LIMIT 1) AS thumbPath,
      (SELECT COUNT(*) FROM photos p
        WHERE p.inspection_id = i.id AND p.deleted_at IS NULL) AS photoCount
    FROM inspections i
    WHERE ${where.join(' AND ')}
    ORDER BY ${orderBy(q.sort)}`;
  const rows = await db.getAll<Omit<InspectionListItem, 'retrying'> & { retrying: number }>(sql, params);
  return rows.map((r) => ({ ...r, retrying: r.retrying === 1 }));
}

/** Writes the given fields (undefined keys are skipped) and updatedAt. */
export async function updateFields(
  tx: Db,
  id: string,
  fields: Partial<InspectionFields>,
  updatedAt: string,
): Promise<void> {
  const keys = EDITABLE_FIELDS.filter((k) => fields[k] !== undefined);
  const sets = [...keys.map((k) => `${FIELD_COLUMNS[k]} = ?`), 'updated_at = ?'];
  const params: SqlParam[] = [...keys.map((k) => fields[k] as string), updatedAt, id];
  await tx.run(`UPDATE inspections SET ${sets.join(', ')} WHERE id = ?`, params);
}

type SyncMeta = Partial<Pick<LocalInspection, 'serverVersion' | 'base' | 'syncStatus' | 'lastError'>>;

/** Writes only the keys present (not undefined) in m; null clears a nullable column. */
export async function setSyncMeta(tx: Db, id: string, m: SyncMeta): Promise<void> {
  const sets: string[] = [];
  const params: SqlParam[] = [];
  if (m.serverVersion !== undefined) {
    sets.push('server_version = ?');
    params.push(m.serverVersion);
  }
  if (m.base !== undefined) {
    sets.push('base_json = ?');
    params.push(encodeBase(m.base));
  }
  if (m.syncStatus !== undefined) {
    sets.push('sync_status = ?');
    params.push(m.syncStatus);
  }
  if (m.lastError !== undefined) {
    sets.push('last_error = ?');
    params.push(m.lastError);
  }
  if (sets.length === 0) return;
  await tx.run(`UPDATE inspections SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
}

export async function setDeletedAt(tx: Db, id: string, at: string | null): Promise<void> {
  await tx.run('UPDATE inspections SET deleted_at = ? WHERE id = ?', [at, id]);
}

/**
 * Deletes the inspection and all its photo rows (deleted ones included). Returns their
 * local and thumbnail paths; the caller deletes the files after the transaction commits.
 */
export async function hardDeleteInspection(tx: Db, id: string): Promise<{ filePaths: string[] }> {
  const photos = await tx.getAll<{ local_path: string; thumb_path: string }>(
    'SELECT local_path, thumb_path FROM photos WHERE inspection_id = ?',
    [id],
  );
  await tx.run('DELETE FROM photos WHERE inspection_id = ?', [id]);
  await tx.run('DELETE FROM inspections WHERE id = ?', [id]);
  return { filePaths: photos.flatMap((p) => [p.local_path, p.thumb_path]) };
}

/**
 * Inserts or overwrites the row with the server's record and marks it synced with
 * base = the server's fields. Doesn't touch photos. The caller handles rec.deleted.
 */
export async function upsertFromServer(tx: Db, rec: ServerRecord): Promise<void> {
  const synced: SyncStatus = 'synced';
  const params: SqlParam[] = [
    rec.id,
    ...EDITABLE_FIELDS.map((k) => rec[k]),
    rec.createdAt,
    rec.updatedAt,
    rec.version,
    encodeBase(pickFields(rec)),
    synced,
    null,
    null,
  ];
  const updates = ALL_COLUMNS
    .filter((c) => c !== 'id')
    .map((c) => `${c} = excluded.${c}`)
    .join(', ');
  await tx.run(
    `INSERT INTO inspections (${ALL_COLUMNS.join(', ')}) VALUES (${placeholders(ALL_COLUMNS.length)})
     ON CONFLICT (id) DO UPDATE SET ${updates}`,
    params,
  );
}

/** Row counts per stored sync status, tombstones included (a pending delete is still waiting to sync). */
export async function countBySyncStatus(db: Db): Promise<Record<SyncStatus, number>> {
  const rows = await db.getAll<{ sync_status: SyncStatus; n: number }>(
    'SELECT sync_status, COUNT(*) AS n FROM inspections GROUP BY sync_status',
  );
  const counts = Object.fromEntries(SYNC_STATUSES.map((s) => [s, 0])) as Record<SyncStatus, number>;
  for (const r of rows) counts[r.sync_status] = r.n;
  return counts;
}
