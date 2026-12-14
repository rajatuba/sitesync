import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useTranslation } from '@/i18n';

import { IconButton } from './IconButton';
import { SyncPill } from './SyncPill';

/** Right side of the inspection list's native header. */
export function ListHeaderActions() {
  const { t } = useTranslation();
  return (
    <View style={styles.actions}>
      <SyncPill />
      <IconButton icon="sync" label={t('sync.title')} onPress={() => router.navigate('/sync')} />
    </View>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});
