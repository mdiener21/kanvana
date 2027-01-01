import { describe, expect, it } from 'vitest';
import type { ImportBundle } from '../../../src/modules/crm/api.ts';
import { createHarness, expectFailure, unwrap } from './api-harness.ts';

function seeded() {
  const harness = createHarness();
  const { crm } = harness;
  const account = unwrap(crm.create('account', { name: 'Example University' }));
  const other = unwrap(crm.create('account', { name: 'Sample University' }));
  const contact = unwrap(crm.create('contact', { accountId: account.id, lastName: 'Sample' }));
  const opportunity = unwrap(crm.create('opportunity', { accountId: account.id }));
  return { ...harness, account, other, contact, opportunity };
}

describe('create and update', () => {
  it('parses form values and fills defaults', () => {
    const { crm } = createHarness();
    expect(unwrap(crm.create('account', { name: ' Example University ', students: '1200', city: '' }))).toMatchObject({ name: 'Example University', students: 1200, city: null, lifecycle: 'Prospect', ref: null });
  });

  it('names the field that is wrong and saves nothing', () => {
    const { crm, events } = createHarness();
    expect(crm.create('account', {})).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT', field: 'name' } });
    expect(crm.create('account', { name: 'Example University', website: 'javascript:alert(1)' })).toMatchObject({ ok: false, error: { field: 'website' } });
    expect(events).toEqual([]);
  });

  it('refuses links to missing records and across accounts', () => {
    const { crm, account, other, contact, opportunity } = seeded();
    expectFailure(crm.create('contact', { accountId: 'missing', lastName: 'Sample' }), 'NOT_FOUND');
    const activity = { type: 'Call' as const, summary: 'Called' };
    expectFailure(crm.create('activity', { ...activity, accountId: other.id, contactId: contact.id }), 'CONFLICT', /another account/);
    const own = unwrap(crm.create('activity', { ...activity, accountId: account.id, contactId: contact.id, opportunityId: opportunity.id }));
    expectFailure(crm.update('activity', own.id, { accountId: other.id }), 'CONFLICT', /another account/);
  });

  it('refuses to move a linked record to another account', () => {
    const { crm, account, other, contact, opportunity } = seeded();
    unwrap(crm.update('opportunity', opportunity.id, { accountId: other.id }));
    unwrap(crm.create('activity', { accountId: account.id, contactId: contact.id, summary: 'Called' }));
    expect(crm.update('contact', contact.id, { accountId: other.id })).toMatchObject({ ok: false, error: { code: 'CONFLICT', field: 'accountId' } });
    unwrap(crm.update('contact', contact.id, { accountId: account.id, position: 'Head of facilities' }));
  });

  it('emits only what changed, and nothing for no change', () => {
    const { crm, events, account } = seeded();
    unwrap(crm.update('account', account.id, { name: 'Example University', city: 'Sampletown' }));
    expect(events.at(-1)).toMatchObject({ type: 'crm_account.updated', payload: { fields: { city: 'Sampletown' } } });
    const count = events.length;
    unwrap(crm.update('account', account.id, { city: 'Sampletown' }));
    expect(events).toHaveLength(count);
    expectFailure(crm.update('account', 'missing', { city: 'x' }), 'NOT_FOUND');
    expectFailure(crm.update('account', account.id, { name: '' }), 'INVALID_INPUT');
  });

  it('moves stages and completes tasks', () => {
    const { crm, account, opportunity } = seeded();
    expect(unwrap(crm.moveOpportunity(opportunity.id, 'Negotiation'))).toMatchObject({ stage: 'Negotiation', stageConfirmed: 'Yes' });
    const task = unwrap(crm.create('task', { accountId: account.id, title: 'Call' }));
    expect(unwrap(crm.completeTask(task.id))).toMatchObject({ status: 'Done', completedOn: '2027-01-04' });
  });
});

describe('remove', () => {
  it('refuses while other records link to it', () => {
    const { crm, state, account, contact, opportunity } = seeded();
    expectFailure(crm.remove('account', account.id), 'CONFLICT', /Example University is still linked to 1 contact, 1 opportunity/);
    unwrap(crm.remove('contact', contact.id));
    unwrap(crm.remove('opportunity', opportunity.id));
    unwrap(crm.remove('account', account.id));
    expect(Object.keys(state().records.account)).toHaveLength(1);
    expectFailure(crm.remove('account', account.id), 'NOT_FOUND');
  });
});

describe('logOutreach', () => {
  const START = '2027-01-08';
  function outreach() {
    const seed = seeded();
    const send = (date: string, extra = {}) => unwrap(seed.crm.logOutreach({ accountId: seed.account.id, contactId: seed.contact.id, date, summary: 'Intro', scheduleFollowUp: true, ...extra }));
    return { ...seed, send, due: (date: string) => send(date).followUp?.dueDate };
  }

  it('logs the email and plans the first follow-up over the weekend', () => {
    const { send, state } = outreach();
    const { activityId, followUp } = send(START);
    expect(state().records.activity[activityId]).toMatchObject({ type: 'Email', direction: 'Outbound', date: START });
    expect(followUp).toMatchObject({ title: 'Short follow-up with something new', type: 'Follow-up', status: 'Open', dueDate: '2027-01-15' });
  });

  it('walks the whole schedule, counted from the first email', () => {
    const { send } = outreach();
    const dates = [START];
    const titles: (string | null | undefined)[] = [];
    for (let result = send(START); result.followUp?.dueDate; result = send(result.followUp.dueDate)) {
      dates.push(result.followUp.dueDate);
      titles.push(result.followUp.title);
    }
    expect(dates).toEqual([START, '2027-01-15', '2027-01-26', '2027-02-12', '2027-05-14']);
    expect(titles.at(-1)).toBe('Review for a new opportunity');
    expect(send('2027-05-14')).toMatchObject({ followUp: null, followUpSkipped: 'All planned follow-ups have been sent.' });
  });

  it('pushes the next follow-up back after a late email', () => {
    const { due } = outreach();
    due(START);
    expect(due('2027-01-28')).toBe('2027-02-04');
  });

  it('starts a new series once the old schedule is over', () => {
    const { due } = outreach();
    for (const date of [START, '2027-01-15', '2027-01-26', '2027-02-12']) due(date);
    expect(due('2027-05-21')).toBe('2027-05-28');
    expect(due('2027-05-28')).toBe('2027-06-08');
  });

  it('keeps a series per contact', () => {
    const { crm, account, due, send } = outreach();
    due(START);
    const colleague = unwrap(crm.create('contact', { accountId: account.id, lastName: 'Example' }));
    expect(send('2027-01-15', { contactId: colleague.id }).followUp?.title).toBe('Short follow-up with something new');
  });

  it.each([['Objected', /objected/], ['Use other channel', /another channel/]] as const)('plans no follow-up for a contact marked %s', (choice, reason) => {
    const { crm, contact, send, state } = outreach();
    unwrap(crm.update('contact', contact.id, { outreach: choice }));
    const result = send(START);
    expect(result.followUp).toBeNull();
    expect(result.followUpSkipped).toMatch(reason);
    expect(state().records.task).toEqual({});
  });

  it('plans nothing when not asked, and saves nothing for bad input', () => {
    const { crm, other, contact, send, state } = outreach();
    expect(send(START, { scheduleFollowUp: false })).toMatchObject({ followUp: null, followUpSkipped: null });
    expectFailure(crm.logOutreach({ accountId: other.id, contactId: contact.id, summary: 'Intro', scheduleFollowUp: true }), 'CONFLICT');
    expect(Object.keys(state().records.activity)).toHaveLength(1);
  });
});

describe('settings and availability', () => {
  it('saves valid settings and names a refused one', () => {
    const { crm } = createHarness();
    expect(unwrap(crm.updateSettings({ lifetimeYears: 3 })).lifetimeYears).toBe(3);
    expect(crm.updateSettings({ defaultProbability: 2 })).toMatchObject({ ok: false, error: { field: 'defaultProbability' } });
  });

  it('refuses every command when the data is from a newer version', () => {
    const { crm, events } = createHarness({ state: null });
    const results = [
      crm.create('account', { name: 'x' }), crm.update('account', 'a', {}), crm.remove('account', 'a'), crm.updateSettings({}),
      crm.planImport({ records: [], settings: null }), crm.logOutreach({ accountId: 'a', summary: 'x', scheduleFollowUp: false })
    ];
    for (const result of results) expectFailure(result, 'MODULE_UNAVAILABLE');
    expect(events).toEqual([]);
  });
});

describe('import', () => {
  const bundle: ImportBundle = {
    records: [
      { kind: 'account', id: 'n1', ref: 'AT-UNI-001', fields: { name: 'Example University' } },
      { kind: 'contact', id: 'n2', ref: 'CON-0001', fields: { accountId: 'n1', lastName: 'Sample' } }
    ],
    settings: { lifetimeYears: 2 }
  };

  it('links new records to the existing account with the same workbook id', () => {
    const { crm, state } = createHarness();
    unwrap(crm.applyImport(unwrap(crm.planImport({ ...bundle, records: bundle.records.slice(0, 1) })), { overwrite: false }));
    const again: ImportBundle = { ...bundle, records: bundle.records.map((record) => ({ ...record, id: `x${record.id}`, fields: { ...record.fields, ...(record.kind === 'contact' ? { accountId: 'xn1' } : {}) } })) };
    const plan = unwrap(crm.planImport(again));
    expect(plan.counts).toMatchObject({ account: { added: 0, same: 1 }, contact: { added: 1 } });
    unwrap(crm.applyImport(plan, { overwrite: false }));
    expect(state().records.contact.xn2?.accountId).toBe('n1');
  });

  it('takes the settings of a file only into an empty CRM or when overwriting', () => {
    const { crm, state } = seeded();
    const plan = unwrap(crm.planImport(bundle));
    unwrap(crm.applyImport(plan, { overwrite: false }));
    expect(state().settings.lifetimeYears).toBe(5);
    unwrap(crm.applyImport(plan, { overwrite: true }));
    expect(state().settings.lifetimeYears).toBe(2);
  });

  it('reports records that could not be saved', () => {
    const { crm } = createHarness();
    const plan = unwrap(crm.planImport({ records: [{ kind: 'account', id: 'n1', ref: null, fields: {} }], settings: null }));
    expectFailure(crm.applyImport(plan, { overwrite: false }), 'INVALID_INPUT', /1 of 1 records/);
  });
});
