/** Ordered migration steps for server.db (TRD 3.3). Never edit a shipped step; append a new one. */
export const SERVER_MIGRATIONS: string[] = [
  `
CREATE TABLE records (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  site_name TEXT NOT NULL,
  address TEXT NOT NULL,
  inspector TEXT NOT NULL,
  category TEXT NOT NULL,
  status TEXT NOT NULL,
  priority TEXT NOT NULL,
  scheduled_for TEXT NOT NULL,
  notes TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  version INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  seq INTEGER NOT NULL
);
CREATE UNIQUE INDEX idx_records_seq ON records (seq);

CREATE TABLE photos (
  id TEXT PRIMARY KEY NOT NULL,
  inspection_id TEXT NOT NULL,
  total_bytes INTEGER NOT NULL,
  received_bytes INTEGER NOT NULL DEFAULT 0,
  completed INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_photos_inspection ON photos (inspection_id);

CREATE TABLE idempotency (
  key TEXT PRIMARY KEY NOT NULL,
  response_json TEXT NOT NULL
);

CREATE TABLE meta (
  key TEXT PRIMARY KEY NOT NULL,
  value INTEGER NOT NULL
);
`,
];
