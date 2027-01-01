import { expect } from 'vitest';
import type { Result } from '../../../src/core/module-contracts.ts';
import { createCrm } from '../../../src/modules/crm/api.ts';
import type { EmitInput } from '../../../src/modules/crm/api.ts';
import { crmProjection, initialCrmState } from '../../../src/modules/crm/projection.ts';
import type { CrmRecord, CrmState, EntityKind } from '../../../src/modules/crm/schema.ts';
import { emptyFields } from '../../../src/modules/crm/values.ts';

export const envelope = (type: string, entityId: string, payload: Record<string, unknown> = {}, at = '2027-01-04T09:00:00.000Z') => ({
  id: `event-${type}-${entityId}`,
  type,
  hlc: { wallTime: 1, counter: 0, nodeId: 'test' },
  at,
  actor: { type: 'human', id: null },
  scope: 'crm',
  board_id: null,
  entity_id: entityId,
  payload
});

// The CRM on top of the real decoder and reducer, without the platform's storage.
export function createHarness({ state: initial = initialCrmState(), today = '2027-01-04' }: { state?: CrmState | null; today?: string } = {}) {
  let state = initial;
  let ids = 0;
  const events: EmitInput[] = [];
  const newId = () => {
    ids += 1;
    return `id-${ids}`;
  };
  return {
    events,
    crm: createCrm({
      readState: () => state,
      emit(input) {
        events.push(input);
        const at = new Date(Date.UTC(2027, 0, 4, 9, 0, events.length)).toISOString();
        const decoded = crmProjection.decodeEvent(envelope(input.type, input.entityId, input.payload, at));
        if (state && decoded.kind === 'valid') state = crmProjection.reduce(state, decoded.value);
      },
      commitTogether: (mutation) => mutation(),
      subscribe: () => () => {},
      newId,
      today: () => today
    }),
    newId,
    state: () => state as CrmState
  };
}

export function unwrap<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);
  return result.value;
}

export function expectFailure(result: Result<unknown>, code: string, message?: RegExp) {
  expect(result).toMatchObject({ ok: false, error: { code } });
  if (message && !result.ok) expect(result.error.message).toMatch(message);
}

export const record = <K extends EntityKind>(kind: K, id: string, fields: Partial<Record<string, unknown>> = {}): CrmRecord<K> =>
  ({ ...emptyFields(kind), ref: null, createdAt: '2027-01-01', updatedAt: '2027-01-01', ...fields, id }) as unknown as CrmRecord<K>;

export function stateWith(records: { [K in EntityKind]?: CrmRecord<K>[] }): CrmState {
  const state = initialCrmState();
  const given = Object.entries(records).map(([kind, list]) => [kind, Object.fromEntries((list ?? []).map((item) => [item.id, item]))]);
  return { ...state, records: { ...state.records, ...Object.fromEntries(given) } };
}
