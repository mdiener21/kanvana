// An optional application's scope in the event engine (#389), shown with the CRM.
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { _flushPersistsForTesting, _resetStorageForTesting, initStorage, listBoards, loadModuleState } from '../../../src/modules/storage.js';
import { EVENTS_STORE, KV_STORE, READ_MODEL_STORE, SNAPSHOTS_STORE, openStore } from '../../../src/modules/idb-store.js';
import { applyEvent, applyEvents, createProjectionState } from '../../../src/modules/reducer.js';
import { commitTogether, scheduleDomainEvent } from '../../../src/modules/event-sourcing/emitter.js';
import { ingestEvent, ingestMissedEvents, ingestRemoteBatch, ingestStoredEvents } from '../../../src/modules/event-sourcing/ingest.js';
import { validateEvent } from '../../../src/modules/event-sourcing/event-validation.js';
import {
  GRACE_WINDOW_MS, _setJitterForTesting, acceptsRemoteSnapshot, gcEvents, loadSnapshot, saveSnapshot, scopeForSnapshotKey, serializeState,
  snapshotKeyForEvent
} from '../../../src/modules/event-sourcing/snapshot.js';
import { createStorageCrm } from '../../../src/modules/crm/store.ts';
import { crmProjection } from '../../../src/modules/crm/projection.ts';

let sequence = 0;
function crmEvent(overrides = {}) {
  sequence += 1;
  return {
    id: `crm-event-${sequence}`, type: 'crm_account.created', hlc: { wallTime: Date.now(), counter: sequence, nodeId: 'node-a' },
    at: '2026-01-01T00:00:00.000Z', actor: { type: 'human', id: null }, scope: 'crm', board_id: null, entity_id: 'account-1',
    payload: { fields: { name: 'Example University' } }, ...overrides
  };
}
const renamed = (name, overrides) => crmEvent({ type: 'crm_account.updated', payload: { fields: { name } }, ...overrides });
const at = (wallTime) => ({ hlc: { wallTime, counter: 0, nodeId: 'node-a' } });
const accountIn = (state, id = 'account-1') => state.records.account[id];
const account = (id) => accountIn(loadModuleState('crm'), id);

async function reload() {
  await _flushPersistsForTesting();
  _resetStorageForTesting();
  await initStorage();
}

async function seed(store, value, key) {
  const db = await openStore();
  await db.put(store, value, key);
}

const stored = async (store, key) => (await openStore()).get(store, key);

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  _resetStorageForTesting();
});

afterEach(async () => {
  await _flushPersistsForTesting();
  _resetStorageForTesting();
  vi.restoreAllMocks();
});

describe('the reducer', () => {
  it('folds a module event into that module alone', () => {
    const state = createProjectionState({ tasks: [{ id: 'task-1' }] });
    const next = applyEvent(state, crmEvent());
    expect(accountIn(next.modules.crm).name).toBe('Example University');
    expect(next.tasks).toBe(state.tasks);
    expect(state.modules).toEqual({});
  });

  it('keeps the module state when the event changes nothing, and still remembers the event', () => {
    const state = applyEvent(createProjectionState(), crmEvent());
    const noop = renamed('Nobody', { entity_id: 'missing' });
    const next = applyEvent(state, noop);
    expect(next.modules).toBe(state.modules);
    expect(next.appliedEventIds.has(noop.id)).toBe(true);
  });

  it('applies a run in HLC order and each event once', () => {
    const created = crmEvent(at(1));
    const next = applyEvents(createProjectionState(), [renamed('Third', at(3)), created, renamed('Second', at(2)), created]);
    expect(accountIn(next.modules.crm).name).toBe('Third');
    expect(next.appliedEventIds.size).toBe(3);
  });
});

describe('event validation', () => {
  it('lets the module decode its own events', () => {
    const event = validateEvent(crmEvent({ payload: { fields: { name: ' Example University ', hacked: 1 } } }));
    expect(event.payload.fields.name).toBe('Example University');
    expect(event.payload.fields).not.toHaveProperty('hacked');
  });

  it.each([
    ['a module event type in another scope', { scope: 'board', board_id: 'board-1' }, 'unknown type'],
    ['a board event type in the module scope', { type: 'task.created' }, 'not supported'],
    ['a type from a newer module', { type: 'crm_invoice.created' }, 'not supported'],
    ['a payload the module refuses', { payload: {} }, 'payload.fields is not an object'],
    ['a board id', { board_id: 'board-1' }, 'board_id'],
    ['no entity id', { entity_id: undefined }, 'entity_id'],
    ['no actor', { actor: null }, 'actor'],
    ['a malformed hlc', { hlc: {} }, 'malformed hlc']
  ])('rejects %s', (_, overrides, reason) => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(validateEvent(crmEvent(overrides))).toBeNull();
    expect(error).toHaveBeenCalledWith(expect.stringContaining(reason));
  });
});

describe('a module in the Read Model', () => {
  it('shows a record at once and after a reload', async () => {
    await initStorage();
    const crm = createStorageCrm();
    const seen = vi.fn();
    const stop = crm.subscribe(seen);
    const created = crm.create('account', { name: 'Example University' });
    stop();

    expect(created.ok).toBe(true);
    expect(account(created.value.id).name).toBe('Example University');
    expect(seen).toHaveBeenCalledTimes(1);

    await reload();
    expect(account(created.value.id)).toEqual(created.value);
  });

  it('saves a mutation of many events once', async () => {
    await initStorage();
    const put = vi.spyOn(IDBObjectStore.prototype, 'put');
    commitTogether(() => {
      for (const id of ['a', 'b', 'c']) scheduleDomainEvent({ type: 'crm_account.created', scope: 'crm', entityId: id, payload: { fields: { name: `Example ${id}` } } });
    });
    await _flushPersistsForTesting();
    expect(put.mock.calls.filter(([, key]) => key === 'kanvana:crm')).toHaveLength(1);
  });

  it('puts an event that arrives late in its place', async () => {
    await initStorage();
    const now = Date.now();
    await ingestEvent(crmEvent(at(now - 3000)));
    await ingestEvent(renamed('Newest', at(now - 1000)));
    await ingestEvent(renamed('Late', { ...at(now - 2000), payload: { fields: { name: 'Late', city: 'Exampletown' } } }));
    expect(account()).toMatchObject({ name: 'Newest', city: 'Exampletown' });
    await reload();
    expect(account()).toMatchObject({ name: 'Newest', city: 'Exampletown' });
  });

  it('takes events another tab stored, but not ones only a newer version can read', async () => {
    await initStorage();
    const db = await openStore();
    const event = crmEvent();
    const newer = crmEvent({ type: 'crm_invoice.created', entity_id: 'invoice-1' });
    await db.put(EVENTS_STORE, { ...event, synced: false });
    await db.put(EVENTS_STORE, { ...newer, synced: false });
    await ingestStoredEvents([event.id, newer.id]);
    expect(account().name).toBe('Example University');
    await ingestMissedEvents({ scopes: ['crm'] });
    await _flushPersistsForTesting();
    expect(await stored(READ_MODEL_STORE, '__crm__:appliedEventIds')).toEqual([event.id]);
  });

  it('ignores remote events while the module is local-only, and reports none for a watermark', async () => {
    await initStorage();
    const event = crmEvent();
    await ingestEvent(event, { origin: 'remote' });
    expect(await ingestRemoteBatch([{ event }, { event: crmEvent({ entity_id: 'account-2' }) }])).toEqual([]);
    expect(loadModuleState('crm').records.account).toEqual({});
    expect(await (await openStore()).count(EVENTS_STORE, event.id)).toBe(0);
  });

  it('has no state for a scope no module owns', async () => {
    await initStorage();
    expect(loadModuleState('unknown')).toBeNull();
  });
});

describe('stored module data this version can not read', () => {
  const NEWER = { version: 99, records: { shape: 'unknown' } };

  async function expectUntouched(value) {
    expect(loadModuleState('crm')).toBeNull();
    await scheduleDomainEvent({ type: 'crm_account.created', scope: 'crm', entityId: 'account-1', payload: { fields: { name: 'Example University' } } });
    await ingestMissedEvents();
    await _flushPersistsForTesting();
    expect(loadModuleState('crm')).toBeNull();
    expect(await stored(KV_STORE, 'kanvana:crm')).toEqual(value);
    expect(await (await openStore()).count(EVENTS_STORE)).toBe(0);
    expect(await stored(READ_MODEL_STORE, '__crm__:appliedEventIds')).toBeUndefined();
  }

  it('from a newer version is left alone with one warning, and the CRM says it is unavailable', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await seed(KV_STORE, { at: 'x', emitted: 0 }, 'kanvana:migrations:eventBackfill:v1');
    await seed(KV_STORE, NEWER, 'kanvana:crm');
    await initStorage();
    await expectUntouched(NEWER);
    expect(createStorageCrm().create('account', { name: 'Example University' }).error.code).toBe('MODULE_UNAVAILABLE');
    expect(warn.mock.calls.filter(([text]) => text.includes('crm'))).toHaveLength(1);
  });

  it('because it is malformed is left alone with an error', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    await seed(KV_STORE, { at: 'x', emitted: 0 }, 'kanvana:migrations:eventBackfill:v1');
    await seed(KV_STORE, { broken: true }, 'kanvana:crm');
    await initStorage();
    await expectUntouched({ broken: true });
    expect(error).toHaveBeenCalledWith(expect.stringContaining('no version'));
  });

  it('pauses the module when only its snapshot is newer', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await seed(SNAPSHOTS_STORE, { payload: { modules: { crm: NEWER } }, hlc: at(1).hlc, at: '2026-01-01T00:00:00Z' }, '__crm__');
    await initStorage();
    expect(loadModuleState('crm')).toBeNull();
    await expect(loadSnapshot('__crm__')).rejects.toThrow("can't be read");
  });

  it('leaves the boards working', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await seed(KV_STORE, NEWER, 'kanvana:crm');
    await initStorage();
    await scheduleDomainEvent({ type: 'board.created', boardId: 'board-1', entityId: 'board-1', payload: { board: { name: 'Board' } } });
    expect(listBoards().map(({ id }) => id)).toContain('board-1');
  });
});

describe('module snapshots', () => {
  const LONG_AGO = Date.now() - GRACE_WINDOW_MS - 60_000;

  it('are keyed by the module, and leave board snapshots as they were', () => {
    expect(snapshotKeyForEvent(crmEvent())).toBe('__crm__');
    expect(scopeForSnapshotKey('__crm__')).toBe('crm');
    expect(serializeState(createProjectionState())).not.toHaveProperty('modules');
    expect(serializeState(applyEvent(createProjectionState(), crmEvent())).modules.crm.version).toBe(1);
  });

  it('are taken in from a server only for a board or a known synced scope', () => {
    expect(['board-1', '__global__', '__timetracking__', '__crm__', '__future__'].filter(acceptsRemoteSnapshot))
      .toEqual(['board-1', '__global__', '__timetracking__']);
  });

  it('read back what they hold', async () => {
    const event = crmEvent(at(1));
    await saveSnapshot('__crm__', applyEvent(createProjectionState(), event), event.hlc);
    const { state } = await loadSnapshot('__crm__');
    expect(accountIn(state.modules.crm).name).toBe('Example University');
    expect(state.appliedEventIds).toEqual(new Set([event.id]));
  });

  it('let covered events go though they were never synced, except one only a newer version can read', async () => {
    const db = await openStore();
    const old = crmEvent(at(LONG_AGO));
    const newer = crmEvent({ ...at(LONG_AGO), type: 'crm_invoice.created' });
    const recent = crmEvent(at(Date.now() - 1000));
    const unpushed = { ...crmEvent(at(LONG_AGO)), type: 'task.deleted', scope: 'board', board_id: 'board-1' };
    for (const event of [old, newer, recent, unpushed]) await db.put(EVENTS_STORE, { ...event, synced: false });
    await gcEvents('__crm__', { wallTime: Date.now(), counter: 0, nodeId: 'z' });
    await gcEvents('board-1', { wallTime: Date.now(), counter: 0, nodeId: 'z' });
    expect((await db.getAllKeys(EVENTS_STORE)).sort()).toEqual([newer.id, recent.id, unpushed.id].sort());
  });

  it('keep the record when its events are collected and a late event forces a rebuild', async () => {
    _setJitterForTesting(() => 0);
    await initStorage();
    const db = await openStore();
    const now = Date.now();
    // An old snapshot is due again, whatever the number of events.
    await saveSnapshot('__crm__', createProjectionState({ modules: { crm: crmProjection.initialState() } }), { wallTime: 1, counter: 0, nodeId: 'a' });
    await seed(SNAPSHOTS_STORE, { ...(await stored(SNAPSHOTS_STORE, '__crm__')), at: '2020-01-01T00:00:00Z' }, '__crm__');
    const created = crmEvent(at(LONG_AGO));
    await ingestEvent(created);
    await vi.waitFor(async () => expect(await db.count(EVENTS_STORE, created.id)).toBe(0), { timeout: 3000 });
    await ingestEvent(renamed('Newest', at(now - 1000)));
    await ingestEvent(renamed('Late', { ...at(now - 2000), payload: { fields: { city: 'Exampletown' } } }));
    expect(account()).toMatchObject({ name: 'Newest', city: 'Exampletown' });
  });
});
