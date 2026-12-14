import { randomUUID } from 'expo-crypto';
import { useEffect, useRef, useState } from 'react';

import type { InspectionDraft, ProcessedPhoto } from '@/data/commands';
import { deletePhotoFiles } from '@/photos/pipeline';

import { usePhotoPicker } from './usePhotoPicker';

/**
 * Holds the photos of an inspection that hasn't been saved yet. Their files are deleted when the
 * screen closes, unless markSaved was called. If the app is killed first, the files stay behind
 * until "Reset all data"; nothing refers to them.
 */
export function useDraftPhotos() {
  const [id] = useState(randomUUID);
  const [photos, setPhotos] = useState<ProcessedPhoto[]>([]);
  /** The files this screen still has to delete. Null once they are someone else's or deleted. */
  const owned = useRef<ProcessedPhoto[] | null>([]);

  useEffect(() => {
    owned.current ??= [];
    return () => {
      const left = owned.current ?? [];
      owned.current = null;
      void deleteFiles(left);
    };
  }, []);

  function update(next: ProcessedPhoto[]): void {
    owned.current = next;
    setPhotos(next);
  }

  const { addPhotos, processing } = usePhotoPicker({
    inspectionId: id,
    count: photos.length,
    onPhoto: async (photo) => {
      // The screen closed while the photo was being resized.
      if (owned.current === null) await deleteFiles([photo]);
      else update([...owned.current, photo]);
    },
  });

  return {
    draft: { id, photos } satisfies InspectionDraft,
    processing,
    addPhotos,
    removePhoto(photoId: string): void {
      void deleteFiles(photos.filter((p) => p.id === photoId));
      update(photos.filter((p) => p.id !== photoId));
    },
    /** The files now belong to the saved inspection. */
    markSaved(): void {
      owned.current = null;
    },
  };
}

async function deleteFiles(photos: ProcessedPhoto[]): Promise<void> {
  try {
    await deletePhotoFiles(photos.flatMap((p) => [p.localPath, p.thumbPath]));
  } catch (e) {
    console.error('Could not delete the photos of an unsaved inspection', e);
  }
}
