import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useTheme, type ThemeTokens } from '@/ui/theme';

import { Button } from './Button';

interface Props {
  title: string;
  hint: string;
  action?: { label: string; onPress: () => void };
}

/** Stands in for a list with nothing in it. Sits near the top, so an open keyboard doesn't hide it. */
export function EmptyState({ title, hint, action }: Props) {
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  return (
    <View style={styles.container}>
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      <Text style={styles.hint}>{hint}</Text>
      {action && <Button label={action.label} onPress={action.onPress} />}
    </View>
  );
}

const makeStyles = ({ colors, spacing, font }: ThemeTokens) =>
  StyleSheet.create({
    container: {
      alignItems: 'center',
      gap: spacing.md,
      paddingVertical: 64,
      paddingHorizontal: spacing.xl,
    },
    title: { ...font.heading, color: colors.text, textAlign: 'center' },
    hint: {
      ...font.body,
      maxWidth: 320,
      marginBottom: spacing.sm,
      color: colors.textMuted,
      textAlign: 'center',
    },
  });
