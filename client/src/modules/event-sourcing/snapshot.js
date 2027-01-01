import { isLocalOnlyScope, projectionForScope, registeredProjections } from '../../core/registry.ts';
import { openStore, writeIfDataCurrent, EVENTS_STORE, SNAPSHOTS_STORE } from '../idb-store.js';
import { createProjectionState, createTimeTrackingState } from '../reducer.js';
import { compareHlc } from './hlc.js';
import { EVENT_SCOPE } from '../constants.js';

export const SNAPSHOT_EVENT_THRESHOLD = 500;
export const SNAPSHOT_AGE_MS = 14 * 24 * 60 * 60 * 1000;
export const MAX_JITTER_MS = 60_000;
// Why 30 days: CONTEXT.md §9 Grace window. backend/pb_hooks/events_grace_window.pb.js repeats it; keep both equal.
export const GRACE_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
export const GLOBAL_SNAPSHOT_KEY = '__global__';
export const TIMETRACKING_SNAPSHOT_KEY = '__timetracking__';

// The one scope -> snapshot/watermark key mapping. Board-less scopes have a
// sentinel key; board scope (or none, on legacy events) is keyed by board_id.
const SNAPSHOT_KEY_BY_SCOPE = new Map([
  [EVENT_SCOPE.GLOBAL, GLOBAL_SNAPSHOT_KEY],
  [EVENT_SCOPE.TIMETRACKING, TIMETRACKING_SNAPSHOT_KEY],
  ...registeredProjections().map((projection) => [projection.scope, projection.snapshotKey])
]);

const SCOPE_BY_SNAPSHOT_KEY = new Map([...SNAPSHOT_KEY_BY_SCOPE].map(([scope, key]) => [key, scope]));

const _pendingSnapshots = new Map();
const _notDueBefore = new Map();
let _getJitter = () => Math.floor(Math.random() * (MAX_JITTER_MS + 1));
let _afterSnapshotSaved = null;

export function snapshotKeyForEvent(event) {
  return SNAPSHOT_KEY_BY_SCOPE.get(event?.scope) ?? (event?.board_id || '');
}

// Inverse of snapshotKeyForEvent: any non-sentinel key is a board id.
export function scopeForSnapshotKey(key) {
  return SCOPE_BY_SNAPSHOT_KEY.get(key) ?? EVENT_SCOPE.BOARD;
}

// Another device may run a newer version: a sentinel key this one doesn't know is no board id, and a local-only scope takes nothing in.
export function acceptsRemoteSnapshot(key) {
  const scope = SCOPE_BY_SNAPSHOT_KEY.get(key);
  return scope ? !isLocalOnlyScope(scope) : !/^__.*__$/.test(key);
}

function eventMatchesSnapshotScope(key, event) {
  if (!event || typeof event !== 'object') return false;
  const scope = scopeForSnapshotKey(key);
  if ((event.scope ?? EVENT_SCOPE.BOARD) !== scope) return false;
  return scope !== EVENT_SCOPE.BOARD || event.board_id === key;
}

export function isOlderThanGraceWindow(hlc, now = Date.now()) {
  return Number.isFinite(hlc?.wallTime) && hlc.wallTime < now - GRACE_WINDOW_MS;
}

// Read through the hlc index so a snapshot bounds the read.
export async function loadEventsAfter(key, afterHlc) {
  const db = await openStore();
  const range = afterHlc
    ? IDBKeyRange.lowerBound([afterHlc.wallTime, afterHlc.counter, afterHlc.nodeId], true)
    : undefined;
  const events = await db.getAllFromIndex(EVENTS_STORE, 'hlc', range);
  return events.filter((event) => eventMatchesSnapshotScope(key, event));
}

export function serializeState(state) {
  return {
    boards: Array.isArray(state.boards) ? state.boards : [],
    tasks: Array.isArray(state.tasks) ? state.tasks : [],
    columns: Array.isArray(state.columns) ? state.columns : [],
    labels: Array.isArray(state.labels) ? state.labels : [],
    settings: state.settings && typeof state.settings === 'object' ? state.settings : {},
    globalSettings: state.globalSettings && typeof state.globalSettings === 'object' ? state.globalSettings : {},
    timeTracking: createTimeTrackingState(state.timeTracking),
    ...(Object.keys(state.modules ?? {}).length > 0 && { modules: state.modules }),
    appliedEventIds: [...(state.appliedEventIds instanceof Set ? state.appliedEventIds : [])],
    taskTombstones: [...(state.taskTombstones instanceof Set ? state.taskTombstones : [])]
  };
}

// Null when a module's part can't be read, which must not pass for an empty one.
export function restoreState(payload) {
  const modules = {};
  for (const { scope, decodeState } of registeredProjections()) {
    if (payload.modules?.[scope] === undefined) continue;
    const decoded = decodeState(payload.modules[scope]);
    if (decoded.kind !== 'valid') return null;
    modules[scope] = decoded.value;
  }
  return createProjectionState({
    ...payload,
    modules,
    appliedEventIds: new Set(Array.isArray(payload.appliedEventIds) ? payload.appliedEventIds : []),
    taskTombstones: new Set(Array.isArray(payload.taskTombstones) ? payload.taskTombstones : [])
  });
}

export async function saveSnapshot(key, state, hlc) {
  await writeIfDataCurrent(SNAPSHOTS_STORE, (store) => store.put({
    payload: serializeState(state),
    hlc,
    at: new Date().toISOString()
  }, key));
}

export async function loadSnapshot(key) {
  const db = await openStore();
  const record = await db.get(SNAPSHOTS_STORE, key);
  if (!record) return null;
  const { payload, hlc, at } = record;
  const state = restoreState(payload);
  if (!state) throw new Error(`[Kanvana] The stored snapshot ${key} can't be read by this version`);
  return { state, hlc, at };
}

// A local-only event is never pushed, so it waits for no server; one this version can't read stays for the one that can.
function isCollectable(event) {
  if (!isLocalOnlyScope(event.scope)) return event.synced === true;
  return projectionForScope(event.scope).decodeEvent(event).kind === 'valid';
}

// An unpushed event was never seen by the server (#176); one inside the window may order a late one in (#179).
export async function gcEvents(key, snapshotHlc, now = Date.now()) {
  const db = await openStore();
  const all = await db.getAll(EVENTS_STORE);
  await writeIfDataCurrent(EVENTS_STORE, (store) => {
    for (const event of all) {
      if (!isOlderThanGraceWindow(event.hlc, now) || !eventMatchesSnapshotScope(key, event)) continue;
      if (compareHlc(event.hlc, snapshotHlc) <= 0 && isCollectable(event)) store.delete(event.id);
    }
  });
}

function isSnapshotDue(snapshot, eventsSinceSnapshot) {
  if (snapshot && Date.now() - new Date(snapshot.at).getTime() >= SNAPSHOT_AGE_MS) return true;
  return eventsSinceSnapshot >= SNAPSHOT_EVENT_THRESHOLD;
}

// Covers only events older than the grace window, so a late one inside it can be ordered in (#179).
async function takeSnapshot(key, fold) {
  const db = await openStore();
  const snapshot = await loadSnapshot(key);
  const since = (await db.getAll(EVENTS_STORE)).filter((event) => (
    eventMatchesSnapshotScope(key, event) && (!snapshot || compareHlc(event.hlc, snapshot.hlc) > 0)
  ));
  if (!isSnapshotDue(snapshot, since.length)) return null;

  const covered = since.filter((event) => isOlderThanGraceWindow(event.hlc)).sort((a, b) => compareHlc(a.hlc, b.hlc));
  if (!covered.length) {
    _notDueBefore.set(key, since.reduce((min, event) => Math.min(min, event.hlc.wallTime), Infinity) + GRACE_WINDOW_MS);
    return null;
  }
  const hlc = covered.at(-1).hlc;
  const state = fold(snapshot, covered);
  await saveSnapshot(key, state, hlc);
  return { state, hlc };
}

// `onSaved` lets the caller prune what the snapshot now holds (applied ids, #178).
export function checkAndScheduleSnapshot(key, { fold, onSaved }) {
  if (_pendingSnapshots.has(key) || Date.now() <= (_notDueBefore.get(key) ?? -Infinity)) return;
  const jitter = _getJitter();
  const id = setTimeout(async () => {
    _pendingSnapshots.delete(key);
    try {
      const taken = await takeSnapshot(key, fold);
      if (!taken) return;
      const { state, hlc } = taken;
      await gcEvents(key, hlc);
      onSaved?.(key, state);
      if (_afterSnapshotSaved) await _afterSnapshotSaved(key, state, hlc);
    } catch (err) {
      if (err?.code !== 11) console.error('[Kanvana] Snapshot failed', err);
    }
  }, jitter);
  _pendingSnapshots.set(key, id);
}

export function setAfterSnapshotSaved(fn) {
  _afterSnapshotSaved = fn;
}

export function _resetSnapshotSchedulerForTesting() {
  for (const id of _pendingSnapshots.values()) clearTimeout(id);
  _pendingSnapshots.clear();
  _notDueBefore.clear();
  _getJitter = () => Math.floor(Math.random() * (MAX_JITTER_MS + 1));
  _afterSnapshotSaved = null;
}

export function _setJitterForTesting(fn) {
  _getJitter = fn;
}
