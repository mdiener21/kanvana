import { isLocalOnlyScope, projectionForScope, registeredProjections } from '../../core/registry.ts';
import { applyEvent, applyEvents, createProjectionState, createTimeTrackingState } from '../reducer.js';
import {
  EVENTS_STORE, KV_STORE, READ_MODEL_STORE, SNAPSHOTS_STORE, flushPendingPersists, getDbRef, keyFor, openStore, persistEvent,
  readModelKeyFor, writeIfDataCurrent
} from '../idb-store.js';
import {
  GLOBAL_SNAPSHOT_KEY, TIMETRACKING_SNAPSHOT_KEY, loadEventsAfter, loadSnapshot, saveSnapshot, scopeForSnapshotKey, snapshotKeyForEvent
} from './snapshot.js';
import { EVENT_SCOPE } from '../constants.js';
import { compareHlc, laterHlc, observeRemote } from './hlc.js';
import { DATA_CHANGED, EVENT_EMITTED, EVENTS_STORED, emit } from '../events.js';
import { safeParseArray, safeParseObject } from '../utils.js';
import { normalizeGlobalSettings } from '../normalize.js';
import { STABLE_DEFAULT_BOARD_ID, stableDemoTasks } from './read-model-seed.js';

// The Read Model, sole writer of the IDB read model (ADR-0005): ingest.js admits events, this applies, stores and announces them.

export const EVENT_ORIGIN = Object.freeze({ LOCAL: 'local', REMOTE: 'remote' });

// Ingest's verdict on a remote event of a batch: already in the event store, dropped (still fresh for the watermark), or admitted.
export const ADMISSION = Object.freeze({ STORED: 'stored', DROPPED: 'dropped', ADMITTED: 'admitted' });

const EVENT_ORDER = Object.freeze({ APPLIED: 'applied', IN_ORDER: 'in-order', LATE: 'late' });

// The KV keys the Read Model persists under. The boot migration (boot-migration.js) writes the board list before load.
export const READ_MODEL_KEYS = Object.freeze({
  boards: 'kanbanBoards',
  globalSettings: 'kanvana:settings:global',
  timeTracking: 'kanvana:timetracking',
  newestApplied: 'kanvana:ingest:newestAppliedHlc'
});
const { boards: boardsKey, globalSettings: globalSettingsKey, timeTracking: timeTrackingKey, newestApplied: newestAppliedKey } = READ_MODEL_KEYS;

// What an adopted snapshot replaced: the old snapshots and the stored events the new one covers.
function createSuperseded() {
  return { snapshots: [], events: [] };
}

// What IDB stores per board. The board list is one key shared by every board, so it is tracked apart.
const VIEW_SLICES = ['tasks', 'columns', 'labels', 'settings'];
const BOARD_SLICES = [...VIEW_SLICES, 'taskTombstones', 'appliedEventIds'];

function emptyState() {
  return {
    boards: [],
    tasks: {},    // { [boardId]: task[] | null }
    columns: {},  // { [boardId]: column[] | null }
    labels: {},   // { [boardId]: label[] | null }
    settings: {},  // { [boardId]: object | null }
    taskTombstones: {},  // { [boardId]: taskId[] } — task delete records (#178)
    appliedEventIds: {},  // { [boardId]: eventId[] } — applied ids not yet held by a snapshot (#178)
    snapshotAppliedIds: {},  // { [boardId]: Set<eventId> } — applied ids held by the board's latest snapshot
    newestAppliedHlc: {},  // { [scopeKey]: hlc } — newest event folded into each key's view (#179)
    globalSettings: null,
    timeTracking: null,
    modules: Object.fromEntries(registeredProjections().map((projection) => [projection.scope, projection.initialState()])),
    pausedScopes: new Set()  // modules whose stored data this version can't read, so must not touch
  };
}

// The board every device seeds the same demo tasks into (read-model-seed.js).
const demoBoard = Object.freeze({ id: STABLE_DEFAULT_BOARD_ID, tasks: stableDemoTasks });

export function createReadModelProjector(ctx) {
  const {
    schedulePersist,
    scheduleDelete,
    scheduleReadModelPersist,
    scheduleReadModelDelete,
    checkAndScheduleSnapshot
  } = ctx;

  // No event creates a demo task, so a replay starts from the ones this device still holds (#263).
  function demoTasksForReplay(boardId, liveTasks) {
    if (boardId !== demoBoard?.id) return [];
    const demoIds = new Set(demoBoard.tasks().map((task) => task.id));
    const held = liveTasks.filter((task) => demoIds.has(task.id));
    if (!held.length) return [];
    const heldIds = new Set(held.map((task) => task.id));
    return demoBoard.tasks(held[0].creationDate).filter((task) => heldIds.has(task.id));
  }

  // Seeding adds demo tasks to no other device, and neither does an adopted snapshot (#263).
  function withoutUnheldDemoTasks(boardId, snapshotTasks, liveTasks) {
    if (boardId !== demoBoard?.id) return snapshotTasks;
    const demoIds = new Set(demoBoard.tasks().map((task) => task.id));
    const heldIds = new Set(liveTasks.map((task) => task.id));
    return snapshotTasks.filter((task) => !demoIds.has(task.id) || heldIds.has(task.id));
  }

  let state = emptyState();
  // Per-board default-task cache (keeps defaults stable within a session).
  const taskCacheByBoard = new Map();

  function loadGlobalSettings() {
    const parsed = safeParseObject(state.globalSettings);
    return parsed ? normalizeGlobalSettings(parsed) : {};
  }

  // Where a boardless scope's view sits in this state (read, stored, write) and in a projection (seed, pick).
  function fieldSlot(field) {
    return {
      read: () => state[field],
      stored: () => state[field],
      write: (value) => { state[field] = value; },
      seed: (value) => ({ [field]: value }),
      pick: (projected) => projected[field]
    };
  }

  function moduleSlot({ scope, persistKey, initialState }) {
    return {
      persistKey,
      read: () => state.modules[scope],
      stored: () => state.modules[scope],
      write: (value) => { state.modules[scope] = value; },
      seed: (value) => ({ modules: { [scope]: value ?? initialState() } }),
      pick: (projected) => projected.modules[scope],
      foldBase: (snapshotState) => snapshotState?.modules[scope],
      normalize: (value) => value
    };
  }

  // Another tab may run a newer version, so stored events are decoded like incoming ones; what this version can't read waits for that one.
  function readableEvents(events) {
    return events.flatMap((event) => {
      const projection = projectionForScope(event.scope);
      if (!projection) return [event];
      if (state.pausedScopes.has(event.scope)) return [];
      const decoded = projection.decodeEvent(event);
      return decoded.kind === 'valid' ? [decoded.value] : [];
    });
  }

  // With `live`, global settings (merged field by field) keep live fields under the snapshot's.
  const boardlessSlots = new Map([
    [EVENT_SCOPE.GLOBAL, {
      ...fieldSlot('globalSettings'),
      persistKey: globalSettingsKey,
      read: loadGlobalSettings,
      foldBase: (snapshotState, live) => ({ ...(live ? loadGlobalSettings() : {}), ...(snapshotState?.globalSettings || {}) }),
      normalize: (value) => value || {}
    }],
    [EVENT_SCOPE.TIMETRACKING, {
      ...fieldSlot('timeTracking'),
      persistKey: timeTrackingKey,
      foldBase: (snapshotState) => snapshotState?.timeTracking,
      normalize: createTimeTrackingState
    }],
    ...registeredProjections().map((projection) => [projection.scope, moduleSlot(projection)])
  ]);

  // The one copy of the scope state (#280); overlapping batches, or nested commits, share one.
  let batch = null;
  // What changed in memory since it was last stored. A save writes these and nothing else.
  const unsavedSlices = new Map();
  let boardsUnsaved = false;
  // A local commit scope (#142) projects each event at once; it saves, redraws and announces once, when it closes.
  let commit = null;
  // Off during boot-time backfill, so its events are persisted without a render each.
  let projecting = false;

  function classify(event) {
    if (hasApplied(event)) return EVENT_ORDER.APPLIED;
    const newest = state.newestAppliedHlc[snapshotKeyForEvent(event)];
    return newest && event.hlc && compareHlc(event.hlc, newest) < 0 ? EVENT_ORDER.LATE : EVENT_ORDER.IN_ORDER;
  }

  // Every scope answers "already applied" from durable memory, so a stale tab's write can not hide a gap (#178, CONTEXT.md §3).
  function hasApplied(event) {
    const key = boardlessSlots.has(event.scope) ? snapshotKeyForEvent(event) : event.board_id;
    if (typeof key !== 'string' || !key) return false;
    if (batch?.pending.get(key)?.ids.has(event.id) || snapshotAppliedIds(key).has(event.id)) return true;
    return (safeParseArray(state.appliedEventIds[key]) || []).includes(event.id);
  }

  // A deleted board's events must not revive it.
  function missedEvents(events) {
    const deleted = new Set(events.filter((event) => event.type === 'board.deleted').map((event) => event.board_id));
    const removedHere = (boardId) => deleted.has(boardId) && !state.boards.some((board) => board.id === boardId);
    return readableEvents(events).filter((event) => !hasApplied(event) && (boardlessSlots.has(event.scope) || !removedHere(event.board_id)));
  }

  function noteApplied(key, hlc, { batched = false } = {}) {
    const newest = laterHlc(state.newestAppliedHlc[key], hlc);
    if (!newest || newest === state.newestAppliedHlc[key]) return;
    state.newestAppliedHlc[key] = newest;
    if (batched) batch.newestApplied = true;
    else if (commit) commit.newestApplied = true;
    else schedulePersist(newestAppliedKey, { ...state.newestAppliedHlc });
  }

  function beginCommit() {
    commit ??= { depth: 0, boards: new Set(), boardless: new Map(), newestApplied: false, changed: false, stored: [] };
    commit.depth += 1;
  }

  // `onClosed` gets what the closing commit changed and stored, even if saving it throws.
  function endCommit(onClosed) {
    if (!commit) return;
    commit.depth -= 1;
    if (commit.depth > 0) return;
    const closing = commit;
    commit = null;
    try {
      persistAllBoardless(closing);
      persistTouched(closing);
    } finally {
      onClosed?.({ changed: closing.changed, stored: closing.stored });
    }
  }

  // True when an open scope takes the change, to signal it once when it closes; a batch takes only remote changes.
  function holdChange({ local = false } = {}) {
    if (commit) commit.changed = true;
    else if (batch && !local) batch.changed = true;
    else return false;
    return true;
  }

  // True when an open commit takes the event, to announce it with the commit's others once stored.
  function holdStored(persisted, eventId) {
    if (!commit) return false;
    commit.stored.push(persisted.then(() => eventId));
    return true;
  }

  function persistAllBoardless({ boardless }) {
    boardless.forEach(({ slot, viewChanged }, key) => persistBoardless(slot, key, viewChanged));
  }

  function persistTouched({ boards, newestApplied }) {
    if (newestApplied) schedulePersist(newestAppliedKey, { ...state.newestAppliedHlc });
    persistBoards();
    boards.forEach((boardId) => persistBoard(boardId));
  }

  function beginBatch() {
    batch ??= { depth: 0, boards: new Set(), boardless: new Map(), saved: new Set(), dropped: new Set(), newestApplied: false, pending: new Map(), changed: false };
    batch.depth += 1;
  }

  function persistBatch() {
    applyAllPending();
    persistAllBoardless(batch);
    batch.boardless.clear();
    persistTouched(batch);
    batch.boards.forEach((boardId) => batch.saved.add(boardId));
    batch.boards.clear();
    batch.newestApplied = false;
  }

  // Each end stores what the batch touched so far (#237); true when the last one closes and a render would show a change.
  function endBatch() {
    if (!batch) return false;
    batch.depth -= 1;
    persistBatch();
    batch.saved.forEach(scheduleBoardSnapshot);
    batch.saved.clear();
    if (batch.depth > 0) return false;
    const { changed } = batch;
    batch = null;
    return changed;
  }

  // A tab closed mid catch-up keeps the batch's stored events, which catch-up then skips, so save the board so far.
  function persistBatchOnPageHide() {
    if (batch) persistBatch();
  }

  // True when the event changed the read model now. A no-op is still remembered and counts towards a snapshot.
  function project(event, { batched = false } = {}) {
    if (!event?.id || hasApplied(event)) return false;

    const slot = boardlessSlots.get(event.scope);
    if (slot) {
      const key = snapshotKeyForEvent(event);
      const seeded = createProjectionState(slot.seed(slot.read()));
      const projected = applyEvent(seeded, event);
      const changed = slot.pick(projected) !== slot.pick(seeded);
      const appliedIds = [...(safeParseArray(state.appliedEventIds[key]) || []), event.id];
      writeBoardless(slot, key, changed ? slot.pick(projected) : undefined, appliedIds, { batched });
      noteApplied(key, event.hlc, { batched: batched && Boolean(batch) });
      checkAndScheduleSnapshot(key, { fold: (snapshot, events) => fold(key, snapshot, events), onSaved: onSnapshotSaved });
      return changed;
    }

    const boardId = event.board_id;
    if (typeof boardId !== 'string' || !boardId) return false;

    if (batched && batch) {
      // deleteBoard() removed the board's state and stored read model; queuing would bring them back.
      if (batch.dropped.has(boardId)) return false;
      const pending = batch.pending.get(boardId) ?? { events: [], ids: new Set() };
      pending.events.push(event);
      pending.ids.add(event.id);
      batch.pending.set(boardId, pending);
      batch.boards.add(boardId);
      noteApplied(boardId, event.hlc, { batched: true });
      return false;
    }

    applyPending(boardId);
    const changed = writeBoard(boardId, applyEvent(boardProjection(boardId), event));
    if (commit) commit.boards.add(boardId);
    else saveBoard(boardId);
    noteApplied(boardId, event.hlc);
    scheduleBoardSnapshot(boardId);
    return changed;
  }

  // One list per board copies it once per run, not once per event (#238).
  function applyPending(boardId) {
    const pending = batch?.pending.get(boardId);
    if (!pending) return;
    batch.pending.delete(boardId);
    if (writeBoard(boardId, applyEvents(boardProjection(boardId), pending.events))) batch.changed = true;
  }

  // Reads mid-batch must see the queued events, or a local command builds its payload from a stale board.
  function applyAllPending() {
    if (batch) [...batch.pending.keys()].forEach(applyPending);
  }

  function dropBoard(boardId) {
    for (const slice of [...BOARD_SLICES, 'snapshotAppliedIds']) delete state[slice][boardId];
    taskCacheByBoard.delete(boardId);
    unsavedSlices.delete(boardId);
    BOARD_SLICES.forEach((slice) => deleteSlice(boardId, slice));
    if (!batch) return;
    batch.pending.delete(boardId);
    batch.boards.delete(boardId);
    batch.saved.delete(boardId);
    batch.dropped.add(boardId);
  }

  // A board made without replaying events (created or seeded here) is stored like any projected change, so a failed save is retried.
  function addBoard(boards, boardId, slices) {
    state.boards = boards;
    boardsUnsaved = true;
    for (const slice of VIEW_SLICES) {
      state[slice][boardId] = slices[slice];
      markUnsaved(boardId, slice);
    }
    saveBoard(boardId);
  }

  // The board leaves the list before `announce` emits its board.deleted; projecting that writes its slices once more, so they go after.
  function removeBoard(boardId, boards, announce) {
    state.boards = boards;
    boardsUnsaved = true;
    persistBoards();
    announce();
    dropBoard(boardId);
  }

  function boardProjection(boardId) {
    return createProjectionState({ boards: state.boards, ...liveBoard(boardId), ...boardMemory(boardId) });
  }

  function scheduleBoardSnapshot(boardId) {
    checkAndScheduleSnapshot(boardId, {
      fold: (snapshot, events) => fold(boardId, snapshot, events),
      onSaved: onSnapshotSaved
    });
  }

  function liveBoard(boardId) {
    return {
      tasks: safeParseArray(state.tasks[boardId]) || [],
      columns: safeParseArray(state.columns[boardId]) || [],
      labels: safeParseArray(state.labels[boardId]) || [],
      settings: safeParseObject(state.settings[boardId]) || {}
    };
  }

  // A rebuild (`live`) keeps settings written without an event (swimlanes) under the snapshot's.
  function fold(key, snapshot, events, { live = false } = {}) {
    const base = snapshot?.state;
    const slot = boardlessSlots.get(scopeForSnapshotKey(key));
    if (slot) {
      return applyEvents(createProjectionState({
        ...slot.seed(slot.foldBase(base, live)),
        appliedEventIds: base?.appliedEventIds
      }), readableEvents(events));
    }
    return applyEvents(createProjectionState({
      boards: (base?.boards || []).filter((board) => board.id === key),
      tasks: base?.tasks ?? demoTasksForReplay(key, liveBoard(key).tasks),
      columns: base?.columns,
      labels: base?.labels,
      settings: { ...(live ? liveBoard(key).settings : {}), ...(base?.settings || {}) },
      appliedEventIds: base?.appliedEventIds,
      taskTombstones: base?.taskTombstones
    }), events);
  }

  function snapshotToAdopt(key, snapshotState) {
    if (boardlessSlots.has(scopeForSnapshotKey(key))) return snapshotState;
    return { ...snapshotState, tasks: withoutUnheldDemoTasks(key, snapshotState.tasks, liveBoard(key).tasks) };
  }

  // Entities nothing in the event log knows of come from writes that emit no event yet (import), so they stay.
  function rebuild(key, snapshot, events, replaced = createSuperseded()) {
    applyPending(key);
    const projected = fold(key, snapshot, events, { live: true });
    const newest = [snapshot?.hlc, ...events.map((event) => event.hlc)].reduce(laterHlc, null);

    const slot = boardlessSlots.get(scopeForSnapshotKey(key));
    if (slot) {
      if (snapshot) state.snapshotAppliedIds[key] = new Set(snapshot.state.appliedEventIds);
      writeBoardless(slot, key, slot.normalize(slot.pick(projected)), projected.appliedEventIds);
      noteApplied(key, newest);
      return true;
    }

    const live = liveBoard(key);
    const mentioned = new Set([...events, ...replaced.events].map((event) => event.entity_id));
    for (const { state: held } of replaced.snapshots) {
      for (const item of [...held.tasks, ...held.columns, ...held.labels]) mentioned.add(item?.id);
    }
    const taskTombstones = new Set([...boardMemory(key).taskTombstones, ...projected.taskTombstones]);
    const keepUnknown = (rebuilt, current) => [
      ...rebuilt,
      ...current.filter((item) => item?.id && !mentioned.has(item.id) && !rebuilt.some((x) => x.id === item.id))
    ].filter((item) => !taskTombstones.has(item.id));

    const boards = state.boards || [];
    const rebuiltBoard = projected.boards.find((board) => board.id === key);
    if (snapshot) state.snapshotAppliedIds[key] = new Set(snapshot.state.appliedEventIds);

    writeBoard(key, {
      boards: !rebuiltBoard ? boards
        : boards.some((board) => board.id === key) ? boards.map((board) => (board.id === key ? rebuiltBoard : board))
          : [...boards, rebuiltBoard],
      tasks: keepUnknown(projected.tasks, live.tasks),
      columns: keepUnknown(projected.columns, live.columns),
      labels: keepUnknown(projected.labels, live.labels),
      settings: projected.settings,
      taskTombstones,
      appliedEventIds: projected.appliedEventIds
    });
    // A rebuild replaces every list and may swap applied ids for a snapshot's, so all of it is stored.
    BOARD_SLICES.forEach((slice) => markUnsaved(key, slice));
    boardsUnsaved = true;
    saveBoard(key);
    noteApplied(key, newest);
    return true;
  }

  function boardMemory(boardId) {
    return {
      taskTombstones: new Set(safeParseArray(state.taskTombstones[boardId]) || []),
      appliedEventIds: new Set([...snapshotAppliedIds(boardId), ...(safeParseArray(state.appliedEventIds[boardId]) || [])])
    };
  }

  function snapshotAppliedIds(boardId) {
    return state.snapshotAppliedIds[boardId] instanceof Set ? state.snapshotAppliedIds[boardId] : new Set();
  }

  // Once a snapshot holds a key's applied ids, prune them from the live set.
  function onSnapshotSaved(key, snapshotState) {
    state.snapshotAppliedIds[key] = new Set(snapshotState.appliedEventIds);
    setAppliedIds(key, safeParseArray(state.appliedEventIds[key]) || []);
    scheduleReadModelPersist(key, 'appliedEventIds', state.appliedEventIds[key]);
  }

  function setAppliedIds(boardId, appliedIds) {
    const covered = snapshotAppliedIds(boardId);
    state.appliedEventIds[boardId] = [...appliedIds].filter((id) => !covered.has(id));
  }

  // The view and its applied ids are written together, so a stale tab's copy leaves its gap detectable.
  // An undefined `value` means the event changed nothing: only its id is remembered (#138).
  function writeBoardless(slot, key, value, appliedIds, { batched = false } = {}) {
    const viewChanged = value !== undefined;
    if (viewChanged) slot.write(value);
    setAppliedIds(key, appliedIds);
    const scope = commit ?? (batched ? batch : null);
    if (!scope) return persistBoardless(slot, key, viewChanged);
    const pending = scope.boardless.get(key);
    scope.boardless.set(key, { slot, viewChanged: viewChanged || Boolean(pending?.viewChanged) });
  }

  function persistBoardless(slot, key, viewChanged) {
    if (viewChanged) schedulePersist(slot.persistKey, slot.stored());
    scheduleReadModelPersist(key, 'appliedEventIds', state.appliedEventIds[key]);
  }

  function markUnsaved(boardId, slice) {
    if (!unsavedSlices.has(boardId)) unsavedSlices.set(boardId, new Set());
    unsavedSlices.get(boardId).add(slice);
  }

  // True when a slice other than the event memory changed. A slice never stored counts as changed, so a reload keeps it.
  function writeBoard(boardId, projected) {
    const tombstonesBefore = (safeParseArray(state.taskTombstones[boardId]) || []).length;
    const appliedBefore = (safeParseArray(state.appliedEventIds[boardId]) || []).length;
    const changed = VIEW_SLICES.filter((slice) => projected[slice] !== state[slice][boardId]);
    if (projected.taskTombstones.size !== tombstonesBefore) changed.push('taskTombstones');
    const boardsChanged = projected.boards !== state.boards;

    state.boards = projected.boards;
    state.tasks[boardId] = projected.tasks;
    state.columns[boardId] = projected.columns;
    state.labels[boardId] = projected.labels;
    state.settings[boardId] = projected.settings;
    state.taskTombstones[boardId] = [...projected.taskTombstones];
    taskCacheByBoard.set(boardId, projected.tasks);
    setAppliedIds(boardId, projected.appliedEventIds);

    changed.forEach((slice) => markUnsaved(boardId, slice));
    if (boardsChanged) boardsUnsaved = true;
    if (state.appliedEventIds[boardId].length !== appliedBefore) markUnsaved(boardId, 'appliedEventIds');
    return boardsChanged || changed.length > 0;
  }

  function saveBoard(boardId) {
    persistBoards();
    persistBoard(boardId);
  }

  function persistBoards() {
    if (!boardsUnsaved) return;
    boardsUnsaved = false;
    schedulePersist(boardsKey, state.boards, () => { boardsUnsaved = true; });
  }

  // A failed write stored nothing (#256) and a later save only writes what is marked, so it marks the slice again.
  function persistBoard(boardId) {
    const slices = unsavedSlices.get(boardId);
    if (!slices) return;
    unsavedSlices.delete(boardId);
    for (const slice of slices) {
      const onFailed = () => markUnsaved(boardId, slice);
      if (slice === 'settings') schedulePersist(keyFor(boardId, 'settings'), state.settings[boardId], onFailed);
      else scheduleReadModelPersist(boardId, slice, state[slice][boardId], onFailed);
    }
  }

  // Board settings live in the key-value store, the other slices in the read-model store.
  function deleteSlice(boardId, slice) {
    if (slice === 'settings') scheduleDelete(keyFor(boardId, 'settings'));
    else scheduleReadModelDelete(boardId, slice);
  }

  // ── Late events (CONTEXT.md §9): folded onto the snapshot that covers them, then put in order by a rebuild.

  // Committed events the store may not hold yet, which a rebuild reading the store would miss.
  const unstored = new Map();
  const committedDuringRebuild = new Map();
  const rebuilds = new Map();
  const superseded = new Map();

  function noteCommitted(event, stored) {
    committedDuringRebuild.get(snapshotKeyForEvent(event))?.set(event.id, event);
    if (!stored) return;
    unstored.set(event.id, event);
    const forget = () => unstored.delete(event.id);
    stored.then(forget, forget);
  }

  // The events before a covered late event may be gone, so it folds onto the snapshot; false when that already holds it.
  async function foldOntoCoveringSnapshot(event) {
    if (!projecting || classify(event) !== EVENT_ORDER.LATE) return true;
    const key = snapshotKeyForEvent(event);
    const snapshot = await loadSnapshot(key);
    if (!snapshot || compareHlc(event.hlc, snapshot.hlc) > 0) return true;
    if (snapshot.state.appliedEventIds.has(event.id)) return false;
    await saveSnapshot(key, fold(key, snapshot, [event]), snapshot.hlc);
    return true;
  }

  // The rebuild keeps this device's newer stored events (#180) and drops what only the replaced history knew; resolves to what it forgot.
  async function adoptSnapshot(key, snapshotState, hlc) {
    const replaced = await loadSnapshot(key);
    const covered = (await loadEventsAfter(key, replaced?.hlc ?? null)).filter((event) => compareHlc(event.hlc, hlc) <= 0);
    await saveSnapshot(key, projecting ? snapshotToAdopt(key, snapshotState) : snapshotState, hlc);
    const entry = superseded.get(key) ?? createSuperseded();
    if (replaced) entry.snapshots.push(replaced);
    entry.events.push(...covered);
    superseded.set(key, entry);
    await rebuildScope(key);
    const held = replaced ? [...replaced.state.tasks, ...replaced.state.columns, ...replaced.state.labels] : [];
    return [...covered.map((event) => event.entity_id), ...held.map((item) => item?.id)];
  }

  // Another tab adopted a snapshot (#222): only it knows what was replaced, and this rebuild must drop the same.
  function rebuildAfterPeerAdoption(key, forgotten) {
    const entry = superseded.get(key) ?? createSuperseded();
    entry.events.push(...forgotten.map((entity_id) => ({ entity_id })));
    superseded.set(key, entry);
    return rebuildScope(key);
  }

  // Requests for a key that is already waiting to rebuild share that run.
  function rebuildScope(key) {
    const current = rebuilds.get(key);
    if (current?.waiting) return current.promise;
    const entry = { waiting: true };
    entry.promise = (current?.promise ?? Promise.resolve())
      .catch(() => {})
      .then(() => {
        entry.waiting = false;
        return runRebuild(key);
      })
      .finally(() => {
        if (rebuilds.get(key) === entry) rebuilds.delete(key);
      });
    rebuilds.set(key, entry);
    return entry.promise;
  }

  // Events committed while the store is read may be missing from the read; the reducer dedups by id.
  async function runRebuild(key) {
    if (!projecting) return;
    const collected = new Map([...unstored].filter(([, event]) => snapshotKeyForEvent(event) === key));
    const replaced = superseded.get(key);
    superseded.delete(key);
    committedDuringRebuild.set(key, collected);
    try {
      const snapshot = await loadSnapshot(key);
      const stored = await loadEventsAfter(key, snapshot?.hlc ?? null);
      const pending = [...collected.values()].filter((event) => !snapshot || compareHlc(event.hlc, snapshot.hlc) > 0);
      if (projecting && rebuild(key, snapshot, [...stored, ...pending], replaced) && !holdChange()) emit(DATA_CHANGED, { rebuilt: key });
    } finally {
      committedDuringRebuild.delete(key);
    }
  }

  // ── Applying admitted events: the one commit path for local and remote events.

  // Local events project before this returns (ADR-0005 instant UI); the promise settles once stored, or rebuilt if late.
  function apply(event, { origin = EVENT_ORIGIN.LOCAL } = {}) {
    return origin === EVENT_ORIGIN.REMOTE ? applyRemote(event) : commitEvent(event, origin);
  }

  // Projection is in memory, so a batch need not wait for each write before the next event; it awaits them all once.
  async function applyRemote(event, writes = null) {
    if (!await foldOntoCoveringSnapshot(event)) return;
    // Only an event this tab takes moves its clock, so one the covering snapshot already holds does not.
    await observeRemote(event.hlc);
    const written = commitEvent(event, EVENT_ORIGIN.REMOTE, { batched: Boolean(writes) });
    if (!writes) return written;
    // The batch rethrows a failed write after the loop; this only stops it reading as unhandled meanwhile.
    written.catch(() => {});
    writes.push(written);
  }

  function commitEvent(event, origin, { batched = false } = {}) {
    if (state.pausedScopes.has(event.scope)) return Promise.resolve();
    const local = origin === EVENT_ORIGIN.LOCAL;
    const order = projecting ? classify(event) : null;
    // A late local edit still shows at once; the rebuild then puts it in order.
    if (order && (order !== EVENT_ORDER.LATE || local)) {
      if (project(event, { batched }) && !holdChange({ local })) emit(DATA_CHANGED, { event });
    }
    emit(EVENT_EMITTED, event);
    const persisted = getDbRef() ? storeEvent(event, local, batched) : null;
    noteCommitted(event, persisted);
    if (!persisted) return Promise.resolve();
    return order === EVENT_ORDER.LATE ? persisted.then(() => rebuildScope(snapshotKeyForEvent(event))) : persisted;
  }

  function storeEvent(event, local, batched) {
    let heldByCommit = false;
    // A tab still on an older version pushes whatever is unsynced, so a local-only event is stored as needing no push (#389).
    const persisted = persistEvent({ ...event, synced: !local || isLocalOnlyScope(event.scope) })
      .then(() => flushPendingPersists())
      .then(() => {
        // Other tabs and the queue read the store, so they may only hear of an event once it is there.
        if (!batched && !heldByCommit) emit(EVENTS_STORED, { ids: [event.id], local });
      });
    heldByCommit = holdStored(persisted, event.id);
    return persisted;
  }

  // Catch-up's path, in the order given: `admit` is Ingest's verdict per item. Every DATA_CHANGED is a full board render,
  // so the batch signals once at the end; resolves to the events not stored before, for the caller's watermark.
  async function applyRemoteBatch(items, admit) {
    const fresh = [];
    const writes = [];
    beginBatch();
    try {
      for (const item of items) {
        const verdict = await admit(item);
        if (verdict === ADMISSION.STORED) continue;
        fresh.push(item.event);
        if (verdict === ADMISSION.ADMITTED) await applyRemote(item.event, writes);
      }
      await Promise.all(writes);
    } finally {
      endRemoteBatch();
    }
    // The read model the batch deferred is stored before the caller advances its watermark.
    await flushPendingPersists();
    if (fresh.length) emit(EVENTS_STORED, { ids: fresh.map((event) => event.id), local: false });
    return fresh;
  }

  function endRemoteBatch() {
    if (endBatch()) emit(DATA_CHANGED, { batch: true });
  }

  // Stored events this tab has not applied (#222); late ones are put in order by a rebuild once the rest are applied.
  async function applyStored(events) {
    const lateKeys = new Set();
    beginBatch();
    try {
      for (const event of readableEvents(events).sort((a, b) => compareHlc(a.hlc, b.hlc))) {
        // Or the next local edit here could sort before an event this tab already shows.
        await observeRemote(event.hlc);
        const order = projecting ? classify(event) : null;
        if (order === EVENT_ORDER.LATE) lateKeys.add(snapshotKeyForEvent(event));
        else if (order === EVENT_ORDER.IN_ORDER && project(event, { batched: true }) && !holdChange()) {
          emit(DATA_CHANGED, { event });
        }
      }
    } finally {
      endRemoteBatch();
    }
    for (const key of lateKeys) await rebuildScope(key);
  }

  // One redraw and one write per slice for a user mutation (#142); synchronous, to stay in this tick's write batch (#256).
  function commitTogether(mutation) {
    beginCommit();
    try {
      return mutation();
    } finally {
      endCommit(closeCommit);
    }
  }

  function closeCommit({ changed, stored }) {
    if (changed) emit(DATA_CHANGED);
    announceStored(stored);
  }

  // One notice, so another tab folds the mutation as one and never shows half of it. A failed write was already logged.
  function announceStored(stored) {
    if (!stored.length) return;
    Promise.all(stored)
      .then((ids) => emit(EVENTS_STORED, { ids, local: true }))
      .catch(() => {});
  }

  // Adding the same listener again is a no-op, so this is idempotent.
  function startProjecting() {
    projecting = true;
    window.addEventListener('pagehide', persistBatchOnPageHide);
  }

  // Until storage starts projecting, ingested events are only persisted, which boot-time backfill needs.
  function isProjecting() {
    return projecting;
  }

  // Devices from before #179 never recorded it, so it is derived once from the stored events and snapshots.
  async function loadNewestAppliedHlc(db) {
    const stored = safeParseObject(await db.get(KV_STORE, newestAppliedKey));
    if (stored) return { ...stored };

    const newest = {};
    const note = (key, hlc) => {
      if (key && hlc) newest[key] = laterHlc(newest[key], hlc);
    };
    for (const event of await db.getAll(EVENTS_STORE)) note(snapshotKeyForEvent(event), event.hlc);
    for (const key of await db.getAllKeys(SNAPSHOTS_STORE)) note(key, (await db.get(SNAPSHOTS_STORE, key))?.hlc);
    await writeIfDataCurrent(KV_STORE, (store) => store.put(newest, newestAppliedKey));
    return newest;
  }

  // Unreadable data is left as it is: a newer version wrote it, or someone can still rescue it.
  async function loadModule(db, { scope, snapshotKey, persistKey, decodeState }) {
    const snapshot = await db.get(SNAPSHOTS_STORE, snapshotKey);
    const view = decodeState(await db.get(KV_STORE, persistKey));
    const failed = [view, decodeState(snapshot?.payload?.modules?.[scope])].find((decoded) => decoded.kind !== 'valid');
    if (!failed) {
      state.modules[scope] = view.value;
      return;
    }
    state.pausedScopes.add(scope);
    if (failed.kind === 'unsupported') console.warn(`[Kanvana] The ${scope} data on this device was saved by a newer version, so it is left untouched.`);
    else console.error(`[Kanvana] The ${scope} data on this device can't be read, so it is left untouched: ${failed.reason}`);
  }

  async function load() {
    const db = await openStore();
    state.pausedScopes.clear();
    for (const projection of registeredProjections()) await loadModule(db, projection);
    state.boards = safeParseArray(await db.get(KV_STORE, boardsKey)) || [];
    state.globalSettings = normalizeGlobalSettings(await db.get(KV_STORE, globalSettingsKey));
    state.timeTracking = createTimeTrackingState(await db.get(KV_STORE, timeTrackingKey));

    const loadSlice = (key, slice) => (slice === 'settings'
      ? db.get(KV_STORE, keyFor(key, slice))
      : db.get(READ_MODEL_STORE, readModelKeyFor(key, slice)));
    for (const board of state.boards) {
      for (const slice of VIEW_SLICES) state[slice][board.id] = (await loadSlice(board.id, slice)) ?? null;
      state.taskTombstones[board.id] = (await loadSlice(board.id, 'taskTombstones')) ?? [];
    }
    for (const key of [...state.boards.map((board) => board.id), GLOBAL_SNAPSHOT_KEY, TIMETRACKING_SNAPSHOT_KEY, ...readableModuleKeys()]) {
      state.appliedEventIds[key] = (await loadSlice(key, 'appliedEventIds')) ?? [];
      state.snapshotAppliedIds[key] = (await loadSnapshot(key))?.state.appliedEventIds ?? new Set();
    }
    state.newestAppliedHlc = await loadNewestAppliedHlc(db);
  }

  function readableModuleKeys() {
    return registeredProjections().filter(({ scope }) => !state.pausedScopes.has(scope)).map(({ snapshotKey }) => snapshotKey);
  }

  // ── Reads: queued catch-up events are applied first, so a read never sees a stale board.

  function boards() {
    applyAllPending();
    return state.boards;
  }

  // Each slice parsed, or null when the board has never stored it.
  function board(boardId) {
    applyAllPending();
    return {
      tasks: safeParseArray(state.tasks[boardId]),
      columns: safeParseArray(state.columns[boardId]),
      labels: safeParseArray(state.labels[boardId]),
      settings: safeParseObject(state.settings[boardId])
    };
  }

  function timeTracking() {
    return createTimeTrackingState(state.timeTracking);
  }

  // Null when the module's stored data can't be read by this version.
  function moduleState(scope) {
    return state.pausedScopes.has(scope) ? null : state.modules[scope] ?? null;
  }

  function cachedTasks(boardId) {
    return taskCacheByBoard.get(boardId);
  }

  function cacheTasks(boardId, tasks) {
    taskCacheByBoard.set(boardId, tasks);
  }

  // ── Board settings no event carries (swimlanes, display toggles); a rebuild keeps them (see fold).

  function writeBoardSettings(boardId, settings) {
    state.settings[boardId] = settings;
    schedulePersist(keyFor(boardId, 'settings'), settings);
  }

  // Another tab stored them (#222); this tab's old copy would undo them on its next board save. True when taken.
  async function refreshBoardSettings(boardId) {
    const db = await openStore();
    const stored = safeParseObject(await db.get(KV_STORE, keyFor(boardId, 'settings')));
    if (!stored) return false;
    state.settings[boardId] = stored;
    return true;
  }

  function reset() {
    state = emptyState();
    taskCacheByBoard.clear();
    batch = null;
    commit = null;
    unsavedSlices.clear();
    boardsUnsaved = false;
    projecting = false;
    window.removeEventListener('pagehide', persistBatchOnPageHide);
  }

  return {
    // Storage's side: loading, reads, and the writes no event carries.
    load, startProjecting, reset, addBoard, removeBoard,
    boards, board, globalSettings: loadGlobalSettings, timeTracking, moduleState, cachedTasks, cacheTasks,
    writeBoardSettings, refreshBoardSettings,
    // Ingest's side: applying admitted events, and the reads admission needs.
    apply, applyRemoteBatch, applyStored, commitTogether, adoptSnapshot, rebuildAfterPeerAdoption, missedEvents, isProjecting
  };
}
