import { useMemo } from 'react';
import { StyleSheet, Text } from 'react-native';

import { listPhotos } from '@/data/photosRepo';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { useTranslation } from '@/i18n';
import { getServices } from '@/services';
import { useSnackbar } from '@/ui/snackbarStore';
import { useTheme, type ThemeTokens } from '@/ui/theme';
import { usePhotoPicker } from '@/ui/usePhotoPicker';

import { PhotoTiles } from './PhotoTiles';

interface Props {
  inspectionId: string;
  /** Photos can be added and removed. Both are saved at once. */
  editable?: boolean;
}

/** The photos of a saved inspection, with live upload progress. */
export function PhotoStrip({ inspectionId, editable = false }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { data, loading } = useLiveQuery((db) => listPhotos(db, inspectionId), [inspectionId], ['photos']);
  const { addPhotos, processing } = usePhotoPicker({
    inspectionId,
    count: data?.length ?? 0,
    onPhoto: (photo) => getServices().commands.addPhoto(inspectionId, photo),
  });

  async function remove(photoId: string): Promise<void> {
    try {
      await getServices().commands.removePhoto(photoId);
    } catch (e) {
      console.error(`Could not remove photo ${photoId}`, e);
      useSnackbar.getState().show({ message: t('photos.removeFailed') });
    }
  }

  // Until then, data may belong to another inspection.
  if (loading || !data) return null;
  if (!editable && data.length === 0) return <Text style={styles.none}>{t('photos.none')}</Text>;
  return (
    <PhotoTiles
      photos={data.map((photo) => ({ id: photo.id, thumbPath: photo.thumbPath, upload: photo }))}
      processing={processing}
      onAdd={editable ? addPhotos : undefined}
      onRemove={editable ? (id) => void remove(id) : undefined}
    />
  );
}

const makeStyles = ({ colors, font }: ThemeTokens) =>
  StyleSheet.create({ none: { ...font.body, color: colors.textMuted } });
