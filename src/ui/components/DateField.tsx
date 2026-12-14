import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useMemo } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';

import { formatDate } from '@/i18n/format';
import { useTranslation } from '@/i18n';
import { fromIsoDate, toIsoDate } from '@/ui/isoDate';
import { TOUCH_TARGET, useTheme, type ThemeTokens } from '@/ui/theme';

import { Icon } from './Icon';

interface Props {
  /** Read by screen readers. */
  label: string;
  /** 'YYYY-MM-DD' */
  value: string;
  onChange: (value: string) => void;
}

/** Picks a calendar day with the system's own picker: a dialog on Android, a popover on iOS. */
export function DateField({ label, value, onChange }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const date = fromIsoDate(value);

  if (process.env.EXPO_OS === 'ios') {
    return (
      <View style={styles.ios}>
        <DateTimePicker
          accessibilityLabel={label}
          mode="date"
          display="compact"
          themeVariant={theme.scheme}
          value={date}
          onValueChange={(_event, next) => onChange(toIsoDate(next))}
        />
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('form.choiceLabel', { field: label, choice: formatDate(value) })}
      onPress={() => {
        Keyboard.dismiss();
        DateTimePickerAndroid.open({
          mode: 'date',
          value: date,
          onValueChange: (_event, next) => onChange(toIsoDate(next)),
        });
      }}
      style={({ pressed }) => [styles.field, pressed && styles.pressed]}
    >
      <Text style={styles.value}>{formatDate(value)}</Text>
      <Icon name="calendar" size={20} color={theme.colors.textMuted} />
    </Pressable>
  );
}

const makeStyles = ({ colors, spacing, radius, font }: ThemeTokens) =>
  StyleSheet.create({
    ios: { alignItems: 'flex-start' },
    field: {
      minHeight: TOUCH_TARGET,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingVertical: spacing.sm,
      paddingHorizontal: spacing.md,
      borderRadius: radius.md,
      borderCurve: 'continuous',
      backgroundColor: colors.surfaceAlt,
    },
    pressed: { opacity: 0.6 },
    value: { ...font.body, flex: 1, color: colors.text },
  });
