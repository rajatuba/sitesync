import { ScrollView, StyleSheet, Text } from 'react-native';

import { countBySyncStatus } from '@/data/inspectionsRepo';
import { kvGet } from '@/data/kv';
import { SYNC_STATUSES } from '@/domain/inspection';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { LAST_SYNC_KEY } from '@/sync/syncEngine';

/** Temporary: shows that the services and live queries work, until the inspection list replaces it. */
export default function Index() {
  const { data: counts } = useLiveQuery(countBySyncStatus, [], ['inspections']);
  const { data: lastSync } = useLiveQuery((db) => kvGet(db, LAST_SYNC_KEY), [], ['kv']);
  if (!counts) return null;

  const total = SYNC_STATUSES.reduce((sum, s) => sum + counts[s], 0);
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.total}>{total} inspections</Text>
      {SYNC_STATUSES.map((s) => (
        <Text key={s}>
          {s}: {counts[s]}
        </Text>
      ))}
      <Text>Last sync: {lastSync ? new Date(Number(lastSync)).toLocaleTimeString() : 'never'}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 24, gap: 8 },
  total: { fontSize: 24, fontWeight: '600' },
});
