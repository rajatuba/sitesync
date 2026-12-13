/** Ordered migration steps for local.db (TRD 3.2). Never edit a shipped step; append a new one. */
export const LOCAL_MIGRATIONS: string[] = [
  `
CREATE TABLE inspections (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  site_name TEXT NOT NULL,
  address TEXT NOT NULL,
  inspector TEXT NOT NULL,
  category TEXT NOT NULL,
  status TEXT NOT NULL,
  priority TEXT NOT NULL,
  scheduled_for TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  server_version INTEGER,
  base_json TEXT,
  sync_status TEXT NOT NULL DEFAULT 'synced',
  last_error TEXT,
  deleted_at TEXT
);
CREATE INDEX idx_inspections_deleted_updated ON inspections (deleted_at, updated_at);
CREATE INDEX idx_inspections_status ON inspections (status);
CREATE INDEX idx_inspections_priority ON inspections (priority);
CREATE INDEX idx_inspections_sync_status ON inspections (sync_status);
CREATE INDEX idx_inspections_scheduled_for ON inspections (scheduled_for);

CREATE TABLE photos (
  id TEXT PRIMARY KEY NOT NULL,
  inspection_id TEXT NOT NULL,
  local_path TEXT NOT NULL,
  thumb_path TEXT NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  bytes INTEGER NOT NULL,
  uploaded_bytes INTEGER NOT NULL DEFAULT 0,
  remote_url TEXT,
  upload_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (upload_status IN ('pending', 'uploading', 'uploaded', 'failed')),
  created_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE INDEX idx_photos_inspection ON photos (inspection_id);

CREATE TABLE outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  op_type TEXT NOT NULL
    CHECK (op_type IN ('create', 'update', 'delete', 'photo_upload', 'photo_delete')),
  entity_id TEXT NOT NULL,
  inspection_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'queued'
    CHECK (state IN ('queued', 'in_flight', 'failed', 'conflict')),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_outbox_entity ON outbox (entity_id);
CREATE INDEX idx_outbox_inspection ON outbox (inspection_id);
CREATE INDEX idx_outbox_state_next ON outbox (state, next_attempt_at);

CREATE TABLE conflicts (
  inspection_id TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('edit', 'deleted_remotely', 'delete_vs_edit')),
  server_json TEXT,
  detected_at INTEGER NOT NULL
);

CREATE TABLE kv (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);
`,
];
