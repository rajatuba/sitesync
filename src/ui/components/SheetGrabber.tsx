import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/ui/theme';

/** Put first in every formSheet screen. Only draws on Android: iOS has sheetGrabberVisible. */
export function SheetGrabber() {
  const { colors } = useTheme();
  if (process.env.EXPO_OS !== 'android') return null;
  return <View style={[styles.grabber, { backgroundColor: colors.textMuted }]} />;
}

const styles = StyleSheet.create({
  grabber: { alignSelf: 'center', width: 32, height: 4, marginVertical: 12, borderRadius: 2 },
});
