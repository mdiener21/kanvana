// A local-only module's data never reaches the server, and nothing the server holds under its name comes in (#389).
import { http, HttpResponse } from 'msw';
import { IDBFactory } from 'fake-indexeddb';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '../../mocks/server.js';
import { getPb } from '../../../src/modules/sync.js';
import { EVENTS_STORE, KV_STORE, SNAPSHOTS_STORE, claimDataOwner, getUnsyncedEvents, openStore } from '../../../src/modules/idb-store.js';
import { _flushPersistsForTesting, _resetStorageForTesting, initStorage, listBoards, loadModuleState } from '../../../src/modules/storage.js';
import { applyEvent, createProjectionState } from '../../../src/modules/reducer.js';
import { scheduleDomainEvent } from '../../../src/modules/event-sourcing/emitter.js';
import { LAST_SEEN_PREFIX, catchUp, _resetRealtimeForTesting } from '../../../src/modules/event-sourcing/realtime.js';
import { saveSnapshot } from '../../../src/modules/event-sourcing/snapshot.js';
import { startSnapshotSync, stopSnapshotSync, uploadSnapshot, uploadStoredSnapshot } from '../../../src/modules/event-sourcing/snapshot-sync.js';
import { _resetSyncQueueForTesting, drainSyncQueue, getSyncStatus, startSyncQueue } from '../../../src/modules/event-sourcing/sync-queue.js';

const EVT_LIST = '*/api/collections/events/records';
const SNAP_LIST = '*/api/collections/snapshots/records';
const SNAP_FILE = '*/api/files/:collection/:record/:filename';
const HLC = { wallTime: 1000, counter: 0, nodeId: 'node-remote' };

const listResponse = (items) => HttpResponse.json({ page: 1, perPage: 500, totalItems: items.length, totalPages: 1, items });

async function gzip(obj) {
  const cs = new CompressionStream('gzip');
  const writer = cs.writable.getWriter();
  writer.write(new TextEncoder().encode(JSON.stringify(obj)));
  writer.close();
  return new Uint8Array(await new Response(cs.readable).arrayBuffer());
}

const addAccount = (id) => scheduleDomainEvent({ type: 'crm_account.created', scope: 'crm', entityId: id, payload: { fields: { name: 'Example University' } } });
const addBoard = (id) => scheduleDomainEvent({ type: 'board.created', boardId: id, entityId: id, payload: { board: { name: 'Board' } } });

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  _resetStorageForTesting();
  await initStorage();
  await claimDataOwner('user1');
  getPb().authStore.save('test-token', { id: 'user1', email: 't@e.st' });
});

afterEach(async () => {
  _resetSyncQueueForTesting();
  stopSnapshotSync();
  await _resetRealtimeForTesting();
  await _flushPersistsForTesting();
  _resetStorageForTesting();
  server.resetHandlers();
  getPb().authStore.clear();
  vi.restoreAllMocks();
});

describe('outbound', () => {
  it('pushes the board event and leaves the CRM event, which does not count as unsynced', async () => {
    const pushes = [];
    server.use(http.post(EVT_LIST, async ({ request }) => {
      const body = await request.json();
      pushes.push(body.event_type);
      return HttpResponse.json({ id: 'rec', ...body });
    }));
    await addAccount('account-1');
    // An older version in another tab pushes whatever the store calls unsynced.
    expect(await getUnsyncedEvents()).toEqual([]);
    expect((await getSyncStatus()).depth).toBe(0);
    await addBoard('board-1');
    expect((await getSyncStatus()).depth).toBe(1);

    startSyncQueue();
    await drainSyncQueue();

    expect(pushes).toEqual(['board.created']);
    expect((await getSyncStatus()).depth).toBe(0);
    expect((await (await openStore()).getAll(EVENTS_STORE)).map(({ type }) => type).sort()).toEqual(['board.created', 'crm_account.created']);
  });

  it('uploads no CRM snapshot, whether this tab or another one saved it', async () => {
    const state = applyEvent(createProjectionState(), {
      id: 'e1', type: 'crm_account.created', hlc: HLC, at: '', scope: 'crm', entity_id: 'account-1', payload: { fields: { name: 'Example University' } }
    });
    await saveSnapshot('__crm__', state, HLC);
    startSnapshotSync();
    // Any request would fail on the unhandled route.
    await uploadStoredSnapshot('__crm__');
    expect(await uploadSnapshot('__crm__', state, HLC)).toEqual({ skipped: 'local-only' });
  });
});

describe('inbound', () => {
  it('adopts neither a CRM snapshot nor one with an unknown sentinel key, and makes no board of them', async () => {
    const record = (id, boardId) => ({ id, collectionId: 'c', collectionName: 'snapshots', board_id: boardId, hlc: HLC, payload: 's.json.gz' });
    const bytes = await gzip({ boards: [{ id: 'board-9', name: 'From the server' }], tasks: [], columns: [], labels: [], settings: {} });
    const inflated = [];
    server.use(
      http.get(SNAP_LIST, () => listResponse([record('s1', '__crm__'), record('s2', '__future__'), record('s3', 'board-9')])),
      http.get(SNAP_FILE, ({ params }) => { inflated.push(params.record); return new HttpResponse(bytes); }),
      http.get(EVT_LIST, () => listResponse([{
        id: 'rec-1', local_id: 'remote-crm', event_type: 'crm_account.created', hlc: HLC, at: '2026-01-01T00:00:00Z', actor_type: 'human',
        scope: 'crm', board: '', entity_id: 'account-9', payload: { fields: { name: 'Example University' } }
      }]))
    );

    await catchUp();

    expect(inflated).toEqual(['s3']);
    expect(listBoards().map(({ id }) => id)).toEqual(['board-9']);
    expect(loadModuleState('crm').records.account).toEqual({});
    const db = await openStore();
    expect(await db.getAllKeys(SNAPSHOTS_STORE)).toEqual(['board-9']);
    expect((await db.getAllKeys(KV_STORE)).filter((key) => key.startsWith(LAST_SEEN_PREFIX))).toEqual([`${LAST_SEEN_PREFIX}board-9`]);
    expect(await db.count(EVENTS_STORE)).toBe(0);
  });
});
