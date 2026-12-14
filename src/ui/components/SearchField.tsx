import { useMemo } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { useTranslation } from '@/i18n';
import { TOUCH_TARGET, useTheme, type ThemeTokens } from '@/ui/theme';

import { Icon } from './Icon';

interface Props {
  value: string;
  onChange: (text: string) => void;
}

export function SearchField({ value, onChange }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  return (
    <View style={styles.field}>
      <Icon name="search" size={20} color={theme.colors.textMuted} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={t('list.searchPlaceholder')}
        placeholderTextColor={theme.colors.textMuted}
        accessibilityLabel={t('list.searchLabel')}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        selectionColor={theme.colors.info}
        style={styles.input}
      />
      {value !== '' && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('list.clearSearch')}
          onPress={() => onChange('')}
          style={styles.clear}
        >
          <Icon name="close" size={20} color={theme.colors.textMuted} />
        </Pressable>
      )}
    </View>
  );
}

const makeStyles = ({ colors, spacing, radius, font }: ThemeTokens) =>
  StyleSheet.create({
    field: {
      flex: 1,
      minHeight: TOUCH_TARGET,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingLeft: spacing.md,
      borderRadius: radius.md,
      borderCurve: 'continuous',
      backgroundColor: colors.surfaceAlt,
    },
    // No lineHeight: on iOS it pushes a single-line input's text off centre.
    input: {
      flex: 1,
      alignSelf: 'stretch',
      paddingVertical: 0,
      paddingRight: spacing.sm,
      fontSize: font.body.fontSize,
      color: colors.text,
    },
    clear: {
      width: TOUCH_TARGET,
      height: TOUCH_TARGET,
      marginLeft: -spacing.sm,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
