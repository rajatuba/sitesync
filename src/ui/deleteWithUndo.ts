import { Keyboard } from 'react-native';

import { getInspection } from '@/data/inspectionsRepo';
import { t } from '@/i18n';
import { getServices } from '@/services';

import { SNACKBAR_MS, useSnackbar } from './snackbarStore';

/**
 * Deletes the inspection and offers Undo for as long as the delete can still be undone. Resolves
 * to false, after telling the user, if the delete failed and the inspection is still there.
 */
export async function deleteWithUndo(id: string): Promise<boolean> {
  const { commands } = getServices();
  // The sync engine counts from the moment the row is marked as deleted. Counting from before that
  // means Undo is never offered longer than it works.
  const undoUntil = Date.now() + SNACKBAR_MS;
  try {
    await commands.softDeleteInspection(id);
  } catch (e) {
    console.error(`Could not delete inspection ${id}`, e);
    useSnackbar.getState().show({ message: t('list.deleteFailed') });
    return false;
  }
  // It would cover the snackbar. Android makes room for the keyboard by itself.
  if (process.env.EXPO_OS === 'ios') Keyboard.dismiss();
  useSnackbar.getState().show({
    message: t('list.deleted'),
    actionLabel: t('common.undo'),
    durationMs: Math.max(0, undoUntil - Date.now()),
    onAction: () => void undo(id),
    onExpire: () => void commit(id),
  });
  return true;
}

/** A tap in the last moment can lose the race with the sync engine. The user is told if it does. */
async function undo(id: string): Promise<void> {
  const { commands, db } = getServices();
  try {
    await commands.undoDelete(id);
    if (await getInspection(db, id)) return;
    useSnackbar.getState().show({ message: t('list.undoTooLate') });
  } catch (e) {
    console.error(`Could not undo the delete of inspection ${id}`, e);
    useSnackbar.getState().show({ message: t('list.undoFailed') });
  }
}

/** The user has nothing to do if this fails: the next sync commits the delete instead. */
async function commit(id: string): Promise<void> {
  try {
    await getServices().commands.commitDelete(id);
  } catch (e) {
    console.error(`Could not commit the delete of inspection ${id}; the next sync will`, e);
  }
}
