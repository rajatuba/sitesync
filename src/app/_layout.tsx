import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Button, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { bootstrap } from '@/services';

type BootStatus = 'loading' | 'ready' | 'failed';

export default function RootLayout() {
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
        <ActivityIndicator size="large" />
      </View>
    );
  }
  if (status === 'failed') {
    return (
      <View style={styles.centered}>
        <Text>SiteSync could not start.</Text>
        <Button title="Retry" onPress={() => setStatus('loading')} />
      </View>
    );
  }
  return (
    <GestureHandlerRootView style={styles.root}>
      <Stack>
        <Stack.Screen name="index" options={{ title: 'SiteSync' }} />
      </Stack>
      {/* The Snackbar host goes here, so it shows above every screen. */}
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
});
