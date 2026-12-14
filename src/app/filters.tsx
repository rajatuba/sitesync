import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { SortKey } from '@/data/inspectionsRepo';
import { PRIORITIES, STATUSES, SYNC_STATUSES } from '@/domain/inspection';
import { useTranslation } from '@/i18n';
import { Chip } from '@/ui/components/Chip';
import { FilterResultsFooter } from '@/ui/components/FilterResultsFooter';
import { SegmentedControl } from '@/ui/components/SegmentedControl';
import { SheetBody } from '@/ui/components/SheetBody';
import { SheetGrabber } from '@/ui/components/SheetGrabber';
import { useFiltersStore } from '@/ui/filtersStore';
import { TOUCH_TARGET, useTheme, type ThemeTokens } from '@/ui/theme';

const SORT_KEYS: readonly SortKey[] = ['updated_desc', 'scheduled_asc', 'priority_desc'];

/** Filters and sort order of the inspection list. Every change applies at once, behind the sheet. */
export default function FiltersScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const query = useFiltersStore((s) => s.query);
  const { toggleStatus, togglePriority, toggleSyncStatus, setSort, clearFilters } =
    useFiltersStore.getState();
  const hasFilters = useFiltersStore((s) => s.activeCount() > 0);

  return (
    <SheetBody>
      <SheetGrabber />
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>
          {t('filters.title')}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: !hasFilters }}
          disabled={!hasFilters}
          onPress={clearFilters}
          style={({ pressed }) => [
            styles.clear,
            pressed && styles.clearPressed,
            !hasFilters && styles.clearDisabled,
          ]}
        >
          <Text style={styles.clearLabel}>{t('filters.clearAll')}</Text>
        </Pressable>
      </View>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <ChipGroup
          title={t('filters.status')}
          options={STATUSES.map((value) => ({ value, label: t(`enums.status.${value}`) }))}
          selected={query.statuses}
          onToggle={toggleStatus}
        />
        <ChipGroup
          title={t('filters.priority')}
          options={PRIORITIES.map((value) => ({ value, label: t(`enums.priority.${value}`) }))}
          selected={query.priorities}
          onToggle={togglePriority}
        />
        <ChipGroup
          title={t('filters.syncState')}
          options={SYNC_STATUSES.map((value) => ({ value, label: t(`sync.status.${value}`) }))}
          selected={query.syncStatuses}
          onToggle={toggleSyncStatus}
        />
        <View style={styles.group}>
          <Text accessibilityRole="header" style={styles.groupTitle}>
            {t('filters.sortBy')}
          </Text>
          <SegmentedControl
            label={t('filters.sortBy')}
            options={SORT_KEYS.map((value) => {
              const label = t(`filters.sort.${value}`);
              return {
                value,
                label,
                accessibilityLabel: t('filters.choiceLabel', {
                  group: t('filters.sortBy'),
                  choice: label,
                }),
              };
            })}
            value={query.sort}
            onChange={setSort}
          />
        </View>
      </ScrollView>
      <FilterResultsFooter />
    </SheetBody>
  );
}

interface ChipGroupProps<T extends string> {
  title: string;
  options: { value: T; label: string }[];
  selected: T[];
  onToggle: (value: T) => void;
}

function ChipGroup<T extends string>({ title, options, selected, onToggle }: ChipGroupProps<T>) {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  return (
    <View style={styles.group}>
      <Text accessibilityRole="header" style={styles.groupTitle}>
        {title}
      </Text>
      <View style={styles.chips}>
        {options.map(({ value, label }) => (
          <Chip
            key={value}
            label={label}
            accessibilityLabel={t('filters.choiceLabel', { group: title, choice: label })}
            selected={selected.includes(value)}
            onPress={() => onToggle(value)}
          />
        ))}
      </View>
    </View>
  );
}

const makeStyles = ({ colors, spacing, radius, font }: ThemeTokens) =>
  StyleSheet.create({
    header: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'space-between',
      // SheetGrabber takes up this room on Android.
      paddingTop: process.env.EXPO_OS === 'android' ? 0 : spacing.lg,
      paddingBottom: spacing.xs,
      paddingLeft: spacing.lg,
      paddingRight: spacing.xs,
    },
    title: { ...font.heading, color: colors.text },
    clear: {
      minHeight: TOUCH_TARGET,
      justifyContent: 'center',
      paddingVertical: spacing.xs,
      paddingHorizontal: spacing.md,
      borderRadius: radius.md,
      borderCurve: 'continuous',
    },
    clearPressed: { backgroundColor: colors.surfaceAlt },
    clearDisabled: { opacity: 0.4 },
    clearLabel: { ...font.label, color: colors.text },
    scroll: { flex: 1 },
    content: {
      gap: spacing.xl,
      paddingTop: spacing.xs,
      paddingBottom: spacing.xl,
      paddingHorizontal: spacing.lg,
    },
    group: { gap: spacing.sm },
    groupTitle: { ...font.label, color: colors.textMuted },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  });
