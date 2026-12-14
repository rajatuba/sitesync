import { router } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useInspectionList } from '@/hooks/useInspectionList';
import { useTranslation } from '@/i18n';
import { useTheme, type ThemeTokens } from '@/ui/theme';

import { Button } from './Button';

/** Bottom of the filter sheet: says how many inspections the list shows, and closes the sheet. */
export function FilterResultsFooter() {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { bottom } = useSafeAreaInsets();
  const count = useInspectionList()?.items.length;

  let label = t('filters.show');
  if (count === 0) label = t('filters.showNone');
  else if (count !== undefined) label = t('filters.showCount', { count });

  return (
    <View style={[styles.footer, { paddingBottom: bottom + theme.spacing.md }]}>
      <Button label={label} onPress={closeSheet} />
    </View>
  );
}

/** Unlike router.back(), does nothing the second time when tapped twice. */
const closeSheet = () => router.dismissTo('/');

const makeStyles = ({ colors, spacing }: ThemeTokens) =>
  StyleSheet.create({
    footer: {
      paddingTop: spacing.md,
      paddingHorizontal: spacing.lg,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
  });
