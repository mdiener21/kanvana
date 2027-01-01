import { describe, expect, it } from 'vitest';
import { createBackup, readBackup } from '../../../src/modules/crm/backup.ts';
import type { CrmState } from '../../../src/modules/crm/schema.ts';
import { createHarness, expectFailure, record, stateWith, unwrap } from './api-harness.ts';

const NOW = new Date('2027-01-04T09:00:00Z');

function sample(): CrmState {
  const state = stateWith({
    account: [record('account', 'a1', { name: 'Example University', ref: 'AT-UNI-001', lifecycle: null, students: 1200 })],
    contact: [record('contact', 'c1', { accountId: 'a1', lastName: 'Sample', outreach: 'Objected' })],
    opportunity: [record('opportunity', 'o1', { accountId: 'a1', stage: 'Won' })],
    task: [record('task', 't1', { accountId: 'a1', opportunityId: 'o1', title: 'Call' })]
  });
  return { ...state, settings: { ...state.settings, arrGoal: 1000, stageProbability: { Nurture: 0.1 } } };
}

const withoutTimes = (state: CrmState) => JSON.parse(JSON.stringify(state, (key, value) => (key === 'createdAt' || key === 'updatedAt' ? undefined : value)));

describe('CRM backup', () => {
  it('restores the same records, ids and settings into an empty CRM', () => {
    const original = sample();
    const backup = unwrap(readBackup(createBackup(original, NOW)));
    expect(backup.dropped).toBe(0);
    const { crm, state } = createHarness();
    expect(unwrap(crm.applyImport(unwrap(crm.planImport(backup)), { overwrite: false }))).toEqual({ added: 4, updated: 0 });
    expect(withoutTimes(state())).toEqual(withoutTimes(original));
  });

  it('adds nothing when restored over the same data', () => {
    const { crm } = createHarness({ state: sample() });
    const plan = unwrap(crm.planImport(unwrap(readBackup(createBackup(sample(), NOW)))));
    expect(plan.entries.map(({ change }) => change)).toEqual(['same', 'same', 'same', 'same']);
  });

  it('labels the file', () => {
    expect(JSON.parse(createBackup(sample(), NOW))).toMatchObject({ format: 'kanvana-crm-backup', version: 1, exportedAt: '2027-01-04T09:00:00.000Z' });
  });

  it('counts the records it could not read', () => {
    const file = JSON.parse(createBackup(sample(), NOW));
    file.state.records.account.a2 = { name: null };
    file.state.records.invoice = { i1: {} };
    const backup = unwrap(readBackup(JSON.stringify(file)));
    expect(backup.dropped).toBe(2);
    expect(backup.records).toHaveLength(4);
  });

  it('explains other, newer and damaged files', () => {
    const file = JSON.parse(createBackup(sample(), NOW));
    for (const text of ['', 'not json', '[]', '{"boards":[]}']) expectFailure(readBackup(text), 'INVALID_INPUT', /isn’t a Kanvana CRM backup/);
    expectFailure(readBackup(JSON.stringify({ ...file, version: 2 })), 'INVALID_INPUT', /newer version/);
    expectFailure(readBackup(JSON.stringify({ ...file, state: { ...file.state, version: 2 } })), 'INVALID_INPUT', /newer version/);
    expectFailure(readBackup(JSON.stringify({ ...file, state: undefined })), 'INVALID_INPUT', /damaged/);
    expectFailure(readBackup(JSON.stringify({ ...file, state: { records: {} } })), 'INVALID_INPUT', /damaged/);
  });

  it('refuses a file past the size cap', () => {
    expectFailure(readBackup(' '.repeat(100 * 1024 * 1024 + 1)), 'INVALID_INPUT', /too large/);
  });
});
