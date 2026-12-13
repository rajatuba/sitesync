import { MAX_ATTEMPTS, backoffDelay } from '../backoff';

test('backoffDelay', () => {
  expect(backoffDelay(0, 1)).toBe(1000);
  expect(backoffDelay(3, 0)).toBe(4000);
  expect(backoffDelay(20, 1)).toBe(60000);
  expect(MAX_ATTEMPTS).toBe(6);
});
