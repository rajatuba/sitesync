import { randomUUID } from 'expo-crypto';
import { useRef, useState } from 'react';
import { Alert, Keyboard } from 'react-native';

import { MAX_PHOTOS, PhotoLimitError, type ProcessedPhoto } from '@/data/commands';
import { useTranslation } from '@/i18n';
import { deletePhotoFiles, pickFromCamera, pickFromLibrary, processImage } from '@/photos/pipeline';

import { useSnackbar } from './snackbarStore';

interface Options {
  /** The photos are stored under it. It doesn't have to be saved yet. */
  inspectionId: string;
  /** How many photos there are already. */
  count: number;
  /** Takes over the photo's files. If it throws, they are deleted and the user is told. */
  onPhoto: (photo: ProcessedPhoto) => Promise<void>;
}

/**
 * Lets the user take or choose photos, up to MAX_PHOTOS in total, and passes them on one by one
 * once they are resized and stored. Tells the user about anything that goes wrong.
 */
export function usePhotoPicker({ inspectionId, count, onPhoto }: Options): {
  /** Asks for the source first. Ignored while earlier photos are still being added. */
  addPhotos: () => void;
  /** Photos chosen but not passed on yet. */
  processing: number;
} {
  const { t } = useTranslation();
  const [processing, setProcessing] = useState(0);
  const isBusy = useRef(false);
  const notify = (message: string) => useSnackbar.getState().show({ message });

  async function store(uri: string): Promise<void> {
    const photo = await processImage(uri, inspectionId, randomUUID);
    try {
      await onPhoto(photo);
    } catch (e) {
      await deletePhotoFiles([photo.localPath, photo.thumbPath]).catch((cleanupError: unknown) =>
        console.error('Could not delete the files of a photo that was not added', cleanupError),
      );
      throw e;
    }
  }

  async function add(source: 'camera' | 'library'): Promise<void> {
    if (isBusy.current) return;
    isBusy.current = true;
    try {
      const uris = source === 'camera' ? await pickFromCamera() : await pickFromLibrary(MAX_PHOTOS - count);
      if (uris === null) {
        notify(t(source === 'camera' ? 'photos.cameraFailed' : 'photos.libraryFailed'));
        return;
      }
      // One at a time: decoded images are large.
      for (const [i, uri] of uris.entries()) {
        setProcessing(uris.length - i);
        await store(uri);
      }
    } catch (e) {
      console.error('Could not add a photo', e);
      notify(e instanceof PhotoLimitError ? t('photos.limit', { max: MAX_PHOTOS }) : t('photos.addFailed'));
    } finally {
      setProcessing(0);
      isBusy.current = false;
    }
  }

  function addPhotos(): void {
    if (isBusy.current) return;
    Keyboard.dismiss();
    Alert.alert(
      t('photos.chooseSource'),
      undefined,
      [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('photos.library'), onPress: () => void add('library') },
        { text: t('photos.camera'), onPress: () => void add('camera') },
      ],
      { cancelable: true },
    );
  }

  return { addPhotos, processing };
}
