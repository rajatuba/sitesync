import { usePreventRemove } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Alert, Keyboard, KeyboardAvoidingView, ScrollView, StyleSheet, Text, View, type TextInputProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { z } from 'zod';

import { diffFields } from '@/domain/diff';
import {
  CATEGORIES,
  PRIORITIES,
  STATUSES,
  inspectionFieldsSchema,
  type InspectionFields,
} from '@/domain/inspection';
import { useTranslation, type TranslationKey } from '@/i18n';
import { toIsoDate } from '@/ui/isoDate';
import { useTheme, type ThemeTokens } from '@/ui/theme';

import { Button } from './Button';
import { DateField } from './DateField';
import { FormTextField, type TextInputRef } from './FormTextField';
import { SegmentedControl } from './SegmentedControl';

type Field = keyof InspectionFields;
/** In the order they are on screen. Only these can be filled in wrongly. */
const TEXT_FIELDS = ['title', 'siteName', 'address', 'inspector', 'notes'] as const;
type TextField = (typeof TEXT_FIELDS)[number];

/** If it wasn't saved, the form stays open. Without an error, because the user chose not to. */
export type SubmitResult = { saved: true } | { saved: false; error?: string };

interface Props {
  /** Read once. A new inspection starts with the defaults. */
  initial?: InspectionFields;
  /** Gets valid, trimmed values. */
  onSubmit: (fields: InspectionFields) => Promise<SubmitResult>;
  /** Leaves the screen. */
  onSaved: () => void;
  /** The photos section. */
  photos: ReactNode;
  /** Something outside the fields would be lost too if the user left. */
  hasOtherChanges?: boolean;
  /** Saving has to wait, for example for a photo. */
  busy?: boolean;
}

/** Creates or edits an inspection. Asks before unsaved input is thrown away. */
export function InspectionForm({
  initial,
  onSubmit,
  onSaved,
  photos,
  hasOtherChanges = false,
  busy = false,
}: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { bottom } = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();

  const [start] = useState(() => initial ?? emptyFields());
  const [values, setValues] = useState(start);
  /** From the first failed Save on, errors follow what the user types. */
  const [showErrors, setShowErrors] = useState(false);
  const [submitError, setSubmitError] = useState<string>();
  const [status, setStatus] = useState<'editing' | 'saving' | 'saved'>('editing');
  /** Known at once, before the button is drawn as disabled, so a second tap does nothing. */
  const isSaving = useRef(false);
  const inputs = useRef<Partial<Record<TextField, TextInputRef | null>>>({});

  const parsed = inspectionFieldsSchema.safeParse(values);
  const errors = showErrors && !parsed.success ? errorKeys(parsed.error) : {};
  const hasChanges = hasOtherChanges || Object.keys(diffFields(start, values)).length > 0;

  const allowLeaving = usePreventRemove(
    status === 'saving' || (status === 'editing' && hasChanges),
    ({ repeat }) => {
      if (isSaving.current) return;
      Alert.alert(t('form.discard.title'), t('form.discard.message'), [
        { text: t('form.discard.keep'), style: 'cancel' },
        {
          text: t('form.discard.confirm'),
          style: 'destructive',
          onPress: () => {
            setStatus('saved');
            repeat();
          },
        },
      ]);
    },
  );

  async function save(): Promise<void> {
    if (isSaving.current) return;
    if (!parsed.success) {
      setShowErrors(true);
      const invalid = errorKeys(parsed.error);
      const first = TEXT_FIELDS.find((field) => invalid[field]);
      if (first) inputs.current[first]?.focus();
      return;
    }
    isSaving.current = true;
    Keyboard.dismiss();
    setSubmitError(undefined);
    setStatus('saving');
    let result: SubmitResult;
    try {
      result = await onSubmit(parsed.data);
    } catch (e) {
      console.error('Could not save the inspection', e);
      result = { saved: false, error: t('form.errors.saveFailed') };
    }
    if (result.saved) {
      setStatus('saved');
      allowLeaving();
      onSaved();
      return;
    }
    isSaving.current = false;
    setStatus('editing');
    setSubmitError(result.error);
  }

  function set<K extends Field>(field: K, value: InspectionFields[K]): void {
    setValues((current) => ({ ...current, [field]: value }));
  }

  const rows: TextRowContext = {
    start,
    errors,
    onChange: set,
    register: (field, input) => {
      inputs.current[field] = input;
    },
    focus: (field) => inputs.current[field]?.focus(),
  };

  function choice<K extends 'category' | 'status' | 'priority'>(
    field: K,
    options: readonly InspectionFields[K][],
    labelOf: (value: InspectionFields[K]) => string,
  ) {
    const label = t(`form.fields.${field}`);
    return (
      <View style={styles.group}>
        <Text style={styles.label}>{label}</Text>
        <SegmentedControl<InspectionFields[K]>
          label={label}
          options={options.map((value) => ({
            value,
            label: labelOf(value),
            accessibilityLabel: t('form.choiceLabel', { field: label, choice: labelOf(value) }),
          }))}
          value={values[field]}
          onChange={(value) => set(field, value)}
        />
      </View>
    );
  }

  const alert = submitError ?? (Object.keys(errors).length > 0 ? t('form.errors.check') : undefined);

  return (
    <KeyboardAvoidingView
      // Android already shrinks the window for the keyboard (measured in Expo Go), and padding would
      // then leave the same space free twice.
      behavior={process.env.EXPO_OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={headerHeight}
      style={styles.screen}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        style={styles.scroll}
        contentContainerStyle={styles.content}
      >
        <TextRow {...rows} field="title" required next="siteName" />
        <TextRow {...rows} field="siteName" required next="address" />
        <TextRow {...rows} field="address" next="inspector" autoComplete="off" />
        <TextRow {...rows} field="inspector" autoCapitalize="words" autoComplete="off" />
        {choice('category', CATEGORIES, (value) => t(`enums.category.${value}`))}
        {choice('status', STATUSES, (value) => t(`enums.status.${value}`))}
        {choice('priority', PRIORITIES, (value) => t(`enums.priority.${value}`))}
        <View style={styles.group}>
          <Text style={styles.label}>{t('form.fields.scheduledFor')}</Text>
          <DateField
            label={t('form.fields.scheduledFor')}
            value={values.scheduledFor}
            onChange={(value) => set('scheduledFor', value)}
          />
        </View>
        <TextRow {...rows} field="notes" multiline />
        <View style={styles.group}>
          <Text style={styles.label}>{t('photos.title')}</Text>
          {photos}
        </View>
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: bottom + theme.spacing.md }]}>
        {alert && (
          <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.alert}>
            {alert}
          </Text>
        )}
        <Button label={t('form.save')} disabled={busy || status !== 'editing'} onPress={() => void save()} />
      </View>
    </KeyboardAvoidingView>
  );
}

interface TextRowContext {
  /** What the fields hold when the form opens. */
  start: InspectionFields;
  errors: Partial<Record<Field, FieldError>>;
  onChange: (field: TextField, value: string) => void;
  register: (field: TextField, input: TextInputRef | null) => void;
  focus: (field: TextField) => void;
}

interface TextRowProps
  extends TextRowContext,
    Pick<TextInputProps, 'multiline' | 'autoCapitalize' | 'autoComplete'> {
  field: TextField;
  required?: boolean;
  /** Where the keyboard's Next key goes. */
  next?: TextField;
}

function TextRow({ field, required, next, start, errors, onChange, register, focus, ...input }: TextRowProps) {
  const { t } = useTranslation();
  const label = t(`form.fields.${field}`);
  const error = errors[field];
  return (
    <FormTextField
      {...input}
      ref={(ref) => register(field, ref)}
      label={required ? t('form.required', { field: label }) : label}
      // Not `value`: the form never changes the text itself, and writing back every keystroke can
      // move the cursor while the user types fast.
      defaultValue={start[field]}
      onChangeText={(text) => onChange(field, text)}
      error={error && t(error.key, { max: error.max })}
      {...(next && {
        returnKeyType: 'next',
        submitBehavior: 'submit',
        onSubmitEditing: () => focus(next),
      })}
    />
  );
}

function emptyFields(): InspectionFields {
  return {
    title: '',
    siteName: '',
    address: '',
    inspector: '',
    category: 'electrical',
    status: 'scheduled',
    priority: 'medium',
    scheduledFor: toIsoDate(new Date()),
    notes: '',
  };
}

interface FieldError {
  key: TranslationKey;
  /** The length limit, if that is what's wrong. */
  max: number;
}

/** The first error of each field. The schema's messages are translation keys. */
function errorKeys(error: z.ZodError): Partial<Record<Field, FieldError>> {
  const out: Partial<Record<Field, FieldError>> = {};
  for (const issue of error.issues) {
    out[issue.path[0] as Field] ??= {
      key: issue.message as TranslationKey,
      max: issue.code === 'too_big' ? Number(issue.maximum) : 0,
    };
  }
  return out;
}

const makeStyles = ({ colors, spacing, font }: ThemeTokens) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.bg },
    scroll: { flex: 1 },
    content: { gap: spacing.xl, padding: spacing.lg, paddingBottom: spacing.xl },
    group: { gap: spacing.sm },
    label: { ...font.label, color: colors.text },
    footer: {
      gap: spacing.sm,
      paddingTop: spacing.md,
      paddingHorizontal: spacing.lg,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
      backgroundColor: colors.surface,
    },
    alert: { ...font.label, color: colors.danger },
  });
