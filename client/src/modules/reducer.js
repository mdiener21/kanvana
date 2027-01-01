import { projectionForScope } from '../core/registry.ts';
import { EVENT_SCOPE, isDoneColumn } from './constants.js';
import { isCustomerInUse, isProjectInUse } from './timetracking-model.js';

const isPlainObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);

// tombstones: id → snapshot of deleted customers / projects, so a reference that raced
// the delete (logged on another device) can restore its parent instead of orphaning.
export function createTimeTrackingState(seed = {}) {
  const source = isPlainObject(seed) ? seed : {};
  const tombstones = isPlainObject(source.tombstones) ? source.tombstones : {};
  return {
    customers: Array.isArray(source.customers) ? source.customers : [],
    projects: Array.isArray(source.projects) ? source.projects : [],
    timeEntries: Array.isArray(source.timeEntries) ? source.timeEntries : [],
    tombstones: {
      customers: isPlainObject(tombstones.customers) ? tombstones.customers : {},
      projects: isPlainObject(tombstones.projects) ? tombstones.projects : {}
    }
  };
}

export function createProjectionState(seed = {}) {
  return {
    boards: Array.isArray(seed.boards) ? seed.boards : [],
    tasks: Array.isArray(seed.tasks) ? seed.tasks : [],
    columns: Array.isArray(seed.columns) ? seed.columns : [],
    labels: Array.isArray(seed.labels) ? seed.labels : [],
    settings: seed.settings && typeof seed.settings === 'object' ? seed.settings : {},
    globalSettings: seed.globalSettings && typeof seed.globalSettings === 'object' ? seed.globalSettings : {},
    timeTracking: createTimeTrackingState(seed.timeTracking),
    modules: isPlainObject(seed.modules) ? seed.modules : {},
    appliedEventIds: seed.appliedEventIds instanceof Set ? new Set(seed.appliedEventIds) : new Set(),
    taskTombstones: seed.taskTombstones instanceof Set ? new Set(seed.taskTombstones) : new Set()
  };
}

function cloneTimeTracking(timeTracking) {
  return {
    customers: timeTracking.customers.map((customer) => ({ ...customer })),
    projects: timeTracking.projects.map((project) => ({ ...project })),
    timeEntries: timeTracking.timeEntries.map((entry) => ({ ...entry })),
    tombstones: {
      customers: { ...timeTracking.tombstones.customers },
      projects: { ...timeTracking.tombstones.projects }
    }
  };
}

// A slice an event leaves alone keeps its reference, which the projector reads as "nothing to store"; only applied ids mutate in a run.
function withOwnAppliedIds(state) {
  return { ...state, appliedEventIds: new Set(state.appliedEventIds) };
}

// Keeps the list itself when no item changed, so an event for an absent entity leaves its slice untouched.
function mapChanged(items, update) {
  const next = items.map(update);
  return next.some((item, index) => item !== items[index]) ? next : items;
}

function applyTaskCreated(state, event) {
  if (state.taskTombstones.has(event.entity_id) || state.tasks.some((task) => task.id === event.entity_id)) return state;
  return {
    ...state,
    tasks: [...state.tasks, { ...(event.payload?.task || event.payload?.fields || {}), id: event.entity_id }]
  };
}

function applyTaskUpdated(state, event) {
  if (state.taskTombstones.has(event.entity_id)) return state;
  const fields = event.payload?.fields && typeof event.payload.fields === 'object' ? event.payload.fields : {};
  return {
    ...state,
    tasks: mapChanged(state.tasks, (task) => (
      task.id === event.entity_id ? { ...task, ...fields, id: task.id } : task
    ))
  };
}

function applyTaskMoved(state, event) {
  if (state.taskTombstones.has(event.entity_id)) return state;
  const order = Array.isArray(event.payload?.order) ? event.payload.order : [];
  const orderByTaskId = new Map(order.map((entry) => [entry.id, entry]));

  return {
    ...state,
    tasks: mapChanged(state.tasks, (task) => {
      const entry = orderByTaskId.get(task.id);
      if (!entry) return task;

      const nextTask = {
        ...task,
        column: typeof entry.column === 'string' ? entry.column : task.column,
        order: Number.isFinite(entry.order) ? entry.order : task.order
      };

      if (task.id === event.entity_id && task.column !== nextTask.column) {
        const history = Array.isArray(task.columnHistory) && task.columnHistory.length
          ? [...task.columnHistory]
          : [{ column: task.column, at: task.creationDate || task.changeDate || event.at }];
        history.push({ column: nextTask.column, at: event.at });
        nextTask.columnHistory = history;
        nextTask.changeDate = event.at;

        // Derive doneDate from the move so it replays from events alone (ADR-0005):
        // entering the done column stamps it, leaving clears it.
        const wasDone = isDoneColumn(state.columns.find((column) => column.id === task.column));
        const isDone = isDoneColumn(state.columns.find((column) => column.id === nextTask.column));
        if (isDone && !wasDone) {
          nextTask.doneDate = event.at;
        } else if (wasDone && !isDone) {
          delete nextTask.doneDate;
        }
      }

      return nextTask;
    })
  };
}

function applyTaskDeleted(state, event) {
  const nextTombstones = new Set(state.taskTombstones);
  nextTombstones.add(event.entity_id);
  return {
    ...state,
    tasks: state.tasks.filter((task) => task.id !== event.entity_id),
    taskTombstones: nextTombstones
  };
}

function updateTaskById(state, taskId, updater) {
  if (state.taskTombstones.has(taskId)) return state;
  return {
    ...state,
    tasks: mapChanged(state.tasks, (task) => (task.id === taskId ? updater(task) : task))
  };
}

function applySubtaskAdded(state, event) {
  const subtask = event.payload?.subtask;
  if (!subtask || typeof subtask !== 'object') return state;
  return updateTaskById(state, event.entity_id, (task) => ({
    ...task,
    subTasks: [...(Array.isArray(task.subTasks) ? task.subTasks : []), { ...subtask }]
  }));
}

function applySubtaskRemoved(state, event) {
  const subtaskId = event.payload?.subtask_id;
  return updateTaskById(state, event.entity_id, (task) => ({
    ...task,
    subTasks: (Array.isArray(task.subTasks) ? task.subTasks : []).filter((subtask) => subtask.id !== subtaskId)
  }));
}

function applySubtaskToggled(state, event) {
  const subtaskId = event.payload?.subtask_id;
  const completed = event.payload?.completed === true;
  return updateTaskById(state, event.entity_id, (task) => ({
    ...task,
    subTasks: (Array.isArray(task.subTasks) ? task.subTasks : []).map((subtask) => (
      subtask.id === subtaskId ? { ...subtask, completed } : subtask
    ))
  }));
}

function applySubtaskTextChanged(state, event) {
  const subtaskId = event.payload?.subtask_id;
  const title = typeof event.payload?.title === 'string' ? event.payload.title : '';
  return updateTaskById(state, event.entity_id, (task) => ({
    ...task,
    subTasks: (Array.isArray(task.subTasks) ? task.subTasks : []).map((subtask) => (
      subtask.id === subtaskId ? { ...subtask, title } : subtask
    ))
  }));
}

function applyRelationshipAdded(state, event) {
  const relationship = event.payload?.relationship;
  if (!relationship || typeof relationship !== 'object') return state;
  return updateTaskById(state, event.entity_id, (task) => {
    const relationships = Array.isArray(task.relationships) ? task.relationships : [];
    const exists = relationships.some((entry) => entry.targetTaskId === relationship.targetTaskId && entry.type === relationship.type);
    return exists ? task : { ...task, relationships: [...relationships, { ...relationship }] };
  });
}

function applyRelationshipRemoved(state, event) {
  const targetTaskId = event.payload?.targetTaskId;
  const relationshipType = event.payload?.relationship_type;
  return updateTaskById(state, event.entity_id, (task) => ({
    ...task,
    relationships: (Array.isArray(task.relationships) ? task.relationships : [])
      .filter((entry) => !(entry.targetTaskId === targetTaskId && entry.type === relationshipType))
  }));
}

function applyLabelAddedToTask(state, event) {
  const labelId = event.payload?.label_id;
  if (typeof labelId !== 'string' || !labelId) return state;
  return updateTaskById(state, event.entity_id, (task) => {
    const labels = Array.isArray(task.labels) ? task.labels : [];
    return labels.includes(labelId) ? task : { ...task, labels: [...labels, labelId] };
  });
}

function applyLabelRemovedFromTask(state, event) {
  const labelId = event.payload?.label_id;
  return updateTaskById(state, event.entity_id, (task) => ({
    ...task,
    labels: (Array.isArray(task.labels) ? task.labels : []).filter((id) => id !== labelId)
  }));
}

function applyLabelCreated(state, event) {
  if (state.labels.some((label) => label.id === event.entity_id)) return state;
  return {
    ...state,
    labels: [...state.labels, { ...(event.payload?.label || event.payload?.fields || {}), id: event.entity_id }]
  };
}

function applyLabelUpdated(state, event) {
  const fields = event.payload?.fields && typeof event.payload.fields === 'object' ? event.payload.fields : {};
  return {
    ...state,
    labels: mapChanged(state.labels, (label) => (label.id === event.entity_id ? { ...label, ...fields, id: label.id } : label))
  };
}

function applyLabelDeleted(state, event) {
  return {
    ...state,
    labels: mapChanged(state.labels, (label) => (label.id === event.entity_id ? { ...label, deleted: true } : label))
  };
}

function applyColumnCreated(state, event) {
  if (state.columns.some((column) => column.id === event.entity_id)) return state;
  return {
    ...state,
    columns: [...state.columns, { ...(event.payload?.column || event.payload?.fields || {}), id: event.entity_id }]
  };
}

function applyColumnUpdated(state, event) {
  const fields = event.payload?.fields && typeof event.payload.fields === 'object' ? event.payload.fields : {};
  return {
    ...state,
    columns: mapChanged(state.columns, (column) => (column.id === event.entity_id ? { ...column, ...fields, id: column.id } : column))
  };
}

function applyColumnDeleted(state, event) {
  return {
    ...state,
    columns: mapChanged(state.columns, (column) => (column.id === event.entity_id ? { ...column, deleted: true } : column))
  };
}

function applyColumnReordered(state, event) {
  const order = Array.isArray(event.payload?.order) ? event.payload.order : [];
  const orderByColumnId = new Map(order.map((entry) => [entry.id, entry.order]));
  return {
    ...state,
    columns: mapChanged(state.columns, (column) => (
      orderByColumnId.has(column.id) ? { ...column, order: orderByColumnId.get(column.id) } : column
    ))
  };
}

function applyBoardCreated(state, event) {
  if (state.boards.some((board) => board.id === event.entity_id)) return state;
  return {
    ...state,
    boards: [...state.boards, { ...(event.payload?.board || event.payload?.fields || {}), id: event.entity_id }]
  };
}

function applyBoardUpdated(state, event) {
  const fields = event.payload?.fields && typeof event.payload.fields === 'object' ? event.payload.fields : {};
  return {
    ...state,
    boards: mapChanged(state.boards, (board) => (board.id === event.entity_id ? { ...board, ...fields, id: board.id } : board))
  };
}

function applyBoardDeleted(state, event) {
  return {
    ...state,
    boards: mapChanged(state.boards, (board) => (board.id === event.entity_id ? { ...board, deleted: true } : board))
  };
}

function applySettingsUpdated(state, event) {
  const fields = event.payload?.fields && typeof event.payload.fields === 'object' ? event.payload.fields : {};
  const scope = event.scope ?? EVENT_SCOPE.BOARD;
  if (scope === EVENT_SCOPE.GLOBAL) return { ...state, globalSettings: { ...state.globalSettings, ...fields } };
  if (scope === EVENT_SCOPE.BOARD) return { ...state, settings: { ...state.settings, ...fields } };
  return state; // timetracking owns no settings; the spec routes them through global
}

// ── Time-tracking handlers ─────────────────────────────────────────────────────

function applyCustomerCreated(state, event) {
  if (state.timeTracking.customers.some((c) => c.id === event.entity_id)) return state;
  const tt = cloneTimeTracking(state.timeTracking);
  return { ...state, timeTracking: { ...tt, customers: [...tt.customers, { ...event.payload.customer, id: event.entity_id }] } };
}

function updateTimeTrackingItem(collection) {
  return (state, event) => {
    const fields = event.payload?.fields && typeof event.payload.fields === 'object' ? event.payload.fields : {};
    const tt = cloneTimeTracking(state.timeTracking);
    tt[collection] = tt[collection].map((item) => item.id === event.entity_id ? { ...item, ...fields, id: item.id } : item);
    return { ...state, timeTracking: tt };
  };
}

// Brings a tombstoned item back as archived; a no-op when it exists or was never deleted.
function restoreArchived(tt, collection, id) {
  const snapshot = tt.tombstones[collection][id];
  if (!snapshot || tt[collection].some((x) => x.id === id)) return;
  delete tt.tombstones[collection][id];
  tt[collection].push({ ...snapshot, id, archived: true });
}

function restoreProjectAndCustomer(tt, projectId) {
  restoreArchived(tt, 'projects', projectId);
  const project = tt.projects.find((p) => p.id === projectId);
  if (project) restoreArchived(tt, 'customers', project.customerId);
}

function applyProjectCreated(state, event) {
  if (state.timeTracking.projects.some((p) => p.id === event.entity_id)) return state;
  const tt = cloneTimeTracking(state.timeTracking);
  const project = { ...event.payload.project, id: event.entity_id };
  restoreArchived(tt, 'customers', project.customerId);
  tt.projects.push(project);
  return { ...state, timeTracking: tt };
}

function applyTimeEntryCreated(state, event) {
  if (state.timeTracking.timeEntries.some((e) => e.id === event.entity_id)) return state;
  const tt = cloneTimeTracking(state.timeTracking);
  const timeEntry = { ...event.payload.timeEntry, id: event.entity_id };
  restoreProjectAndCustomer(tt, timeEntry.projectId);
  tt.timeEntries.push(timeEntry);
  return { ...state, timeTracking: tt };
}

function applyTimeEntryUpdated(state, event) {
  const fields = event.payload?.fields && typeof event.payload.fields === 'object' ? event.payload.fields : {};
  const tt = cloneTimeTracking(state.timeTracking);
  return {
    ...state,
    timeTracking: { ...tt, timeEntries: tt.timeEntries.map((e) => (e.id === event.entity_id ? { ...e, ...fields, id: e.id } : e)) }
  };
}

function applyTimeEntryDeleted(state, event) {
  const tt = cloneTimeTracking(state.timeTracking);
  return { ...state, timeTracking: { ...tt, timeEntries: tt.timeEntries.filter((e) => e.id !== event.entity_id) } };
}

function archiveHandler(collection, archived) {
  return (state, event) => {
    const tt = cloneTimeTracking(state.timeTracking);
    return {
      ...state,
      timeTracking: { ...tt, [collection]: tt[collection].map((x) => (x.id === event.entity_id ? { ...x, archived } : x)) }
    };
  };
}

// A delete that raced a new reference (e.g. an entry logged on another device) must not orphan it.
// Whichever arrives first, the item ends up archived: an in-use delete archives instead, and a
// reference arriving after the delete restores the tombstoned item (payload[entity]) as archived.
function guardedDeleteHandler(collection, entity, inUse) {
  const archive = archiveHandler(collection, true);
  return (state, event) => {
    if (inUse(state.timeTracking, event.entity_id)) return archive(state, event);
    const tt = cloneTimeTracking(state.timeTracking);
    const item = tt[collection].find((x) => x.id === event.entity_id) ?? event.payload?.[entity];
    if (item) tt.tombstones[collection][event.entity_id] = { ...item, id: event.entity_id };
    return { ...state, timeTracking: { ...tt, [collection]: tt[collection].filter((x) => x.id !== event.entity_id) } };
  };
}

const handlers = {
  'task.created': applyTaskCreated,
  'task.updated': applyTaskUpdated,
  'task.moved': applyTaskMoved,
  'task.deleted': applyTaskDeleted,
  'subtask.added': applySubtaskAdded,
  'subtask.removed': applySubtaskRemoved,
  'subtask.toggled': applySubtaskToggled,
  'subtask.text_changed': applySubtaskTextChanged,
  'relationship.added': applyRelationshipAdded,
  'relationship.removed': applyRelationshipRemoved,
  'label.added_to_task': applyLabelAddedToTask,
  'label.removed_from_task': applyLabelRemovedFromTask,
  'label.created': applyLabelCreated,
  'label.updated': applyLabelUpdated,
  'label.deleted': applyLabelDeleted,
  'column.created': applyColumnCreated,
  'column.updated': applyColumnUpdated,
  'column.deleted': applyColumnDeleted,
  'column.reordered': applyColumnReordered,
  'board.created': applyBoardCreated,
  'board.updated': applyBoardUpdated,
  'board.deleted': applyBoardDeleted,
  'settings.updated': applySettingsUpdated,
  'customer.created': applyCustomerCreated,
  'customer.updated': updateTimeTrackingItem('customers'),
  'customer.archived': archiveHandler('customers', true),
  'customer.unarchived': archiveHandler('customers', false),
  'customer.deleted': guardedDeleteHandler('customers', 'customer', isCustomerInUse),
  'project.created': applyProjectCreated,
  'project.updated': updateTimeTrackingItem('projects'),
  'project.archived': archiveHandler('projects', true),
  'project.unarchived': archiveHandler('projects', false),
  'project.deleted': guardedDeleteHandler('projects', 'project', isProjectInUse),
  'time_entry.created': applyTimeEntryCreated,
  'time_entry.updated': applyTimeEntryUpdated,
  'time_entry.deleted': applyTimeEntryDeleted
};

// An optional application folds its own events (#389); the same state back means the event changed nothing.
function moduleHandler(projection) {
  return (state, event) => {
    const before = state.modules[projection.scope] ?? projection.initialState();
    const after = projection.reduce(before, event);
    return after === before ? state : { ...state, modules: { ...state.modules, [projection.scope]: after } };
  };
}

function handlerFor(event) {
  const projection = projectionForScope(event.scope);
  if (projection) return moduleHandler(projection);
  return Object.hasOwn(handlers, event.type) ? handlers[event.type] : null;
}

// A run's working state (`copy` = identity) already has its own applied ids, so it can take many events in turn.
function applyOne(state, event, copy) {
  if (state.appliedEventIds.has(event.id)) return state;

  const handler = handlerFor(event);
  if (!handler) {
    console.warn(`Unknown event type: ${event.type}`);
    return state;
  }

  const next = handler(copy(state), event);
  next.appliedEventIds.add(event.id);
  return next;
}

export function applyEvent(state, event) {
  return applyOne(state, event, withOwnAppliedIds);
}

export function applyEvents(state, events) {
  return [...events].sort((a, b) => {
    if (a.hlc.wallTime !== b.hlc.wallTime) return a.hlc.wallTime - b.hlc.wallTime;
    if (a.hlc.counter !== b.hlc.counter) return a.hlc.counter - b.hlc.counter;
    return a.hlc.nodeId < b.hlc.nodeId ? -1 : a.hlc.nodeId > b.hlc.nodeId ? 1 : 0;
  }).reduce((working, event) => applyOne(working, event, (same) => same), withOwnAppliedIds(state));
}
