import type { Db } from '@/db/types';

export async function kvGet(db: Db, key: string): Promise<string | null> {
  const row = await db.getFirst<{ value: string }>('SELECT value FROM kv WHERE key = ?', [key]);
  return row?.value ?? null;
}

export async function kvSet(tx: Db, key: string, value: string): Promise<void> {
  await tx.run(
    'INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
    [key, value],
  );
}
