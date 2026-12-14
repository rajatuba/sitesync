import { AppState } from 'react-native';
import { create } from 'zustand';

/** How long a snackbar stays. Also the undo window: the sync engine commits deletes older than this. */
export const SNACKBAR_MS = 5000;

export interface SnackbarOptions {
  message: string;
  /** Shown as a button when onAction is given too. */
  actionLabel?: string;
  /** Runs instead of onExpire when the user taps the action. */
  onAction?: () => void;
  /** Runs when the snackbar goes away in any other way: time is up, dismissed or replaced. */
  onExpire?: () => void;
  durationMs?: number;
}

interface SnackbarState {
  /** The snackbar on screen. The id is different for every call of show. */
  current: (SnackbarOptions & { id: number }) | null;
  /** Only one snackbar shows at a time, so the previous one expires first. */
  show(options: SnackbarOptions): void;
  /** Expires the snackbar now. */
  dismiss(): void;
  /** Runs the action of snackbar `id` and removes it. Does nothing if it has already gone. */
  act(id: number): void;
}

export const useSnackbar = create<SnackbarState>()((set, get) => {
  let lastId = 0;
  let deadline = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let appState: ReturnType<typeof AppState.addEventListener> | undefined;

  /** Takes the snackbar off the screen before its callback runs, so only one callback ever does. */
  function take() {
    const { current } = get();
    clearTimeout(timer);
    appState?.remove();
    appState = undefined;
    if (current) set({ current: null });
    return current;
  }
  const expire = () => take()?.onExpire?.();

  /** JS timers pause in the background, so the time left is worked out again on return. */
  function onForeground() {
    clearTimeout(timer);
    const left = deadline - Date.now();
    if (left <= 0) expire();
    else timer = setTimeout(expire, left);
  }

  return {
    current: null,
    show(options) {
      expire();
      const { durationMs = SNACKBAR_MS } = options;
      deadline = Date.now() + durationMs;
      timer = setTimeout(expire, durationMs);
      appState = AppState.addEventListener('change', (state) => {
        if (state === 'active') onForeground();
      });
      lastId += 1;
      set({ current: { ...options, id: lastId } });
    },
    dismiss: expire,
    act(id) {
      if (get().current?.id === id) take()?.onAction?.();
    },
  };
});
