import { useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useLiveQuery } from '@/hooks/useLiveQuery';
import { useTranslation } from '@/i18n';
import {
  listRecentTargets,
  simulateRemoteEdit,
  type RemoteEditResult,
  type RemoteEditTarget,
} from '@/ui/remoteEdit';
import { TOUCH_TARGET, useTheme, type ThemeTokens } from '@/ui/theme';

import { Button } from './Button';
import { Icon } from './Icon';
import { SyncBadge } from './SyncBadge';

interface Props {
  disabled: boolean;
  /** Called with the result on screen, above the list of choices, which has just closed. */
  onDone: () => void;
}

/** Changes a random inspection, or one the user picks, on the mock server. */
export function RemoteEditPicker({ disabled, onDone }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<RemoteEditResult | null>(null);
  const running = useRef(false);

  async function run(target: RemoteEditTarget | 'random'): Promise<void> {
    if (running.current) return;
    running.current = true;
    setResult(await simulateRemoteEdit(target));
    setOpen(false);
    running.current = false;
    onDone();
  }

  return (
    <View style={styles.picker}>
      <Text style={styles.hint}>{t('network.remoteEdit.hint')}</Text>
      {result && (
        <Text accessibilityLiveRegion="polite" style={styles.result}>
          {resultText(result, t)}
        </Text>
      )}
      <Button
        variant="secondary"
        label={t('network.remoteEdit.random')}
        disabled={disabled}
        onPress={() => void run('random')}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open, disabled }}
        disabled={disabled}
        onPress={() => setOpen(!open)}
        style={({ pressed }) => [styles.toggle, pressed && styles.pressed, disabled && styles.disabled]}
      >
        <Text style={styles.toggleLabel}>{t('network.remoteEdit.choose')}</Text>
        <Icon name={open ? 'chevronUp' : 'chevronDown'} color={theme.colors.text} />
      </Pressable>
      {open && !disabled && <Choices onPick={(target) => void run(target)} />}
    </View>
  );
}

/** Read once each time it opens: rows that move by themselves would be easy to mistap. */
function Choices({ onPick }: { onPick: (target: RemoteEditTarget) => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { data: targets } = useLiveQuery(listRecentTargets, [], []);
  if (targets?.length === 0) {
    return <Text style={styles.hint}>{t('network.remoteEdit.noTargets')}</Text>;
  }
  return (
    <View style={styles.choices}>
      {targets?.map((target) => (
        <Pressable
          key={target.id}
          accessibilityRole="button"
          onPress={() => onPick(target)}
          style={({ pressed }) => [styles.choice, pressed && styles.pressed]}
        >
          <Text style={styles.choiceTitle}>{target.title}</Text>
          <View style={styles.choiceLine}>
            <Text style={styles.choiceSite}>{target.siteName}</Text>
            <SyncBadge status={target.syncStatus} />
          </View>
        </Pressable>
      ))}
    </View>
  );
}

function resultText(result: RemoteEditResult, t: ReturnType<typeof useTranslation>['t']): string {
  return 'title' in result
    ? t(`network.remoteEdit.${result.kind}`, { title: result.title })
    : t(`network.remoteEdit.${result.kind}`);
}

const makeStyles = ({ colors, spacing, radius, font }: ThemeTokens) =>
  StyleSheet.create({
    picker: { gap: spacing.sm },
    hint: { ...font.secondary, color: colors.textMuted },
    result: { ...font.body, color: colors.text },
    toggle: {
      minHeight: TOUCH_TARGET,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
      paddingVertical: spacing.sm,
      paddingHorizontal: spacing.md,
      borderRadius: radius.md,
      borderCurve: 'continuous',
      backgroundColor: colors.surfaceAlt,
    },
    toggleLabel: { ...font.title, flexShrink: 1, color: colors.text },
    pressed: { opacity: 0.75 },
    disabled: { opacity: 0.4 },
    choices: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
    choice: {
      minHeight: TOUCH_TARGET,
      justifyContent: 'center',
      gap: spacing.xs,
      paddingVertical: spacing.sm,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    choiceTitle: { ...font.label, color: colors.text },
    choiceLine: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.xs,
    },
    choiceSite: { ...font.secondary, flexShrink: 1, color: colors.textMuted },
  });
