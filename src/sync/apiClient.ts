import type { NetworkSimulator } from '@/network/simulator';

import type { ServerApi } from './serverApi';

/** Copies through JSON, as a real request would. Void methods resolve to undefined, which JSON can't hold. */
function clone<T>(value: T): T {
  return value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T);
}

/**
 * The server as the sync engine sees it (TRD 2): every call crosses the simulated network, and
 * its arguments and result are copied, so neither side shares those objects with the other.
 * Thrown errors pass through as they are.
 */
export function createApiClient(server: ServerApi, net: NetworkSimulator): ServerApi {
  const send =
    <A extends unknown[], R>(method: (...args: A) => Promise<R>) =>
    async (...args: A): Promise<R> => {
      // Copied before the first await, so a local change made during the latency can't leak in.
      const sent = clone(args);
      return clone(await net.run(() => method(...sent)));
    };

  return {
    createInspection: send((r) => server.createInspection(r)),
    updateInspection: send((r) => server.updateInspection(r)),
    deleteInspection: send((r) => server.deleteInspection(r)),
    getPhotoUploadStatus: send((photoId) => server.getPhotoUploadStatus(photoId)),
    uploadPhotoChunk: send((r) => server.uploadPhotoChunk(r)),
    completePhoto: send((r) => server.completePhoto(r)),
    deletePhoto: send((r) => server.deletePhoto(r)),
    getChanges: send((since, limit) => server.getChanges(since, limit)),
  };
}
