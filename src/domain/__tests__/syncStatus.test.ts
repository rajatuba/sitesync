import { deriveSyncStatus } from '../syncStatus';

test('deriveSyncStatus precedence', () => {
  expect(deriveSyncStatus([])).toBe('synced');
  expect(deriveSyncStatus([{ state: 'queued' }])).toBe('pending');
  expect(deriveSyncStatus([{ state: 'queued' }, { state: 'in_flight' }])).toBe('syncing');
  expect(deriveSyncStatus([{ state: 'in_flight' }, { state: 'failed' }])).toBe('failed');
  expect(deriveSyncStatus([{ state: 'failed' }, { state: 'conflict' }])).toBe('conflict');
});
