import { Stack, ThemeProvider, router, type NativeStackNavigationOptions } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { useTranslation } from '@/i18n';
import { bootstrap } from '@/services';
import { Button } from '@/ui/components/Button';
import { IconButton } from '@/ui/components/IconButton';
import { ListHeaderActions } from '@/ui/components/ListHeaderActions';
import { SnackbarHost } from '@/ui/components/Snackbar';
import { navTheme, useTheme, type ThemeTokens } from '@/ui/theme';

type BootStatus = 'loading' | 'ready' | 'failed';

/** Each sheet draws its own title, and a SheetGrabber for Android. */
const SHEET: NativeStackNavigationOptions = {
  presentation: 'formSheet',
  sheetAllowedDetents: [0.5, 0.9],
  sheetGrabberVisible: true,
  // iOS rounds sheets by itself; Android leaves them square.
  sheetCornerRadius: process.env.EXPO_OS === 'android' ? 16 : undefined,
  headerShown: false,
};

export default function RootLayout() {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const [status, setStatus] = useState<BootStatus>('loading');

  useEffect(() => {
    if (status !== 'loading') return;
    let mounted = true;
    bootstrap().then(
      () => {
        if (mounted) setStatus('ready');
      },
      (e: unknown) => {
        console.error('Bootstrap failed', e);
        if (mounted) setStatus('failed');
      },
    );
    return () => {
      mounted = false;
    };
  }, [status]);

  if (status === 'loading') {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={theme.colors.text} />
      </View>
    );
  }
  if (status === 'failed') {
    return (
      <View style={styles.centered}>
        <Text style={styles.message}>{t('common.startFailed')}</Text>
        <Button label={t('common.retry')} onPress={() => setStatus('loading')} />
      </View>
    );
  }
  return (
    <GestureHandlerRootView style={styles.root}>
      <ThemeProvider value={navTheme(theme)}>
        <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
        <Stack screenOptions={{ headerBackButtonDisplayMode: 'minimal' }}>
          <Stack.Screen
            name="index"
            options={{
              title: t('common.appName'),
              headerShadowVisible: false,
              headerRight: () => <ListHeaderActions />,
            }}
          />
          <Stack.Screen name="inspection/new" options={{ title: t('form.newTitle') }} />
          <Stack.Screen name="inspection/[id]/index" options={{ title: t('detail.title') }} />
          <Stack.Screen name="inspection/[id]/edit" options={{ title: t('form.editTitle') }} />
          <Stack.Screen
            name="conflict/[id]"
            options={{
              title: t('conflict.title'),
              presentation: 'modal',
              // Android shows its own back arrow here; iOS shows nothing on a modal.
              headerLeft:
                process.env.EXPO_OS === 'ios'
                  ? () => <IconButton icon="close" label={t('conflict.close')} onPress={router.back} />
                  : undefined,
            }}
          />
          <Stack.Screen name="sync" options={{ title: t('sync.title') }} />
          <Stack.Screen name="filters" options={SHEET} />
          <Stack.Screen name="network" options={SHEET} />
        </Stack>
      </ThemeProvider>
      <SnackbarHost />
    </GestureHandlerRootView>
  );
}

const makeStyles = ({ colors, spacing, font }: ThemeTokens) =>
  StyleSheet.create({
    root: { flex: 1 },
    centered: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.lg,
      padding: spacing.xl,
      backgroundColor: colors.bg,
    },
    message: { ...font.body, color: colors.text, textAlign: 'center' },
  });
