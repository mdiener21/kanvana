import { describe, expect, it } from 'vitest';
import { crmProjection, decodeCrmState, initialCrmState } from '../../../src/modules/crm/projection.ts';
import type { CrmState } from '../../../src/modules/crm/schema.ts';
import { envelope, record } from './api-harness.ts';

function apply(state: CrmState, ...args: Parameters<typeof envelope>): CrmState {
  const decoded = crmProjection.decodeEvent(envelope(...args));
  if (decoded.kind !== 'valid') throw new Error(decoded.kind);
  return crmProjection.reduce(state, decoded.value);
}
const decode = (...args: Parameters<typeof envelope>) => crmProjection.decodeEvent(envelope(...args));
const withAccount = () => apply(initialCrmState(), 'crm_account.created', 'a1', { fields: { name: 'Example University' }, ref: 'AT-UNI-001' });

describe('decodeEvent', () => {
  it('leaves event types of a newer version alone', () => {
    expect(decode('crm_invoice.created', 'x')).toEqual({ kind: 'unsupported' });
    expect(decode('crm_account.archived', 'x')).toEqual({ kind: 'unsupported' });
  });

  it.each(['__proto__', '', 'a b', '../x', 'x'.repeat(65)])('refuses the record id %j', (id) => {
    expect(decode('crm_account.created', id, { fields: { name: 'Example University' } }).kind).toBe('invalid');
    expect(decode('crm_account.deleted', id).kind).toBe('invalid');
  });

  it('fills defaults, drops unknown fields and wants the required ones', () => {
    expect(decode('crm_account.created', 'a1', { fields: { name: 'Example University', extra: 1, website: 'javascript:x' }, ref: ' R ', other: 1 }))
      .toMatchObject({ kind: 'valid', value: { payload: { ref: 'R', fields: { name: 'Example University', lifecycle: 'Prospect', website: null } } } });
    const event = decode('crm_account.updated', 'a1', { fields: { name: null, city: 'Sampletown', extra: 1 } });
    expect(event.kind === 'valid' && event.value.payload).toEqual({ fields: { city: 'Sampletown' } });
    expect(decode('crm_account.created', 'a1', { fields: { city: 'Sampletown' } }).kind).toBe('invalid');
    expect(decode('crm_account.created', 'a1', {}).kind).toBe('invalid');
  });
});

describe('reduce', () => {
  it('creates, updates and deletes without touching its input', () => {
    const created = withAccount();
    expect(created.records.account.a1).toMatchObject({ id: 'a1', ref: 'AT-UNI-001', createdAt: '2027-01-04T09:00:00.000Z' });
    const updated = apply(created, 'crm_account.updated', 'a1', { fields: { students: 900 } }, '2027-01-05T09:00:00.000Z');
    expect(updated.records.account.a1).toMatchObject({ name: 'Example University', students: 900, createdAt: '2027-01-04T09:00:00.000Z', updatedAt: '2027-01-05T09:00:00.000Z' });
    expect(created.records.account.a1?.students).toBeNull();
    expect(apply(updated, 'crm_account.deleted', 'a1').records.account).toEqual({});
    expect(updated.records.contact).toBe(created.records.contact);
  });

  it('merges settings', () => {
    expect(apply(initialCrmState(), 'crm_settings.updated', 'settings', { settings: { lifetimeYears: 3 } }).settings).toMatchObject({ lifetimeYears: 3, servicesFactor: 1 });
  });

  it('returns the same reference when nothing changes', () => {
    const state = withAccount();
    const same = (...args: Parameters<typeof envelope>) => expect(apply(state, ...args)).toBe(state);
    same('crm_account.created', 'a1', { fields: { name: 'Other' } });
    same('crm_account.updated', 'missing', { fields: { name: 'Other' } });
    same('crm_account.deleted', 'missing');
    same('crm_account.deleted', 'constructor');
    same('crm_account.updated', 'a1', { fields: {} });
    same('crm_account.updated', 'a1', { fields: { name: 'Example University' } });
    same('crm_settings.updated', 'settings', { settings: {} });
    same('crm_settings.updated', 'settings', { settings: { lifetimeYears: 5, followUpDays: [0, 5, 12, 25, 90] } });
  });
});

describe('decodeCrmState', () => {
  it('starts empty and survives a round trip', () => {
    expect(decodeCrmState(undefined)).toEqual({ kind: 'valid', value: initialCrmState() });
    const state = withAccount();
    expect(decodeCrmState(JSON.parse(JSON.stringify(state)))).toEqual({ kind: 'valid', value: state });
  });

  it('leaves a newer version alone and reports other shapes', () => {
    expect(decodeCrmState({ version: 2 })).toEqual({ kind: 'unsupported' });
    expect(decodeCrmState({ records: {} }).kind).toBe('invalid');
    expect(decodeCrmState([]).kind).toBe('invalid');
  });

  it('drops records it cannot use and unsafe ids', () => {
    const good = JSON.stringify(record('account', 'a1', { name: 'Example University' }));
    const raw = JSON.parse(`{"version":1,"records":{"account":{"a1":${good},"__proto__":${good},"a2":{"name":""},"a3":null}}}`);
    const decoded = decodeCrmState(raw);
    expect(decoded.kind === 'valid' && Object.keys(decoded.value.records.account)).toEqual(['a1']);
    expect(({} as Record<string, unknown>).name).toBeUndefined();
  });
});
