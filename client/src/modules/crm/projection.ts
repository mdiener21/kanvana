// The CRM's event types and the pure reducer that folds them into its read model.
import type { Decoded, EventEnvelope, Projection } from '../../core/module-contracts.ts';
import { CRM_STATE_VERSION, DEFAULT_SETTINGS, ENTITY_KINDS, fieldEntries } from './schema.ts';
import type { CrmRecord, CrmSettings, CrmState, EntityKind } from './schema.ts';
import { cleanFields, cleanSettings, emptyFields, isPlainObject } from './values.ts';

export const CRM_SCOPE = 'crm';

type Fields = Readonly<Record<string, string | number | null>>;
type RecordEventType = `crm_${EntityKind}.${'created' | 'updated' | 'deleted'}`;

export type CrmEvent = EventEnvelope & (
  | { readonly type: RecordEventType; readonly payload: { readonly fields?: Fields; readonly ref?: string | null } }
  | { readonly type: 'crm_settings.updated'; readonly payload: { readonly settings: Partial<CrmSettings> } }
);

const RECORD_EVENTS: ReadonlyMap<string, { kind: EntityKind; verb: 'created' | 'updated' | 'deleted' }> = new Map(
  ENTITY_KINDS.flatMap((kind) => (['created', 'updated', 'deleted'] as const).map((verb) => [`crm_${kind}.${verb}`, { kind, verb }] as const))
);

const isComplete = (kind: EntityKind, fields: Fields) =>
  fieldEntries(kind).every(([key, def]) => !def.required || (fields[key] ?? null) !== null);

// Ids become object keys, so `__proto__` and the like must not pass.
const isSafeId = (id: unknown): id is string => typeof id === 'string' && /^[\w-]{1,64}$/.test(id) && !id.startsWith('__');
const cleanRef = (ref: unknown) => (typeof ref === 'string' && ref.trim() !== '' ? ref.trim().slice(0, 64) : null);

function decodeEvent(event: EventEnvelope): Decoded<CrmEvent> {
  if (event.type === 'crm_settings.updated') {
    return { kind: 'valid', value: { ...event, type: event.type, payload: { settings: cleanSettings(event.payload.settings) } } };
  }
  const match = RECORD_EVENTS.get(event.type);
  if (!match) return { kind: 'unsupported' };
  if (!isSafeId(event.entity_id)) return { kind: 'invalid', reason: 'missing or unsafe entity_id' };
  const type = event.type as RecordEventType;
  if (match.verb === 'deleted') return { kind: 'valid', value: { ...event, type, payload: {} } };
  if (!isPlainObject(event.payload.fields)) return { kind: 'invalid', reason: 'payload.fields is not an object' };
  const fields = cleanFields(match.kind, event.payload.fields);
  if (match.verb === 'updated') return { kind: 'valid', value: { ...event, type, payload: { fields } } };
  const complete = { ...emptyFields(match.kind), ...fields };
  if (!isComplete(match.kind, complete)) return { kind: 'invalid', reason: 'a required field is missing' };
  return { kind: 'valid', value: { ...event, type, payload: { fields: complete, ref: cleanRef(event.payload.ref) } } };
}

export function initialCrmState(): CrmState {
  return {
    version: CRM_STATE_VERSION,
    records: Object.fromEntries(ENTITY_KINDS.map((kind) => [kind, {}])) as unknown as CrmState['records'],
    settings: DEFAULT_SETTINGS
  };
}

function decodeRecord(kind: EntityKind, id: string, raw: unknown): CrmRecord | null {
  if (!isSafeId(id) || !isPlainObject(raw)) return null;
  const fields = { ...emptyFields(kind), ...cleanFields(kind, raw) };
  if (!isComplete(kind, fields)) return null;
  const createdAt = typeof raw.createdAt === 'string' ? raw.createdAt : '';
  const updatedAt = typeof raw.updatedAt === 'string' ? raw.updatedAt : createdAt;
  return { ...fields, id, ref: cleanRef(raw.ref), createdAt, updatedAt } as unknown as CrmRecord;
}

// Also reads the records of a backup file, which has the same shape.
export function decodeCrmState(raw: unknown): Decoded<CrmState> {
  if (raw === undefined || raw === null) return { kind: 'valid', value: initialCrmState() };
  if (!isPlainObject(raw) || typeof raw.version !== 'number') return { kind: 'invalid', reason: 'no version' };
  if (raw.version > CRM_STATE_VERSION) return { kind: 'unsupported' };
  const given = isPlainObject(raw.records) ? raw.records : {};
  const records = Object.fromEntries(ENTITY_KINDS.map((kind) => {
    const stored = isPlainObject(given[kind]) ? given[kind] : {};
    return [kind, Object.fromEntries(Object.entries(stored).flatMap(([id, value]) => {
      const record = decodeRecord(kind, id, value);
      return record ? [[id, record]] : [];
    }))];
  })) as unknown as CrmState['records'];
  return { kind: 'valid', value: { version: CRM_STATE_VERSION, records, settings: { ...DEFAULT_SETTINGS, ...cleanSettings(raw.settings) } } };
}

function withRecords(state: CrmState, kind: EntityKind, records: Readonly<Record<string, unknown>>): CrmState {
  return { ...state, records: { ...state.records, [kind]: records } };
}

function reduce(state: CrmState, event: CrmEvent): CrmState {
  if (event.type === 'crm_settings.updated') {
    const settings = { ...state.settings, ...event.payload.settings };
    return JSON.stringify(settings) === JSON.stringify(state.settings) ? state : { ...state, settings };
  }
  const match = RECORD_EVENTS.get(event.type);
  if (!match) return state;
  const { kind, verb } = match;
  const id = event.entity_id;
  const records: Readonly<Record<string, CrmRecord>> = state.records[kind];
  const current = Object.hasOwn(records, id) ? records[id] : undefined;
  if (verb === 'created') {
    if (current) return state;
    return withRecords(state, kind, {
      ...records,
      [id]: { ...event.payload.fields, id, ref: event.payload.ref ?? null, createdAt: event.at, updatedAt: event.at }
    });
  }
  if (!current) return state;
  if (verb === 'updated') {
    const values = current as unknown as Fields;
    if (Object.entries(event.payload.fields ?? {}).every(([key, value]) => value === values[key])) return state;
    return withRecords(state, kind, { ...records, [id]: { ...current, ...event.payload.fields, updatedAt: event.at } });
  }
  const { [id]: _deleted, ...rest } = records;
  return withRecords(state, kind, rest);
}

export const crmProjection: Projection<CrmState, CrmEvent> = {
  scope: CRM_SCOPE,
  snapshotKey: '__crm__',
  persistKey: 'kanvana:crm',
  sync: 'local-only',
  initialState: initialCrmState,
  decodeEvent,
  decodeState: decodeCrmState,
  reduce
};
