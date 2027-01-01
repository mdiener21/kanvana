// The CRM's public commands. Loads no storage itself, so tests can back it with the reducer alone.
import type { Failure, FailureCode, Id, Result } from '../../core/module-contracts.ts';
import { CRM_SCOPE } from './projection.ts';
import { addBusinessDays, findRecord, localDay, recordTitle, recordsOf, referencesTo } from './queries.ts';
import { ENTITY_KINDS, entityDef, fieldEntries } from './schema.ts';
import type { CrmFields, CrmRecord, CrmSettings, CrmState, EntityKind, Stage } from './schema.ts';
import { cleanSettings, emptyFields, parseField } from './values.ts';

export interface EmitInput {
  readonly type: string;
  readonly scope: string;
  readonly entityId: string;
  readonly payload: Readonly<Record<string, unknown>>;
}

export interface CrmDependencies {
  // null when this version can't read the stored CRM data.
  readState(): CrmState | null;
  emit(event: EmitInput): void;
  // Runs the mutation as one save and one redraw.
  commitTogether<T>(mutation: () => T): T;
  subscribe(listener: () => void): () => void;
  newId(): string;
  today?(): string;
}

// Raw form values are allowed: every value is parsed before it is stored.
export type FieldInput<K extends EntityKind> = { readonly [F in keyof CrmFields<K>]?: CrmFields<K>[F] | string | number | null };

export interface ImportRecord {
  readonly kind: EntityKind;
  // The id to create the record under. Links between imported records use these ids.
  readonly id: string;
  readonly ref: string | null;
  readonly fields: Readonly<Record<string, string | number | null>>;
}
export interface ImportBundle {
  readonly records: readonly ImportRecord[];
  readonly settings: Partial<CrmSettings> | null;
}
export interface ImportEntry {
  readonly kind: EntityKind;
  readonly id: string;
  readonly change: 'new' | 'changed' | 'same';
  readonly ref: string | null;
  readonly fields: Readonly<Record<string, string | number | null>>;
}
export interface ImportPlan {
  readonly entries: readonly ImportEntry[];
  readonly settings: Partial<CrmSettings> | null;
  readonly counts: Readonly<Record<EntityKind, { readonly added: number; readonly changed: number; readonly same: number }>>;
}

export interface OutreachInput {
  readonly accountId: string;
  readonly opportunityId?: string | null;
  readonly contactId?: string | null;
  readonly date?: string;
  readonly summary: string;
  readonly scheduleFollowUp: boolean;
}
export interface OutreachResult {
  readonly activityId: Id<'activity'>;
  readonly followUp: CrmRecord<'task'> | null;
  // Why no follow-up was made although one was asked for.
  readonly followUpSkipped: string | null;
}

const fail = (code: FailureCode, message: string, field?: string): Failure => ({ ok: false, error: field ? { code, message, field } : { code, message } });
const UNAVAILABLE = fail('MODULE_UNAVAILABLE', 'The CRM data on this device was saved by a newer version of Kanvana. Update this page to use it.');

const FOLLOW_UPS = ['Short follow-up with something new', 'Follow up with a relevant example or reference', 'Final polite follow-up', 'Review for a new opportunity'];

export function createCrm({ readState, emit, commitTogether, subscribe, newId, today = () => localDay() }: CrmDependencies) {
  const emitFor = (type: string, entityId: string, payload: Readonly<Record<string, unknown>>) => emit({ type, scope: CRM_SCOPE, entityId, payload });

  function parseInput(state: CrmState, kind: EntityKind, input: Readonly<Record<string, unknown>>, current: Readonly<Record<string, unknown>>): Result<Record<string, string | number | null>> {
    const fields: Record<string, string | number | null> = {};
    for (const [key, def] of fieldEntries(kind)) {
      if (!Object.hasOwn(input, key)) continue;
      const parsed = parseField(def, input[key]);
      if (!parsed.ok) return fail('INVALID_INPUT', parsed.message, key);
      fields[key] = parsed.value;
    }
    const merged: Readonly<Record<string, unknown>> = { ...current, ...fields };
    for (const [key, def] of fieldEntries(kind)) {
      const value = merged[key] ?? null;
      if (def.required && value === null) return fail('INVALID_INPUT', `${def.label} is required.`, key);
      // A link left as it was may point at a record this device doesn't hold, so only new links are checked.
      if (def.type !== 'ref' || value === null) continue;
      const moved = key !== 'accountId' && Object.hasOwn(fields, 'accountId') && fields.accountId !== current.accountId;
      if (value === current[key] && !moved) continue;
      const target = findRecord(state, def.ref, String(value));
      if (!target) return fail('NOT_FOUND', `${def.label} no longer exists.`, key);
      const targetAccount = (target as { accountId?: string | null }).accountId;
      if (targetAccount !== undefined && targetAccount !== merged.accountId) return fail('CONFLICT', `${def.label} belongs to another account.`, key);
    }
    return { ok: true, value: fields };
  }

  // The reducer projects synchronously, so the record is there to read back unless the event was refused.
  function readBack<K extends EntityKind>(kind: K, id: string): Result<CrmRecord<K>> {
    const state = readState();
    const record = state && findRecord(state, kind, id);
    return record ? { ok: true, value: record } : fail('INVALID_INPUT', `The ${entityDef(kind).label.toLowerCase()} could not be saved.`);
  }

  function create<K extends EntityKind>(kind: K, input: FieldInput<K>): Result<CrmRecord<K>> {
    const state = readState();
    if (!state) return UNAVAILABLE;
    const empty = emptyFields(kind);
    const parsed = parseInput(state, kind, { ...empty, ...input }, {});
    if (!parsed.ok) return parsed;
    const id = newId();
    emitFor(`crm_${kind}.created`, id, { fields: parsed.value, ref: null });
    return readBack(kind, id);
  }

  function update<K extends EntityKind>(kind: K, id: string, patch: FieldInput<K>): Result<CrmRecord<K>> {
    const state = readState();
    if (!state) return UNAVAILABLE;
    const record = findRecord(state, kind, id);
    if (!record) return fail('NOT_FOUND', `That ${entityDef(kind).label.toLowerCase()} no longer exists.`);
    const current = record as unknown as Readonly<Record<string, unknown>>;
    const parsed = parseInput(state, kind, patch, current);
    if (!parsed.ok) return parsed;
    const changed = Object.fromEntries(Object.entries(parsed.value).filter(([key, value]) => value !== current[key]));
    if (Object.keys(changed).length === 0) return { ok: true, value: record };
    const list = Object.hasOwn(changed, 'accountId') ? listReferences(state, kind, id) : '';
    if (list) return fail('CONFLICT', `${recordTitle(state, kind, record)} is still linked to ${list} of its account. Change those first.`, 'accountId');
    emitFor(`crm_${kind}.updated`, id, { fields: changed });
    return readBack(kind, id);
  }

  const listReferences = (state: CrmState, kind: EntityKind, id: string) => referencesTo(state, kind, id)
    .map((user) => `${user.count} ${(user.count === 1 ? entityDef(user.kind).label : entityDef(user.kind).plural).toLowerCase()}`).join(', ');

  function remove(kind: EntityKind, id: string): Result<null> {
    const state = readState();
    if (!state) return UNAVAILABLE;
    const record = findRecord(state, kind, id);
    if (!record) return fail('NOT_FOUND', `That ${entityDef(kind).label.toLowerCase()} no longer exists.`);
    const list = listReferences(state, kind, id);
    if (list) {
      return fail('CONFLICT', `${recordTitle(state, kind, record)} is still linked to ${list}. ${kind === 'account' ? 'Set its lifecycle to Inactive instead, or delete those first.' : 'Delete or change those first.'}`);
    }
    emitFor(`crm_${kind}.deleted`, id, {});
    return { ok: true, value: null };
  }

  const moveOpportunity = (id: string, stage: Stage) => update('opportunity', id, { stage, stageConfirmed: 'Yes' });
  const completeTask = (id: string) => update('task', id, { status: 'Done', completedOn: today() });

  // The sales plan's schedule: each follow-up counts business days from the first email of the series.
  function planFollowUp(state: CrmState, input: OutreachInput, sentOn: string): { title: string; dueDate: string } | null {
    const { followUpDays } = state.settings;
    const earlier = recordsOf(state, 'activity').filter((activity) => activity.accountId === input.accountId
      && activity.type === 'Email' && activity.direction === 'Outbound' && activity.date !== null && activity.date <= sentOn
      && (activity.contactId ?? null) === (input.contactId ?? null) && (activity.opportunityId ?? null) === (input.opportunityId ?? null));
    let firstSentOn = sentOn;
    let step = 0;
    for (const date of [...earlier.map((activity) => activity.date as string).sort(), sentOn]) {
      // A series older than the whole schedule is over, so the next email starts a new one.
      if (step === 0 || addBusinessDays(firstSentOn, followUpDays.at(-1) ?? 0) < date) {
        firstSentOn = date;
        step = 0;
      }
      step += 1;
    }
    const days = followUpDays[step];
    if (days === undefined) return null;
    const planned = addBusinessDays(firstSentOn, days);
    // A late email pushes the rest back rather than making the next one due at once.
    const gap = days - (followUpDays[step - 1] ?? 0);
    const earliest = addBusinessDays(sentOn, Math.min(gap, 5));
    return { title: FOLLOW_UPS[step - 1] ?? 'Follow up', dueDate: planned > earliest ? planned : earliest };
  }

  function logOutreach(input: OutreachInput): Result<OutreachResult> {
    const state = readState();
    if (!state) return UNAVAILABLE;
    const date = input.date ?? today();
    const links = { accountId: input.accountId, opportunityId: input.opportunityId ?? null };
    return commitTogether((): Result<OutreachResult> => {
      const activity = create('activity', { ...links, contactId: input.contactId ?? null, date, type: 'Email', direction: 'Outbound', summary: input.summary, recordStatus: 'Complete' });
      if (!activity.ok) return activity;
      const done = (followUp: CrmRecord<'task'> | null, followUpSkipped: string | null): Result<OutreachResult> => (
        { ok: true, value: { activityId: activity.value.id, followUp, followUpSkipped } }
      );
      if (!input.scheduleFollowUp) return done(null, null);
      const outreach = findRecord(state, 'contact', input.contactId)?.outreach;
      if (outreach === 'Objected') return done(null, 'This contact has objected to being contacted.');
      if (outreach === 'Use other channel') return done(null, 'This contact should be reached through another channel.');
      const plan = planFollowUp(state, input, activity.value.date ?? date);
      if (!plan) return done(null, 'All planned follow-ups have been sent.');
      const task = create('task', { ...links, title: plan.title, type: 'Follow-up', dueDate: plan.dueDate });
      return done(task.ok ? task.value : null, task.ok ? null : task.error.message);
    });
  }

  function updateSettings(patch: Partial<CrmSettings>): Result<CrmSettings> {
    if (!readState()) return UNAVAILABLE;
    const clean = cleanSettings(patch);
    const refused = Object.keys(patch).find((key) => !Object.hasOwn(clean, key));
    if (refused) return fail('INVALID_INPUT', 'That setting has a value that can’t be used.', refused);
    emitFor('crm_settings.updated', 'settings', { settings: clean });
    const state = readState();
    return state ? { ok: true, value: state.settings } : UNAVAILABLE;
  }

  // Records are matched by id, then by workbook id, so importing the same file twice adds nothing.
  function planImport(bundle: ImportBundle): Result<ImportPlan> {
    const state = readState();
    if (!state) return UNAVAILABLE;
    const ids = new Map<string, string>();
    for (const record of bundle.records) {
      const byRef = record.ref === null ? undefined : recordsOf(state, record.kind).find((existing) => existing.ref === record.ref);
      ids.set(`${record.kind}:${record.id}`, findRecord(state, record.kind, record.id)?.id ?? byRef?.id ?? record.id);
    }
    const entries = bundle.records.map((record): ImportEntry => {
      const fields = { ...record.fields };
      for (const [key, def] of fieldEntries(record.kind)) {
        if (def.type === 'ref' && typeof fields[key] === 'string') fields[key] = ids.get(`${def.ref}:${fields[key]}`) ?? fields[key];
      }
      const id = ids.get(`${record.kind}:${record.id}`) ?? record.id;
      const existing = findRecord(state, record.kind, id) as Readonly<Record<string, unknown>> | null;
      if (!existing) return { kind: record.kind, id, ref: record.ref, change: 'new', fields };
      const changed = Object.fromEntries(Object.entries(fields).filter(([key, value]) => value !== (existing[key] ?? null)));
      return { kind: record.kind, id, ref: record.ref, change: Object.keys(changed).length > 0 ? 'changed' : 'same', fields: changed };
    });
    const count = (kind: EntityKind, change: ImportEntry['change']) => entries.filter((entry) => entry.kind === kind && entry.change === change).length;
    const counts = Object.fromEntries(ENTITY_KINDS.map((kind) => [kind, { added: count(kind, 'new'), changed: count(kind, 'changed'), same: count(kind, 'same') }])) as ImportPlan['counts'];
    return { ok: true, value: { entries, settings: bundle.settings, counts } };
  }

  function applyImport(plan: ImportPlan, { overwrite }: { overwrite: boolean }): Result<{ added: number; updated: number }> {
    const before = readState();
    if (!before) return UNAVAILABLE;
    const added = plan.entries.filter((entry) => entry.change === 'new');
    const updated = overwrite ? plan.entries.filter((entry) => entry.change === 'changed') : [];
    // An empty CRM takes the file's settings; otherwise they count as an overwrite.
    const isEmpty = ENTITY_KINDS.every((kind) => recordsOf(before, kind).length === 0);
    commitTogether(() => {
      for (const entry of added) emitFor(`crm_${entry.kind}.created`, entry.id, { fields: entry.fields, ref: entry.ref });
      for (const entry of updated) emitFor(`crm_${entry.kind}.updated`, entry.id, { fields: entry.fields });
      if (plan.settings && (overwrite || isEmpty)) emitFor('crm_settings.updated', 'settings', { settings: cleanSettings(plan.settings) });
    });
    const after = readState();
    const saved = added.filter((entry) => after && findRecord(after, entry.kind, entry.id)).length;
    if (saved < added.length) return fail('INVALID_INPUT', `${added.length - saved} of ${added.length} records could not be saved because a required field is missing.`);
    return { ok: true, value: { added: saved, updated: updated.length } };
  }

  return {
    state: readState,
    subscribe,
    today,
    create,
    update,
    remove,
    moveOpportunity,
    completeTask,
    logOutreach,
    updateSettings,
    planImport,
    applyImport
  };
}

export type Crm = ReturnType<typeof createCrm>;
