import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useTranslation } from '@/i18n';
import { useTheme, type ThemeTokens } from '@/ui/theme';

import { SheetGrabber } from './SheetGrabber';

/** Temporary: fills a route whose screen isn't built yet. Delete it with the last such route. */
export function PlaceholderScreen({ title, sheet = false }: { title: string; sheet?: boolean }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  return (
    <View style={styles.screen}>
      {sheet && <SheetGrabber />}
      <View style={styles.content}>
        {sheet && (
          <Text accessibilityRole="header" style={styles.title}>
            {title}
          </Text>
        )}
        <Text style={styles.text}>{t('common.comingSoon')}</Text>
      </View>
    </View>
  );
}

const makeStyles = ({ colors, spacing, font }: ThemeTokens) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.surface },
    content: { gap: spacing.sm, padding: spacing.lg },
    title: { ...font.heading, color: colors.text },
    text: { ...font.body, color: colors.textMuted },
  });
