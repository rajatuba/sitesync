import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { threeWayMerge } from '@/domain/diff';
import { useTranslation } from '@/i18n';
import type { Resolution } from '@/sync/conflicts';
import { changedFields, type Choices, type ReviewOf, type Side } from '@/ui/conflictReview';
import { fieldText } from '@/ui/fieldText';
import { useTheme, type ThemeTokens } from '@/ui/theme';

import { Button } from './Button';
import { ChangeList } from './ChangeList';
import { FieldDiffCard } from './FieldDiffCard';
import { SegmentedControl } from './SegmentedControl';

interface EditConflictProps {
  review: ReviewOf<'edit'>;
  choices: Choices;
  onChange: (choices: Choices) => void;
}

/** One card per field changed on both sides, then what is kept without asking. */
export function EditConflict({ review, choices, onChange }: EditConflictProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { base, local, server } = review;
  const { conflicts, autoFromRemote } = threeWayMerge(base, local, server);
  const onlyLocal = changedFields(base, local).filter((field) => server[field] === base[field]);

  // None are left if a later edit made both sides agree.
  const hasChoices = conflicts.length > 0;
  const sides = conflicts.map(({ field }) => choices[field] ?? 'local');
  const common: Side | 'mixed' = sides.every((side) => side === sides[0]) ? sides[0] : 'mixed';
  const keepAll = (side: Side | 'mixed') => {
    if (side !== 'mixed') onChange(Object.fromEntries(conflicts.map(({ field }) => [field, side])));
  };

  return (
    <>
      <Text style={styles.text}>
        {hasChoices
          ? t('conflict.edit.intro', { count: conflicts.length })
          : t('conflict.edit.nothingToChoose')}
      </Text>
      {hasChoices && (
        <SegmentedControl<Side | 'mixed'>
          label={t('conflict.edit.allFields')}
          options={[
            { value: 'local', label: t('conflict.edit.keepAllMine') },
            { value: 'remote', label: t('conflict.edit.keepAllServer') },
          ]}
          value={common}
          onChange={keepAll}
        />
      )}
      {conflicts.map(({ field }) => (
        <FieldDiffCard
          key={field}
          label={t(`form.fields.${field}`)}
          local={fieldText(t, local, field)}
          remote={fieldText(t, server, field)}
          selected={choices[field] ?? 'local'}
          onSelect={(side) => onChange({ ...choices, [field]: side })}
        />
      ))}
      <ChangeList
        title={t('conflict.edit.autoTitle')}
        hint={hasChoices ? t('conflict.edit.autoHint') : undefined}
        fields={autoFromRemote}
        before={base}
        after={server}
      />
      <ChangeList
        title={t('conflict.edit.ownTitle')}
        hint={hasChoices ? t('conflict.edit.ownHint') : undefined}
        fields={onlyLocal}
        before={base}
        after={local}
      />
    </>
  );
}

/** Shown for confirmation before a decision that loses data. */
export interface Warning {
  title: string;
  lost: string;
  /** The button that goes ahead. */
  action: string;
}

interface DeleteConflictProps<K extends 'deleted_remotely' | 'delete_vs_edit'> {
  review: ReviewOf<K>;
  disabled: boolean;
  onResolve: (resolution: Resolution, warning?: Warning) => void;
}

/** The server deleted what the user edited. */
export function RemoteDeleteConflict({
  review: { base, local, photoCount },
  disabled,
  onResolve,
}: DeleteConflictProps<'deleted_remotely'>) {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const discard = t('conflict.deletedRemotely.discard');
  const lost = [
    t('conflict.deletedRemotely.discardHint'),
    ...(photoCount > 0 ? [t('conflict.deletedRemotely.discardPhotos', { count: photoCount })] : []),
  ].join(' ');
  return (
    <>
      <Text style={styles.text}>{t('conflict.deletedRemotely.intro')}</Text>
      <ChangeList
        title={t('conflict.deletedRemotely.changes')}
        fields={changedFields(base, local)}
        before={base}
        after={local}
      />
      <Action
        label={t('conflict.deletedRemotely.restore')}
        hint={t('conflict.deletedRemotely.restoreHint')}
        disabled={disabled}
        onPress={() => onResolve({ kind: 'restore' })}
      />
      <Action
        label={discard}
        hint={lost}
        danger
        disabled={disabled}
        onPress={() =>
          onResolve(
            { kind: 'discard' },
            { title: t('conflict.deletedRemotely.confirm'), lost, action: discard },
          )
        }
      />
    </>
  );
}

/** The user deleted what the server changed. */
export function LocalDeleteConflict({
  review: { base, local, server },
  disabled,
  onResolve,
}: DeleteConflictProps<'delete_vs_edit'>) {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const serverChanges = changedFields(base, server);
  // Edits made before the delete that never reached the server. The device still has them.
  const unsynced = changedFields(base, local).filter((field) => local[field] !== server[field]);

  const keep = t('conflict.deleteVsEdit.keepServer');
  const keepHint = t('conflict.deleteVsEdit.keepServerHint');
  const keepLoses = t('conflict.deleteVsEdit.keepServerLoses');
  const remove = t('conflict.deleteVsEdit.deleteAnyway');
  const removeHint = t('conflict.deleteVsEdit.deleteAnywayHint');
  return (
    <>
      <Text style={styles.text}>{t('conflict.deleteVsEdit.intro')}</Text>
      {serverChanges.length === 0 && (
        <Text style={styles.text}>{t('conflict.deleteVsEdit.noServerChanges')}</Text>
      )}
      <ChangeList
        title={t('conflict.deleteVsEdit.serverChanges')}
        fields={serverChanges}
        before={base}
        after={server}
      />
      <ChangeList
        title={t('conflict.deleteVsEdit.yourChanges')}
        fields={unsynced}
        before={base}
        after={local}
      />
      <Action
        label={keep}
        hint={unsynced.length > 0 ? `${keepHint} ${keepLoses}` : keepHint}
        disabled={disabled}
        onPress={() =>
          onResolve(
            { kind: 'keep_server' },
            unsynced.length > 0
              ? { title: t('conflict.deleteVsEdit.confirmKeepServer'), lost: keepLoses, action: keep }
              : undefined,
          )
        }
      />
      <Action
        label={remove}
        hint={removeHint}
        danger
        disabled={disabled}
        onPress={() =>
          onResolve(
            { kind: 'delete_anyway' },
            { title: t('conflict.deleteVsEdit.confirmDelete'), lost: removeHint, action: remove },
          )
        }
      />
    </>
  );
}

interface ActionProps {
  label: string;
  /** What happens, and what is lost. */
  hint: string;
  danger?: boolean;
  disabled: boolean;
  onPress: () => void;
}

function Action({ label, hint, danger = false, disabled, onPress }: ActionProps) {
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  return (
    <View style={styles.action}>
      <Text style={styles.text}>{hint}</Text>
      <Button
        label={label}
        variant={danger ? 'danger' : 'primary'}
        disabled={disabled}
        onPress={onPress}
      />
    </View>
  );
}

const makeStyles = ({ colors, spacing, font }: ThemeTokens) =>
  StyleSheet.create({
    text: { ...font.body, color: colors.text },
    action: { gap: spacing.sm },
  });
