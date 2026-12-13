export const MAX_ATTEMPTS = 6;

/** min(60000, 1000·2^attempts)·(0.5+random·0.5) ms; random in [0,1]. */
export function backoffDelay(attempts: number, random: number): number {
  return Math.min(60000, 1000 * 2 ** attempts) * (0.5 + random * 0.5);
}
