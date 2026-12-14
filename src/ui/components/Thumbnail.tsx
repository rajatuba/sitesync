import { Image } from 'expo-image';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { resolvePhotoUri } from '@/photos/paths';
import { getServices } from '@/services';
import { useTheme, type ThemeTokens } from '@/ui/theme';

import { Icon } from './Icon';

/** Side of the square. Also a list row's content height. */
const SIZE = 48;

/** An inspection's first photo, or a neutral tile. `path` is relative, as stored. */
export function Thumbnail({ path }: { path: string | null }) {
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  if (path === null) {
    return (
      <View style={styles.tile}>
        <Icon name="photo" size={20} color={theme.colors.textMuted} />
      </View>
    );
  }
  return (
    <Image
      source={resolvePhotoUri(getServices().documentDir, path)}
      recyclingKey={path}
      contentFit="cover"
      style={styles.tile}
    />
  );
}

const makeStyles = ({ colors, radius }: ThemeTokens) =>
  StyleSheet.create({
    tile: {
      width: SIZE,
      height: SIZE,
      borderRadius: radius.sm,
      borderCurve: 'continuous',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
    },
  });
