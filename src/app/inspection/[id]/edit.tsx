import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, View } from 'react-native';

import { getInspection } from '@/data/inspectionsRepo';
import { diffFields } from '@/domain/diff';
import { pickFields, type InspectionFields } from '@/domain/inspection';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { useTranslation } from '@/i18n';
import { getServices } from '@/services';
import { EmptyState } from '@/ui/components/EmptyState';
import { InspectionForm, type SubmitResult } from '@/ui/components/InspectionForm';
import { PhotoStrip } from '@/ui/components/PhotoStrip';
import { excerpt, fieldText } from '@/ui/fieldText';
import { useTheme } from '@/ui/theme';

/** Edits an inspection. Photos are added and removed at once, the fields when the user saves. */
export default function EditInspectionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  // The key starts over for another id, so nothing typed for one inspection ends up in the next.
  return <EditInspection key={id} id={id} />;
}

function EditInspection({ id }: { id: string }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { data, loading } = useLiveQuery((db) => getInspection(db, id), [id], ['inspections']);
  /** The inspection as it was when the form opened. A sync may change it while the user types. */
  const [initial, setInitial] = useState<InspectionFields | null>(null);
  if (!initial && data) setInitial(pickFields(data));

  async function submit(fields: InspectionFields, opened: InspectionFields): Promise<SubmitResult> {
    const { db, commands } = getServices();
    const current = await getInspection(db, id);
    if (!current) return { saved: false, error: t('form.errors.gone') };

    // Only what the user changed is written, so a newer value in any other field stays.
    const changes = diffFields(opened, fields);
    const replaced = (Object.keys(changes) as (keyof InspectionFields)[]).filter(
      (field) => current[field] !== opened[field] && current[field] !== fields[field],
    );
    if (replaced.length > 0) {
      const newer = replaced.map((field) =>
        t('form.overwrite.value', {
          field: t(`form.fields.${field}`),
          value: excerpt(fieldText(t, current, field), fieldText(t, opened, field)) || t('conflict.empty'),
        }),
      );
      const message = [t('form.overwrite.message'), ...newer].join('\n\n');
      if (!(await confirm(t('form.overwrite.title'), message, t('form.overwrite.confirm'), t('common.cancel')))) {
        return { saved: false };
      }
    }
    await commands.updateInspection(id, changes);
    return { saved: true };
  }

  if (initial) {
    return (
      <InspectionForm
        initial={initial}
        photos={<PhotoStrip inspectionId={id} editable />}
        onSubmit={(fields) => submit(fields, initial)}
        onSaved={close}
      />
    );
  }
  if (loading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={theme.colors.text} />
      </View>
    );
  }
  return (
    <ScrollView>
      <EmptyState
        title={t('form.goneTitle')}
        hint={t('form.goneHint')}
        action={{ label: t('form.back'), onPress: close }}
      />
    </ScrollView>
  );
}

function close(): void {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

function confirm(title: string, message: string, yes: string, no: string): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(title, message, [
      { text: no, style: 'cancel', onPress: () => resolve(false) },
      { text: yes, onPress: () => resolve(true) },
    ]);
  });
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
