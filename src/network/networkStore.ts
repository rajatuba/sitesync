import { create } from 'zustand';

import type { SyncReason } from '@/sync/syncEngine';

import type { NetworkMode } from './simulator';

/** kv key: the reviewer's chosen network mode. */
export const NETWORK_MODE_KEY = 'network_mode';

const MODES: readonly NetworkMode[] = ['online', 'offline', 'flaky'];

interface NetworkState {
  mode: NetworkMode;
  /** The device's real connectivity. True until the device says it is disconnected. */
  deviceOnline: boolean;
  /** Takes effect at once. Rejects if the choice couldn't be saved for the next launch. */
  setMode(mode: NetworkMode): Promise<void>;
}

interface Connection {
  saveMode: (mode: NetworkMode) => Promise<void>;
  requestSync: (reason: SyncReason) => void;
}

let connection: Connection | null = null;

export const useNetworkStore = create<NetworkState>()((set) => ({
  mode: 'online',
  deviceOnline: true,
  async setMode(mode) {
    if (!connection) throw new Error('setMode called before bootstrap');
    const { saveMode, requestSync } = connection;
    set({ mode });
    try {
      await saveMode(mode);
    } finally {
      if (mode !== 'offline') requestSync('mode_change');
    }
  },
}));

/** The mode the app behaves as: Offline whenever the device itself is offline (PRD N4). */
export const effectiveMode = (s: NetworkState): NetworkMode => (s.deviceOnline ? s.mode : 'offline');

/** Loads the stored mode (anything unknown counts as online) and gives the store what it needs. */
export function connectNetworkStore(storedMode: string | null, c: Connection): void {
  connection = c;
  useNetworkStore.setState({ mode: MODES.find((m) => m === storedMode) ?? 'online' });
}

/** Records what the device reports, and syncs when the connection comes back. */
export function setDeviceOnline(deviceOnline: boolean): void {
  const wasOnline = useNetworkStore.getState().deviceOnline;
  if (wasOnline === deviceOnline) return;
  useNetworkStore.setState({ deviceOnline });
  if (deviceOnline) connection?.requestSync('reconnect');
}
