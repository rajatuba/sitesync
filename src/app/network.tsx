import { useTranslation } from '@/i18n';
import { PlaceholderScreen } from '@/ui/components/PlaceholderScreen';

/** Temporary, until this screen is built. */
export default function NetworkScreen() {
  return <PlaceholderScreen sheet title={useTranslation().t('network.title')} />;
}
