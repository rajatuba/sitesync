import { useTranslation } from '@/i18n';
import { PlaceholderScreen } from '@/ui/components/PlaceholderScreen';

/** Temporary, until this screen is built. */
export default function NewInspectionScreen() {
  return <PlaceholderScreen title={useTranslation().t('form.newTitle')} />;
}
