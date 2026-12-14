import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { InspectionFields } from '@/domain/inspection';
import { useTranslation } from '@/i18n';
import { excerpt, fieldText } from '@/ui/fieldText';
import { useTheme, type ThemeTokens } from '@/ui/theme';

import { FullTextToggle, ValueText } from './ValueText';

interface Props {
  title: string;
  hint?: string;
  /** The fields to list. With none, nothing is shown. */
  fields: (keyof InspectionFields)[];
  /** The values before the change: a long text is shown from where it starts to differ. */
  before: InspectionFields;
  after: InspectionFields;
}

/** Changed fields with their new values, for information only. */
export function ChangeList({ title, hint, fields, before, after }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  if (fields.length === 0) return null;
  return (
    <View style={styles.list}>
      <View style={styles.heading}>
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        {hint !== undefined && <Text style={styles.hint}>{hint}</Text>}
      </View>
      {fields.map((field) => (
        <Change
          key={field}
          label={t(`form.fields.${field}`)}
          before={fieldText(t, before, field)}
          after={fieldText(t, after, field)}
        />
      ))}
    </View>
  );
}

function Change({ label, before, after }: { label: string; before: string; after: string }) {
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const [expanded, setExpanded] = useState(false);
  const short = excerpt(after, before);
  return (
    <View>
      <Text style={styles.label}>{label}</Text>
      <ValueText value={expanded ? after : short} />
      {short !== after && <FullTextToggle expanded={expanded} onPress={() => setExpanded(!expanded)} />}
    </View>
  );
}

const makeStyles = ({ colors, spacing, radius, font }: ThemeTokens) =>
  StyleSheet.create({
    list: {
      gap: spacing.md,
      padding: spacing.lg,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      borderCurve: 'continuous',
    },
    heading: { gap: spacing.xs },
    title: { ...font.title, color: colors.text },
    hint: { ...font.secondary, color: colors.textMuted },
    label: { ...font.label, color: colors.textMuted },
  });
