import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useLiveQuery } from '@/hooks/useLiveQuery';
import { useTranslation } from '@/i18n';
import { getServices } from '@/services';
import type { Resolution } from '@/sync/conflicts';
import { Button } from '@/ui/components/Button';
import {
  EditConflict,
  LocalDeleteConflict,
  RemoteDeleteConflict,
  type Warning,
} from '@/ui/components/ConflictBodies';
import { EmptyState } from '@/ui/components/EmptyState';
import {
  chosenValues,
  isSameReview,
  loadConflictReview,
  type Choices,
  type ConflictReview,
} from '@/ui/conflictReview';
import { useTheme, type ThemeTokens } from '@/ui/theme';

/** Lets the user decide what to keep when an inspection changed here and on the server (TRD §6). */
export default function ConflictScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  // The key starts over for another id, so nothing chosen for one inspection applies to the next.
  return <ResolveConflict key={id} id={id} />;
}

function ResolveConflict({ id }: { id: string }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { bottom } = useSafeAreaInsets();
  const navigation = useNavigation();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

  const { data, loading } = useLiveQuery(
    (db) => loadConflictReview(db, id),
    [id],
    ['conflicts', 'inspections', 'photos'],
  );
  /** What is on screen, and so what the user decides about. */
  const [review, setReview] = useState<ConflictReview | null>(null);
  const [choices, setChoices] = useState<Choices>({});
  /** The review was replaced while open. Until the user has gone to look, nothing can be saved. */
  const [changed, setChanged] = useState(false);
  const [failed, setFailed] = useState(false);
  const [resolving, setResolving] = useState(false);
  /**
   * From the tap on a decision until it is applied or cancelled. Known at once, before the buttons
   * are drawn as disabled, so a second tap in the same moment is ignored.
   */
  const isDeciding = useRef(false);

  // While resolving, the screen stays as it was: the conflict vanishes just before it closes.
  if (!resolving && data && !(review && isSameReview(data, review))) {
    setReview(data);
    setChoices({});
    setFailed(false);
    setChanged(review !== null);
  }

  function decide(shown: ConflictReview, resolution: Resolution, warning?: Warning): void {
    if (isDeciding.current) return;
    isDeciding.current = true;
    if (!warning) {
      void resolve(shown, resolution);
      return;
    }
    Alert.alert(warning.title, `${warning.lost} ${t('conflict.cannotUndo')}`, [
      {
        text: t('conflict.cancel'),
        style: 'cancel',
        onPress: () => {
          isDeciding.current = false;
        },
      },
      { text: warning.action, style: 'destructive', onPress: () => void resolve(shown, resolution) },
    ]);
  }

  async function resolve(shown: ConflictReview, resolution: Resolution): Promise<void> {
    setResolving(true);
    setFailed(false);
    try {
      const { db, resolveConflict } = getServices();
      // If it just changed, the decision was about something else: let the user see it first.
      const current = await loadConflictReview(db, id);
      if (current && isSameReview(current, shown)) {
        await resolveConflict(id, resolution);
        // The user may have left already, and then going back would close the screen below.
        if (navigation.isFocused()) close();
        return;
      }
    } catch (e) {
      console.error(`Could not resolve the conflict of ${id}`, e);
      setFailed(true);
    }
    isDeciding.current = false;
    setResolving(false);
  }

  if (data === undefined && !loading) {
    return <Message title={t('conflict.loadFailedTitle')} hint={t('conflict.loadFailedHint')} />;
  }
  if (data === null && !resolving) {
    return <Message title={t('conflict.goneTitle')} hint={t('conflict.goneHint')} />;
  }
  if (!review) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={theme.colors.text} />
      </View>
    );
  }

  const blocked = resolving || changed;
  const onResolve = (resolution: Resolution, warning?: Warning) => decide(review, resolution, warning);
  const hasFooter = review.kind === 'edit' || changed || failed;

  return (
    <View style={styles.screen}>
      <ScrollView
        ref={scroll}
        style={styles.scroll}
        contentContainerStyle={[styles.content, !hasFooter && { paddingBottom: bottom + theme.spacing.xl }]}
      >
        <View>
          <Text accessibilityRole="header" style={styles.title}>
            {review.title}
          </Text>
          <Text style={styles.site}>{review.siteName}</Text>
        </View>
        {review.kind === 'edit' && (
          <EditConflict
            review={review}
            choices={choices}
            onChange={(next) => {
              if (!resolving) setChoices(next);
            }}
          />
        )}
        {review.kind === 'deleted_remotely' && (
          <RemoteDeleteConflict review={review} disabled={blocked} onResolve={onResolve} />
        )}
        {review.kind === 'delete_vs_edit' && (
          <LocalDeleteConflict review={review} disabled={blocked} onResolve={onResolve} />
        )}
      </ScrollView>
      {hasFooter && (
        <View style={[styles.footer, { paddingBottom: bottom + theme.spacing.md }]}>
          {(changed || failed) && (
            <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.alert}>
              {t(changed ? 'conflict.changed' : 'conflict.resolveFailed')}
            </Text>
          )}
          {changed ? (
            <Button
              label={t('conflict.showChanged')}
              onPress={() => {
                setChanged(false);
                scroll.current?.scrollTo({ y: 0 });
              }}
            />
          ) : (
            review.kind === 'edit' && (
              <Button
                label={t('conflict.edit.save')}
                disabled={resolving}
                onPress={() => onResolve({ kind: 'apply', values: chosenValues(review, choices) })}
              />
            )
          )}
        </View>
      )}
    </View>
  );
}

function close(): void {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/** Replaces the whole screen when there is nothing to decide. */
function Message({ title, hint }: { title: string; hint: string }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  return (
    <ScrollView style={styles.screen}>
      <EmptyState title={title} hint={hint} action={{ label: t('conflict.close'), onPress: close }} />
    </ScrollView>
  );
}

const makeStyles = ({ colors, spacing, font }: ThemeTokens) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.bg },
    loading: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.bg,
    },
    scroll: { flex: 1 },
    content: { gap: spacing.xl, padding: spacing.lg, paddingBottom: spacing.xl },
    title: { ...font.heading, color: colors.text },
    site: { ...font.secondary, color: colors.textMuted },
    footer: {
      gap: spacing.md,
      paddingTop: spacing.md,
      paddingHorizontal: spacing.lg,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
      backgroundColor: colors.surface,
    },
    alert: { ...font.label, color: colors.danger },
  });
