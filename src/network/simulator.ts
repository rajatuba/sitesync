import { NetworkError } from '@/sync/errors';

export type NetworkMode = 'online' | 'offline' | 'flaky';

interface NetworkProfile {
  /** [min, max] */
  latencyMs: [number, number];
  failureRate: number;
  /** Share of failures where the server applied the request but its answer got lost. */
  responseLossShare: number;
}

export const PROFILES: Record<'online' | 'flaky', NetworkProfile> = {
  online: { latencyMs: [80, 250], failureRate: 0, responseLossShare: 0 },
  flaky: { latencyMs: [500, 4000], failureRate: 0.35, responseLossShare: 0.5 },
};

export interface NetworkSimulator {
  /** Rejects with NetworkError when the simulated network fails; call's own errors pass through. */
  run<T>(call: () => Promise<T>): Promise<T>;
  isReachable(): boolean;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Stands between the API client and the mock server (TRD 7). */
export function createNetworkSimulator({
  getMode,
  isDeviceOnline,
  random = Math.random,
  delay = wait,
}: {
  getMode: () => NetworkMode;
  isDeviceOnline: () => boolean;
  random?: () => number;
  delay?: (ms: number) => Promise<void>;
}): NetworkSimulator {
  /** Null when nothing can get through. */
  const currentProfile = (): NetworkProfile | null => {
    const mode = getMode();
    return mode === 'offline' || !isDeviceOnline() ? null : PROFILES[mode];
  };
  const isReachable = () => currentProfile() !== null;

  return {
    isReachable,

    async run(call) {
      // Read once: switching between online and flaky mid-request only affects later requests.
      const profile = currentProfile();
      if (!profile) throw new NetworkError('offline');

      const [min, max] = profile.latencyMs;
      await delay(min + random() * (max - min));
      // The connection may have dropped during the wait.
      if (!isReachable()) throw new NetworkError('offline');

      if (random() >= profile.failureRate) return call();
      if (random() >= profile.responseLossShare) throw new NetworkError('request_lost');

      // The server's answer is lost whether it was a success or an error.
      await call().catch(() => undefined);
      throw new NetworkError('timeout');
    },
  };
}
