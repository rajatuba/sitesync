/**
 * Picks photos, shrinks them and stores them in the documents directory (TRD §9). The only
 * module that touches the camera, the photo library and photo files. Call processImage for one
 * image at a time: decoded images are large.
 */
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat, type ImageRef } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import type { ProcessedPhoto } from '@/data/commands';

import { PHOTOS_DIR, photoRelPaths, resolvePhotoUri } from './paths';

const FULL = { longEdge: 1600, quality: 0.7 };
const THUMB = { longEdge: 320, quality: 0.6 };

/** [] if the user cancels; null if the camera is missing, denied or fails. */
export async function pickFromCamera(): Promise<string[] | null> {
  try {
    const { granted } = await ImagePicker.requestCameraPermissionsAsync();
    if (!granted) return null;
    return pickedUris(await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 }));
  } catch (e) {
    console.warn('Could not take a photo', e);
    return null;
  }
}

/**
 * At most max images. [] if the user cancels; null if the library fails. Asks for no permission:
 * the system picker runs outside the app and needs none, so a denial can't block it.
 */
export async function pickFromLibrary(max: number): Promise<string[] | null> {
  // The picker reads a limit of 0 as "no limit".
  if (max < 1) return [];
  try {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: max,
      quality: 1,
    });
    // Some Android pickers ignore the limit.
    return pickedUris(result).slice(0, max);
  } catch (e) {
    console.warn('Could not open the photo library', e);
    return null;
  }
}

function pickedUris(result: ImagePicker.ImagePickerResult): string[] {
  return result.canceled ? [] : result.assets.map((a) => a.uri);
}

/**
 * Stores a full-size copy and a thumbnail of the image; the source is left alone. If a step
 * fails, whatever was already written is deleted and the error is rethrown. The caller owns the
 * files until addPhoto has resolved.
 */
export async function processImage(
  sourceUri: string,
  inspectionId: string,
  newId: () => string,
): Promise<ProcessedPhoto> {
  const id = newId();
  const paths = photoRelPaths(inspectionId, id);
  try {
    storedFile(paths.full).parentDirectory.create({ intermediates: true, idempotent: true });
    const { width, height } = await storeResized(sourceUri, paths);
    const bytes = storedFile(paths.full).size;
    // File.size is 0 for a file that can't be read, and such a photo could never be uploaded.
    if (bytes === 0) throw new Error('The processed photo is empty');
    return { id, localPath: paths.full, thumbPath: paths.thumb, width, height, bytes };
  } catch (e) {
    await deletePhotoFiles([paths.full, paths.thumb]).catch((cleanupError: unknown) =>
      console.error('Could not delete a partly processed photo', cleanupError),
    );
    throw e;
  }
}

/** Returns the full-size image's dimensions. Each image is released as soon as it is used. */
async function storeResized(sourceUri: string, paths: { full: string; thumb: string }) {
  const full = await render(sourceUri, FULL.longEdge);
  const size = { width: full.width, height: full.height };
  let thumb: ImageRef;
  try {
    await store(full, FULL.quality, paths.full);
    thumb = await render(full, THUMB.longEdge);
  } finally {
    full.release();
  }
  try {
    await store(thumb, THUMB.quality, paths.thumb);
  } finally {
    thumb.release();
  }
  return size;
}

/**
 * Limiting the size on load (rather than with resize) never enlarges a small image, and the
 * photo is already scaled down while it is decoded, so the original never has to fit in memory.
 * Loading also turns the pixels upright, so the saved file doesn't depend on EXIF orientation.
 */
async function render(source: string | ImageRef, longEdge: number): Promise<ImageRef> {
  const context = ImageManipulator.manipulate(source, { maxWidth: longEdge, maxHeight: longEdge });
  try {
    return await context.renderAsync();
  } finally {
    context.release();
  }
}

/** saveAsync can only write to the cache directory, so the file is moved from there. */
async function store(image: ImageRef, quality: number, relPath: string): Promise<void> {
  const { uri } = await image.saveAsync({ compress: quality, format: SaveFormat.JPEG });
  const cached = new File(uri);
  try {
    await cached.move(storedFile(relPath));
  } catch (e) {
    if (cached.exists) cached.delete();
    throw e;
  }
}

/**
 * Ignores files that don't exist, and tries every file before throwing. The inspection's folder
 * stays even when it's empty: another photo may be about to be saved in it.
 */
export async function deletePhotoFiles(relPaths: string[]): Promise<void> {
  const errors: unknown[] = [];
  for (const relPath of relPaths) {
    try {
      const file = storedFile(relPath);
      if (file.exists) file.delete();
    } catch (e) {
      errors.push(e);
    }
  }
  if (errors.length > 0) throw errors[0];
}

/** Removes every stored photo. Does nothing if there are none. */
export function deleteAllPhotoFiles(): void {
  const dir = new Directory(Paths.document, PHOTOS_DIR);
  if (dir.exists) dir.delete();
}

function storedFile(relPath: string): File {
  return new File(resolvePhotoUri(Paths.document.uri, relPath));
}
