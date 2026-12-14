import { Image } from 'expo-image';
import { useMemo } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { MAX_PHOTOS } from '@/data/commands';
import type { LocalPhoto } from '@/data/photosRepo';
import type { SyncStatus } from '@/domain/inspection';
import { useTranslation } from '@/i18n';
import { resolvePhotoUri } from '@/photos/paths';
import { getServices } from '@/services';
import { TOUCH_TARGET, useTheme, type ThemeTokens } from '@/ui/theme';

import { Icon } from './Icon';

type Upload = Pick<LocalPhoto, 'uploadStatus' | 'uploadedBytes' | 'bytes'>;

export interface PhotoTile {
  id: string;
  /** Relative, as stored. */
  thumbPath: string;
  /** Missing while the photo's inspection hasn't been saved. */
  upload?: Upload;
}

interface Props {
  photos: PhotoTile[];
  /** Photos that are still being resized. They get a tile with a spinner. */
  processing?: number;
  /** Without it, photos can't be added. The button is hidden once there are MAX_PHOTOS. */
  onAdd?: () => void;
  /** Without it, photos can't be removed. Called after the user has confirmed. */
  onRemove?: (id: string) => void;
}

/** An inspection's photos side by side, each with its upload state. */
export function PhotoTiles({ photos, processing = 0, onAdd, onRemove }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const spinners = Math.min(processing, MAX_PHOTOS - photos.length);
  const canAdd = onAdd !== undefined && photos.length + spinners < MAX_PHOTOS;

  function confirmRemove(id: string): void {
    Alert.alert(t('photos.confirmRemove'), undefined, [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('photos.confirmRemoveAction'), style: 'destructive', onPress: () => onRemove?.(id) },
    ]);
  }

  return (
    <View style={styles.row}>
      {photos.map((photo, i) => (
        <Tile
          key={photo.id}
          photo={photo}
          number={i + 1}
          count={photos.length}
          onRemove={onRemove && (() => confirmRemove(photo.id))}
        />
      ))}
      {Array.from({ length: spinners }, (_, i) => (
        <View key={i} accessible accessibilityLabel={t('photos.processing')} style={styles.tile}>
          <View style={[styles.image, styles.centered]}>
            <ActivityIndicator color={theme.colors.text} />
          </View>
        </View>
      ))}
      {canAdd && (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: processing > 0 }}
          disabled={processing > 0}
          onPress={onAdd}
          style={({ pressed }) => [styles.tile, styles.add, pressed && styles.pressed]}
        >
          <Icon name="camera" color={theme.colors.text} />
          <Text style={styles.addLabel}>{t('photos.add')}</Text>
        </Pressable>
      )}
    </View>
  );
}

interface TileProps {
  photo: PhotoTile;
  number: number;
  count: number;
  onRemove?: () => void;
}

function Tile({ photo, number, count, onRemove }: TileProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { upload } = photo;
  const percent = upload ? uploadedPercent(upload) : 0;
  const state = upload && t(`photos.upload.${upload.uploadStatus}`, { percent });

  return (
    <View style={styles.tile}>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={
          state ? t('photos.labelWithState', { number, count, state }) : t('photos.label', { number, count })
        }
      >
        <Image
          source={resolvePhotoUri(getServices().documentDir, photo.thumbPath)}
          recyclingKey={photo.id}
          contentFit="cover"
          style={styles.image}
        />
        {upload && state && (
          <View style={styles.state}>
            <View style={styles.track}>
              <View
                style={{
                  width: `${percent}%`,
                  height: '100%',
                  backgroundColor: theme.colors.syncBadge[BADGE[upload.uploadStatus]].fg,
                }}
              />
            </View>
            <Text style={[styles.stateLabel, { color: theme.colors.syncBadge[BADGE[upload.uploadStatus]].fg }]}>
              {state}
            </Text>
          </View>
        )}
      </View>
      {onRemove && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('photos.remove', { number })}
          onPress={onRemove}
          style={({ pressed }) => [styles.remove, pressed && styles.pressed]}
        >
          <View style={styles.removeIcon}>
            <Icon name="close" size={16} color={theme.colors.onPrimary} />
          </View>
        </Pressable>
      )}
    </View>
  );
}

/** Upload states share the colours of the sync badge. */
const BADGE: Record<Upload['uploadStatus'], SyncStatus> = {
  pending: 'pending',
  uploading: 'syncing',
  uploaded: 'synced',
  failed: 'failed',
};

/** Never 100 before the server has confirmed the whole photo. */
function uploadedPercent({ uploadStatus, uploadedBytes, bytes }: Upload): number {
  if (uploadStatus === 'uploaded') return 100;
  return Math.min(99, Math.floor((uploadedBytes / bytes) * 100));
}

/** Three tiles and two gaps fit a 360 dp wide screen. */
const SIZE = 100;

const makeStyles = ({ colors, spacing, radius, font }: ThemeTokens) =>
  StyleSheet.create({
    row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
    tile: { width: SIZE },
    image: {
      width: SIZE,
      height: SIZE,
      borderRadius: radius.md,
      borderCurve: 'continuous',
      backgroundColor: colors.surfaceAlt,
    },
    centered: { alignItems: 'center', justifyContent: 'center' },
    add: {
      minHeight: SIZE,
      alignItems: 'center',
      justifyContent: 'center',
      alignSelf: 'flex-start',
      gap: spacing.xs,
      padding: spacing.xs,
      borderWidth: 1,
      borderStyle: 'dashed',
      borderColor: colors.textMuted,
      borderRadius: radius.md,
    },
    addLabel: { ...font.label, color: colors.text, textAlign: 'center' },
    pressed: { opacity: 0.6 },
    state: { gap: spacing.xs, paddingTop: spacing.xs },
    track: {
      height: 4,
      borderRadius: radius.full,
      overflow: 'hidden',
      backgroundColor: colors.surfaceAlt,
    },
    stateLabel: font.badge,
    // The whole corner can be tapped, not only the small round button drawn in it.
    remove: {
      position: 'absolute',
      top: 0,
      right: 0,
      width: TOUCH_TARGET,
      height: TOUCH_TARGET,
      alignItems: 'flex-end',
      padding: spacing.xs,
    },
    removeIcon: {
      width: 24,
      height: 24,
      borderRadius: radius.full,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
  });
