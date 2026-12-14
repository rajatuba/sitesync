import { Alert } from 'react-native';
import { create } from 'zustand';

import { t } from '@/i18n';
import { getServices } from '@/services';

/** Kept outside the network sheet, which can be closed and opened again during a reset. */
export const useResetStore = create<{ resetting: boolean }>()(() => ({ resetting: false }));

/** Resolves to whether the data was reset. A failure is shown to the user whatever screen is open. */
export async function resetAllData(): Promise<boolean> {
  if (useResetStore.getState().resetting) return false;
  useResetStore.setState({ resetting: true });
  try {
    await getServices().resetAllData();
    return true;
  } catch (e) {
    console.error('Reset failed', e);
    Alert.alert(t('network.reset.failedTitle'), t('network.reset.failedMessage'));
    return false;
  } finally {
    useResetStore.setState({ resetting: false });
  }
}
