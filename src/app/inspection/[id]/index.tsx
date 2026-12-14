import { router, Stack, useIsFocused, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EDITABLE_FIELDS, type InspectionFields } from '@/domain/inspection';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { t, useTranslation } from '@/i18n';
import { formatSyncError } from '@/i18n/format';
import { getServices } from '@/services';
import { Button } from '@/ui/components/Button';
import { EmptyState } from '@/ui/components/EmptyState';
import { IconButton } from '@/ui/components/IconButton';
import { OfflineBanner } from '@/ui/components/OfflineBanner';
import { PhotoStrip } from '@/ui/components/PhotoStrip';
import { SyncBadge } from '@/ui/components/SyncBadge';
import { fieldText } from '@/ui/fieldText';
import { loadInspectionDetail, type InspectionDetail } from '@/ui/inspectionDetail';
import { simulateRemoteEdit } from '@/ui/remoteEdit';
import { useSnackbar } from '@/ui/snackbarStore';
import { useTheme, type ThemeTokens } from '@/ui/theme';

/** The title and site are shown as the heading, so the list below leaves them out. */
const LISTED_FIELDS = EDITABLE_FIELDS.filter((field) => field !== 'title' && field !== 'siteName');

/** One inspection with its photos and sync state, and what the user can do about that state. */
export default function InspectionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  // The key starts over for another id, so nothing seen for one inspection applies to the next.
  return <Inspection key={id} id={id} />;
}

function Inspection({ id }: { id: string }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { bottom } = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const { data, loading } = useLiveQuery(
    (db) => loadInspectionDetail(db, id),
    [id],
    ['inspections', 'outbox', 'conflicts'],
  );
  /** The inspection was on screen once, so its disappearing means it was deleted. */
  const [wasShown, setWasShown] = useState(false);
  if (data && !wasShown) setWasShown(true);
  /** Set while this screen deletes it, so that isn't reported as a deletion from elsewhere. */
  const isDeleting = useRef(false);
  const isGone = !loading && data === null && wasShown;

  // Deleted elsewhere: on the server, or by the conflict screen's Discard. Says so and leaves.
  useEffect(() => {
    if (!isGone || !isFocused || isDeleting.current) return;
    useSnackbar.getState().show({ message: t('detail.goneTitle') });
    close();
  }, [isGone, isFocused, t]);

  if (data) {
    return (
      <View style={styles.screen}>
        <Stack.Screen
          options={{
            headerRight: () => (
              <IconButton
                icon="edit"
                label={t('detail.edit')}
                onPress={() => router.navigate({ pathname: '/inspection/[id]/edit', params: { id } })}
              />
            ),
          }}
        />
        <OfflineBanner />
        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: bottom + theme.spacing.xl }]}>
          <View>
            <Text accessibilityRole="header" style={styles.title}>
              {data.inspection.title}
            </Text>
            <Text style={styles.site}>{data.inspection.siteName}</Text>
          </View>
          <SyncCard detail={data} />
          <Section title={t('detail.details')}>
            {LISTED_FIELDS.map((field) => (
              <FieldRow key={field} fields={data.inspection} field={field} />
            ))}
          </Section>
          <Section title={t('photos.title')}>
            <PhotoStrip inspectionId={id} />
          </Section>
          <Button
            variant="danger"
            label={t('detail.delete')}
            onPress={() => confirmDelete(id, isDeleting)}
          />
          <DebugSection detail={data} />
        </ScrollView>
      </View>
    );
  }
  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={theme.colors.text} />
      </View>
    );
  }
  return (
    <ScrollView style={styles.screen}>
      <EmptyState
        title={t(wasShown ? 'detail.goneTitle' : 'detail.notFoundTitle')}
        hint={t(wasShown ? 'detail.goneHint' : 'detail.notFoundHint')}
        action={{ label: t('detail.back'), onPress: close }}
      />
    </ScrollView>
  );
}

function close(): void {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

function confirmDelete(id: string, isDeleting: { current: boolean }): void {
  Alert.alert(t('detail.confirmDelete'), t('detail.confirmDeleteMessage'), [
    { text: t('common.cancel'), style: 'cancel' },
    {
      text: t('common.delete'),
      style: 'destructive',
      onPress: () => {
        if (isDeleting.current) return;
        isDeleting.current = true;
        void deleteNow(id, isDeleting);
      },
    },
  ]);
}

/** Skips the undo window: the user has already confirmed. */
async function deleteNow(id: string, isDeleting: { current: boolean }): Promise<void> {
  const { commands } = getServices();
  try {
    await commands.softDeleteInspection(id);
  } catch (e) {
    console.error(`Could not delete inspection ${id}`, e);
    isDeleting.current = false;
    useSnackbar.getState().show({ message: t('detail.deleteFailed') });
    return;
  }
  close();
  // If this fails, the sync engine commits the delete once the undo window has passed.
  await commands.commitDelete(id).catch((e: unknown) =>
    console.error(`Could not commit the delete of inspection ${id}; the next sync will`, e),
  );
}

/** The sync state, why it is so, and the one action that helps (PRD S1). */
function SyncCard({ detail }: { detail: InspectionDetail }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { inspection, attempts, conflictKind } = detail;
  const { id, syncStatus, lastError, serverVersion } = inspection;
  const retrying = syncStatus === 'pending' && lastError !== null;

  const lines: string[] = [];
  if (syncStatus === 'failed') {
    if (lastError) lines.push(formatSyncError(lastError, t));
    if (attempts > 0) lines.push(t('sync.gaveUp', { count: attempts }));
  } else if (retrying && attempts > 0) {
    lines.push(t('sync.tried', { count: attempts }));
  } else if (syncStatus === 'conflict' && conflictKind) {
    lines.push(t(`sync.conflictKind.${conflictKind}`));
  }
  if (serverVersion === null && syncStatus !== 'conflict') lines.push(t('detail.neverUploaded'));

  return (
    <Section title={t('detail.syncTitle')}>
      <View style={styles.card}>
        <View style={styles.badge}>
          <SyncBadge status={syncStatus} retrying={retrying} />
        </View>
        {lines.map((line) => (
          <Text key={line} style={syncStatus === 'failed' ? styles.error : styles.body}>
            {line}
          </Text>
        ))}
        {syncStatus === 'failed' && <Button label={t('common.retry')} onPress={() => retry(id)} />}
        {syncStatus === 'conflict' && (
          <Button
            label={t('detail.resolve')}
            onPress={() => router.navigate({ pathname: '/conflict/[id]', params: { id } } as Href)}
          />
        )}
      </View>
    </Section>
  );
}

function retry(id: string): void {
  getServices()
    .commands.retry(id)
    .catch((e: unknown) => {
      console.error(`Could not retry inspection ${id}`, e);
      Alert.alert(t('sync.retryErrorTitle'), t('sync.retryErrorMessage'));
    });
}

function FieldRow({ fields, field }: { fields: InspectionFields; field: keyof InspectionFields }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const value = fieldText(t, fields, field);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{t(`form.fields.${field}`)}</Text>
      <Text selectable style={value === '' ? styles.muted : styles.body}>
        {value === '' ? t('detail.empty') : value}
      </Text>
    </View>
  );
}

/** Lets a reviewer cause a conflict with this inspection (PRD N3). */
function DebugSection({ detail }: { detail: InspectionDetail }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const [busy, setBusy] = useState(false);
  const { id, title, siteName, syncStatus, serverVersion } = detail.inspection;
  const available = serverVersion !== null;

  async function run(): Promise<void> {
    setBusy(true);
    const result = await simulateRemoteEdit({ id, title, siteName, syncStatus });
    setBusy(false);
    useSnackbar.getState().show({
      message:
        result.kind === 'done' || result.kind === 'gone'
          ? t(`network.remoteEdit.${result.kind}`, { title: result.title })
          : t(`network.remoteEdit.${result.kind}`),
    });
    // Brings the change here at once, unless the app is offline.
    if (result.kind === 'done') getServices().engine.requestSync('manual');
  }

  return (
    <Section title={t('detail.debugTitle')}>
      <Text style={styles.muted}>{t(available ? 'detail.remoteEditHint' : 'detail.remoteEditUnavailable')}</Text>
      <Button
        variant="secondary"
        label={t('detail.remoteEdit')}
        disabled={!available || busy}
        onPress={() => void run()}
      />
    </Section>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.sectionTitle}>
        {title}
      </Text>
      {children}
    </View>
  );
}

const makeStyles = ({ colors, spacing, radius, font }: ThemeTokens) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.bg },
    centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
    content: { gap: spacing.xl, padding: spacing.lg },
    title: { ...font.heading, color: colors.text },
    site: { ...font.secondary, color: colors.textMuted },
    section: { gap: spacing.md },
    sectionTitle: { ...font.label, color: colors.textMuted },
    card: {
      gap: spacing.md,
      padding: spacing.lg,
      borderRadius: radius.md,
      borderCurve: 'continuous',
      backgroundColor: colors.surfaceAlt,
    },
    badge: { flexDirection: 'row' },
    field: { gap: 2 },
    label: { ...font.label, color: colors.text },
    body: { ...font.body, color: colors.text },
    muted: { ...font.body, color: colors.textMuted },
    error: { ...font.body, color: colors.danger },
  });
