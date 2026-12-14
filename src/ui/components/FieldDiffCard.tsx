import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { useTranslation } from '@/i18n';
import type { Side } from '@/ui/conflictReview';
import { excerpt } from '@/ui/fieldText';
import { TOUCH_TARGET, useTheme, type ThemeTokens } from '@/ui/theme';

import { Icon } from './Icon';
import { FullTextToggle, ValueText } from './ValueText';

/** Narrower than this, at the default text size, the two values go one above the other. */
const SIDE_BY_SIDE_WIDTH = 400;

interface Props {
  /** The field's name. */
  label: string;
  /** The values as the user reads them; '' is shown as "Empty". */
  local: string;
  remote: string;
  selected: Side;
  onSelect: (side: Side) => void;
}

/** One field changed on both sides: the user picks the value to keep. */
export function FieldDiffCard({ label, local, remote, selected, onSelect }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { width, fontScale } = useWindowDimensions();
  const [expanded, setExpanded] = useState(false);

  const short = { local: excerpt(local, remote), remote: excerpt(remote, local) };
  const isLong = short.local !== local || short.remote !== remote;
  const values = expanded ? { local, remote } : short;
  const stacked = isLong || width / fontScale < SIDE_BY_SIDE_WIDTH;

  const option = (side: Side, name: string) => {
    const checked = selected === side;
    return (
      <Pressable
        accessibilityRole="radio"
        accessibilityLabel={t('conflict.choiceLabel', {
          field: label,
          side: name,
          value: values[side] || t('conflict.empty'),
        })}
        accessibilityState={{ checked }}
        onPress={() => onSelect(side)}
        style={({ pressed }) => [
          styles.option,
          !stacked && styles.half,
          checked && styles.checked,
          pressed && styles.pressed,
        ]}
      >
        <View style={styles.optionHeader}>
          <Icon
            name={checked ? 'radioOn' : 'radioOff'}
            size={20}
            color={checked ? theme.colors.primary : theme.colors.textMuted}
          />
          <Text style={styles.side}>{name}</Text>
        </View>
        <ValueText value={values[side]} />
      </Pressable>
    );
  };

  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.label}>
        {label}
      </Text>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={label}
        style={[styles.options, !stacked && styles.sideBySide]}
      >
        {option('local', t('conflict.yours'))}
        {option('remote', t('conflict.server'))}
      </View>
      {isLong && <FullTextToggle expanded={expanded} onPress={() => setExpanded(!expanded)} />}
    </View>
  );
}

const makeStyles = ({ colors, spacing, radius, font }: ThemeTokens) =>
  StyleSheet.create({
    card: { gap: spacing.sm },
    label: { ...font.title, color: colors.text },
    options: { gap: spacing.sm },
    sideBySide: { flexDirection: 'row' },
    option: {
      minHeight: TOUCH_TARGET,
      gap: spacing.xs,
      padding: spacing.md,
      // Always this wide, so nothing moves when the choice changes.
      borderWidth: 2,
      borderColor: colors.border,
      borderRadius: radius.md,
      borderCurve: 'continuous',
      backgroundColor: colors.surface,
    },
    half: { flex: 1 },
    checked: { borderColor: colors.primary, backgroundColor: colors.surfaceAlt },
    pressed: { opacity: 0.75 },
    optionHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    side: { ...font.label, flexShrink: 1, color: colors.text },
  });
