import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/**
 * The current time in epoch ms, updated every intervalMs and when the app comes back to the
 * front, where timers may have been paused. Use it in a small component: it renders each time.
 */
export function useNow(intervalMs: number): number {
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    const update = () => setNow(Date.now());
    const timer = setInterval(update, intervalMs);
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') update();
    });
    return () => {
      clearInterval(timer);
      appState.remove();
    };
  }, [intervalMs]);

  return now;
}
