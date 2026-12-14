import { useTranslation } from '@/i18n';
import { PlaceholderScreen } from '@/ui/components/PlaceholderScreen';

/** Temporary, until this screen is built. */
export default function FiltersScreen() {
  return <PlaceholderScreen sheet title={useTranslation().t('filters.title')} />;
}
