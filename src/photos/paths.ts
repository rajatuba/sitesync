/** Bytes sent per upload request (128 KiB). */
export const CHUNK_SIZE = 131072;

/**
 * Where a photo's files live, relative to the documents directory. Only relative paths are
 * stored, because the iOS container path changes between installs and updates.
 */
export function photoRelPaths(inspectionId: string, photoId: string): { full: string; thumb: string } {
  const base = `photos/${inspectionId}/${photoId}`;
  return { full: `${base}.jpg`, thumb: `${base}_thumb.jpg` };
}

/** The current absolute URI of a stored path. Accepts the directory with or without a trailing slash. */
export function resolvePhotoUri(documentDirUri: string, relPath: string): string {
  return `${documentDirUri.replace(/\/+$/, '')}/${relPath}`;
}
