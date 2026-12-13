import type { Db } from './types';

/** Runs the steps after PRAGMA user_version, each in its own transaction. */
export async function migrate(db: Db, steps: string[]): Promise<void> {
  const row = await db.getFirst<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  for (let i = current; i < steps.length; i++) {
    await db.transaction(async (tx) => {
      await tx.exec(steps[i]);
      // PRAGMA does not accept bound parameters; i is a trusted integer.
      await tx.exec(`PRAGMA user_version = ${i + 1}`);
    });
  }
}
