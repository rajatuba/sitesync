import { useTranslation } from '@/i18n';
import { PlaceholderScreen } from '@/ui/components/PlaceholderScreen';

/** Temporary, until this screen is built. */
export default function InspectionScreen() {
  return <PlaceholderScreen title={useTranslation().t('detail.title')} />;
}
