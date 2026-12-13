import { LOCAL_MIGRATIONS } from '@/db/localSchema';
import { migrate } from '@/db/migrate';

import { createTestDb } from '../../../test/testDb';
import { kvGet, kvSet } from '../kv';

test('kvGet returns null for a missing key and kvSet overwrites', async () => {
  const db = createTestDb();
  await migrate(db, LOCAL_MIGRATIONS);

  expect(await kvGet(db, 'network_mode')).toBeNull();
  await db.transaction((tx) => kvSet(tx, 'network_mode', 'offline'));
  expect(await kvGet(db, 'network_mode')).toBe('offline');
  await db.transaction((tx) => kvSet(tx, 'network_mode', 'flaky'));
  expect(await kvGet(db, 'network_mode')).toBe('flaky');
});
