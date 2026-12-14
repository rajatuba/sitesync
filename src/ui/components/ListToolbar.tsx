import { router } from 'expo-router';
import { useMemo } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';

import { useTranslation } from '@/i18n';
import { useFiltersStore } from '@/ui/filtersStore';
import { useTheme, type ThemeTokens } from '@/ui/theme';

import { IconButton } from './IconButton';
import { SearchField } from './SearchField';

/** Search and filters of the inspection list, side by side. */
export function ListToolbar() {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const search = useFiltersStore((s) => s.query.search);
  const setSearch = useFiltersStore((s) => s.setSearch);
  const count = useFiltersStore((s) => s.activeCount());
  return (
    <View style={styles.toolbar}>
      <SearchField value={search} onChange={setSearch} />
      <IconButton
        icon="filter"
        count={count}
        label={count > 0 ? t('filters.openWithCount', { count }) : t('filters.open')}
        onPress={openFilters}
      />
    </View>
  );
}

/** Closes the keyboard first: on Android a sheet that opens over it can end up off its place. */
const openFilters = () => {
  Keyboard.dismiss();
  router.navigate('/filters');
};

const makeStyles = ({ colors, spacing }: ThemeTokens) =>
  StyleSheet.create({
    toolbar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingVertical: spacing.sm,
      paddingLeft: spacing.lg,
      paddingRight: spacing.xs,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      backgroundColor: colors.surface,
    },
  });
