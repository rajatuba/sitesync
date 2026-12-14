import { useMemo, type ComponentRef, type Ref } from 'react';
import { StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';

import { TOUCH_TARGET, useTheme, type ThemeTokens } from '@/ui/theme';

export type TextInputRef = ComponentRef<typeof TextInput>;

interface Props extends Omit<TextInputProps, 'style'> {
  ref?: Ref<TextInputRef>;
  label: string;
  /** Shown under the field, which is then outlined. */
  error?: string;
}

/** A labelled text input. With `multiline` it grows with its text. */
export function FormTextField({ ref, label, error, multiline, ...input }: Props) {
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  return (
    <View style={styles.group}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        {...input}
        ref={ref}
        multiline={multiline}
        accessibilityLabel={error ? `${label}. ${error}` : label}
        selectionColor={theme.colors.info}
        style={[styles.input, multiline && styles.multiline, error !== undefined && styles.invalid]}
      />
      {error !== undefined && (
        <Text accessibilityLiveRegion="polite" style={styles.error}>
          {error}
        </Text>
      )}
    </View>
  );
}

const makeStyles = ({ colors, spacing, radius, font }: ThemeTokens) =>
  StyleSheet.create({
    group: { gap: spacing.xs },
    label: { ...font.label, color: colors.text },
    // No lineHeight: on iOS it pushes a single-line input's text off centre.
    input: {
      minHeight: TOUCH_TARGET,
      paddingVertical: spacing.sm,
      paddingHorizontal: spacing.md,
      borderWidth: 1,
      borderColor: colors.surfaceAlt,
      borderRadius: radius.md,
      borderCurve: 'continuous',
      backgroundColor: colors.surfaceAlt,
      fontSize: font.body.fontSize,
      color: colors.text,
    },
    multiline: { minHeight: 120, textAlignVertical: 'top' },
    invalid: { borderColor: colors.danger },
    error: { ...font.secondary, color: colors.danger },
  });
