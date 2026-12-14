/**
 * Builds the app's services once at launch and connects them to the device (TRD §2). Everything
 * the UI needs outside React comes from getServices().
 */
import NetInfo from '@react-native-community/netinfo';
import { randomUUID } from 'expo-crypto';
import { Paths } from 'expo-file-system';
import { AppState } from 'react-native';

import { createCommands, type Commands } from '@/data/commands';
import { upsertFromServer } from '@/data/inspectionsRepo';
import { kvGet, kvSet } from '@/data/kv';
import { SEED_COUNT, SEED_VALUE, generateSeedInspections } from '@/data/seed';
import { dbEvents, withWrite, type Table } from '@/db/events';
import { openExpoDb } from '@/db/expoDb';
import { LOCAL_MIGRATIONS } from '@/db/localSchema';
import { migrate } from '@/db/migrate';
import type { Db } from '@/db/types';
import type { ServerRecord } from '@/domain/inspection';
import {
  NETWORK_MODE_KEY,
  connectNetworkStore,
  setDeviceOnline,
  useNetworkStore,
} from '@/network/networkStore';
import { createNetworkSimulator, type NetworkSimulator } from '@/network/simulator';
import { deleteAllPhotoFiles, deletePhotoFiles } from '@/photos/pipeline';
import { createMockServer, type MockServer } from '@/server/mockServer';
import { createApiClient } from '@/sync/apiClient';
import { resolveConflict, type Resolution } from '@/sync/conflicts';
import { CURSOR_KEY } from '@/sync/pull';
import type { ServerApi } from '@/sync/serverApi';
import { LAST_SYNC_KEY, createSyncEngine, type SyncEngine } from '@/sync/syncEngine';

const PULL_INTERVAL_MS = 30_000;
const SEED_PAGE_SIZE = 100;
/** kv key: ISO time the sample data was stored. Missing = the data is absent or incomplete. */
const SEEDED_AT_KEY = 'seeded_at';
const DATA_TABLES: Table[] = ['inspections', 'photos', 'outbox', 'conflicts'];

export interface Services {
  db: Db;
  server: MockServer;
  api: ServerApi;
  net: NetworkSimulator;
  commands: Commands;
  engine: SyncEngine;
  resolveConflict: (id: string, r: Resolution) => Promise<void>;
  /** URI that stored photo paths are relative to. */
  documentDir: string;
  /** Replaces all data, on the device and the server, with fresh sample data. Keeps preferences. */
  resetAllData(): Promise<void>;
}

let booting: Promise<Services> | null = null;
let services: Services | null = null;

/** Starts the app once: every call shares the same start. After a failure, the next call tries again. */
export function bootstrap(): Promise<Services> {
  booting ??= start().catch((e: unknown) => {
    booting = null;
    throw e;
  });
  return booting;
}

/** Throws until bootstrap has resolved. */
export function getServices(): Services {
  if (!services) throw new Error('getServices called before bootstrap finished');
  return services;
}

async function start(): Promise<Services> {
  const db = await openExpoDb('local.db');
  const server = createMockServer(await openExpoDb('server.db'), { now: Date.now });
  await migrate(db, LOCAL_MIGRATIONS);
  await server.migrate();

  const seededAt = await kvGet(db, SEEDED_AT_KEY);
  if (seededAt === null) await seedAll(db, server);
  console.log(seededAt === null ? 'Sample data: seeded now' : `Sample data: seeded earlier, at ${seededAt}`);

  const built = build(db, server);
  connectNetworkStore(await kvGet(db, NETWORK_MODE_KEY), {
    saveMode: (mode) => withWrite(db, ['kv'], (tx) => kvSet(tx, NETWORK_MODE_KEY, mode)),
    requestSync: built.engine.requestSync,
  });
  try {
    await built.engine.start();
    connectDevice(built.engine);
  } catch (e) {
    await built.engine.stop();
    throw e;
  }
  services = built;
  return built;
}

function build(db: Db, server: MockServer): Services {
  const net = createNetworkSimulator({
    getMode: () => useNetworkStore.getState().mode,
    isDeviceOnline: () => useNetworkStore.getState().deviceOnline,
  });
  const api = createApiClient(server, net);
  const shared = { db, now: Date.now, newId: randomUUID, deleteFiles: deletePhotoFiles };
  const onWrite = () => engine.requestSync('write');
  const commands = createCommands({ ...shared, onWrite });
  const engine = createSyncEngine({ ...shared, api, net, commands, random: Math.random });

  return {
    db,
    server,
    api,
    net,
    commands,
    engine,
    resolveConflict: (id, r) =>
      resolveConflict(db, id, r, { newKey: randomUUID, deleteFiles: deletePhotoFiles, onWrite }),
    documentDir: Paths.document.uri,
    resetAllData: oneAtATime(() => resetAllData(db, server, engine)),
  };
}

/** A call made while fn is still running shares that run instead of starting another. */
function oneAtATime(fn: () => Promise<void>): () => Promise<void> {
  let running: Promise<void> | null = null;
  return () => {
    running ??= fn().finally(() => {
      running = null;
    });
    return running;
  };
}

/**
 * Fills the server with sample data and copies what it then holds, so both sides match exactly.
 * seeded_at is stored with the copy: if the app dies anywhere before that, the next launch starts
 * over. Whatever an interrupted attempt or reset left behind is cleared first.
 */
async function seedAll(db: Db, server: MockServer): Promise<void> {
  try {
    deleteAllPhotoFiles();
  } catch (e) {
    console.error('Could not delete the photos directory', e);
  }
  await server.reset();
  await server.seed(generateSeedInspections(SEED_COUNT, SEED_VALUE, new Date()));
  const { records, cursor } = await readAllRecords(server);

  await withWrite(db, [...DATA_TABLES, 'kv'], async (tx) => {
    await clearData(tx);
    for (const record of records) await upsertFromServer(tx, record);
    await kvSet(tx, CURSOR_KEY, String(cursor));
    await kvSet(tx, SEEDED_AT_KEY, new Date().toISOString());
  });
}

/** Reads the server directly: seeding stands outside the simulated network (TRD §2). */
async function readAllRecords(server: MockServer): Promise<{ records: ServerRecord[]; cursor: number }> {
  const records: ServerRecord[] = [];
  let cursor = 0;
  for (let hasMore = true; hasMore; ) {
    const page = await server.getChanges(cursor, SEED_PAGE_SIZE);
    records.push(...page.records);
    ({ cursor, hasMore } = page);
  }
  return { records, cursor };
}

/** Leaves the preferences in kv alone. */
async function clearData(tx: Db): Promise<void> {
  for (const table of DATA_TABLES) await tx.run(`DELETE FROM ${table}`);
  await tx.run('DELETE FROM kv WHERE key IN (?, ?, ?)', [CURSOR_KEY, LAST_SYNC_KEY, SEEDED_AT_KEY]);
}

async function resetAllData(db: Db, server: MockServer, engine: SyncEngine): Promise<void> {
  await engine.stop();
  try {
    // Committed before the server is touched: without seeded_at, an interrupted reset is
    // finished by the next launch.
    await withWrite(db, [...DATA_TABLES, 'kv'], clearData);
    await seedAll(db, server);
  } finally {
    await engine.start();
  }
}

/** Passes the device's state on to the app. Throws without leaving any listener behind. */
function connectDevice(engine: SyncEngine): void {
  let pullTimer: ReturnType<typeof setInterval> | undefined;

  /** JS timers may keep firing for a while in the background, so the pull timer is stopped there. */
  function pullWhileActive(isActive: boolean): void {
    clearInterval(pullTimer);
    if (!isActive) return;
    pullTimer = setInterval(() => engine.requestSync('interval'), PULL_INTERVAL_MS);
  }

  const appState = AppState.addEventListener('change', (state) => {
    const isActive = state === 'active';
    pullWhileActive(isActive);
    if (!isActive) return;
    // Anything may have changed while the app was away, so every live query reads again.
    dbEvents.emit('*');
    engine.requestSync('foreground');
  });
  try {
    // isInternetReachable is ignored: the mock server needs no internet.
    NetInfo.addEventListener(({ isConnected }) => setDeviceOnline(isConnected !== false));
  } catch (e) {
    appState.remove();
    throw e;
  }
  pullWhileActive(AppState.currentState === 'active');
}
