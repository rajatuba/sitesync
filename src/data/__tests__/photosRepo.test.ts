import { LOCAL_MIGRATIONS } from '@/db/localSchema';
import { migrate } from '@/db/migrate';
import type { Db } from '@/db/types';

import { createTestDb } from '../../../test/testDb';
import { deletePhotoRow, getPhoto, insertPhoto, listPhotos, updatePhoto, type LocalPhoto } from '../photosRepo';

const INSPECTION = '00000000-0000-4000-8000-000000000001';

function makePhoto(overrides: Partial<LocalPhoto> = {}): LocalPhoto {
  const id = overrides.id ?? 'photo-1';
  return {
    id,
    inspectionId: INSPECTION,
    localPath: `photos/${INSPECTION}/${id}.jpg`,
    thumbPath: `photos/${INSPECTION}/${id}_thumb.jpg`,
    width: 1600,
    height: 1200,
    bytes: 250_000,
    uploadedBytes: 0,
    remoteUrl: null,
    uploadStatus: 'pending',
    createdAt: '2026-12-01T00:00:00.000Z',
    deletedAt: null,
    ...overrides,
  };
}

let db: Db;

beforeEach(async () => {
  db = createTestDb();
  await migrate(db, LOCAL_MIGRATIONS);
});

test('insertPhoto and getPhoto round-trip every field', async () => {
  const photo = makePhoto({
    uploadedBytes: 131072,
    remoteUrl: 'mock://photos/photo-1',
    uploadStatus: 'uploaded',
    deletedAt: '2026-12-02T00:00:00.000Z',
  });
  await db.transaction((tx) => insertPhoto(tx, photo));
  expect(await getPhoto(db, photo.id)).toEqual(photo);
  expect(await getPhoto(db, 'missing')).toBeNull();
});

test('listPhotos excludes deleted photos and orders by createdAt', async () => {
  await db.transaction(async (tx) => {
    await insertPhoto(tx, makePhoto({ id: 'c', createdAt: '2026-12-03T00:00:00.000Z' }));
    await insertPhoto(tx, makePhoto({ id: 'a', createdAt: '2026-12-01T00:00:00.000Z' }));
    await insertPhoto(tx, makePhoto({ id: 'b', createdAt: '2026-12-02T00:00:00.000Z' }));
    await insertPhoto(
      tx,
      makePhoto({ id: 'gone', createdAt: '2026-11-30T00:00:00.000Z', deletedAt: '2026-12-04T00:00:00.000Z' }),
    );
    await insertPhoto(tx, makePhoto({ id: 'elsewhere', inspectionId: 'other-inspection' }));
  });
  const photos = await listPhotos(db, INSPECTION);
  expect(photos.map((p) => p.id)).toEqual(['a', 'b', 'c']);
  expect(photos[0]).toEqual(makePhoto({ id: 'a', createdAt: '2026-12-01T00:00:00.000Z' }));
});

test('updatePhoto changes only the patched fields', async () => {
  const photo = makePhoto();
  await db.transaction((tx) => insertPhoto(tx, photo));
  await db.transaction((tx) =>
    updatePhoto(tx, photo.id, { uploadedBytes: 262144, uploadStatus: 'uploading' }),
  );
  expect(await getPhoto(db, photo.id)).toEqual({
    ...photo,
    uploadedBytes: 262144,
    uploadStatus: 'uploading',
  });

  await db.transaction((tx) =>
    updatePhoto(tx, photo.id, { remoteUrl: 'mock://photos/photo-1', deletedAt: '2026-12-05T00:00:00.000Z' }),
  );
  expect(await getPhoto(db, photo.id)).toEqual({
    ...photo,
    uploadedBytes: 262144,
    uploadStatus: 'uploading',
    remoteUrl: 'mock://photos/photo-1',
    deletedAt: '2026-12-05T00:00:00.000Z',
  });

  await db.transaction((tx) => updatePhoto(tx, photo.id, {})); // no-op
  expect((await getPhoto(db, photo.id))!.uploadStatus).toBe('uploading');
});

test('deletePhotoRow removes only that row', async () => {
  await db.transaction(async (tx) => {
    await insertPhoto(tx, makePhoto({ id: 'a' }));
    await insertPhoto(tx, makePhoto({ id: 'b' }));
  });
  await db.transaction((tx) => deletePhotoRow(tx, 'a'));
  expect(await getPhoto(db, 'a')).toBeNull();
  expect(await getPhoto(db, 'b')).not.toBeNull();
});
