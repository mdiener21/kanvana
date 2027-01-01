import { describe, expect, it } from 'vitest';
import { accountRelated, accountRows, accountScore, addBusinessDays, addDays, dashboard, findRecord, localDay, nextActions, opportunityValue, pipeline, recordTitle, referencesTo } from '../../../src/modules/crm/queries.ts';
import { DEFAULT_SETTINGS } from '../../../src/modules/crm/schema.ts';
import { record, stateWith } from './api-harness.ts';

const account = (id: string, fields = {}) => record('account', id, { name: `University ${id}`, country: 'Exampleland', ...fields });
const opportunity = (id: string, fields = {}) => record('opportunity', id, { accountId: 'a', ...fields });
const task = (id: string, fields = {}) => record('task', id, { accountId: 'a', title: id, ...fields });

describe('dates', () => {
  it('skips weekends when counting business days', () => {
    expect(addBusinessDays('2027-01-04', 5)).toBe('2027-01-11');
    expect(addBusinessDays('2027-01-08', 1)).toBe('2027-01-11');
    expect(addBusinessDays('2027-01-09', 1)).toBe('2027-01-11');
    expect(addBusinessDays('2027-01-09', 0)).toBe('2027-01-09');
  });

  it('crosses months and uses the local day', () => {
    expect(addDays('2027-02-27', 2)).toBe('2027-03-01');
    expect(localDay(new Date(2027, 0, 5, 0, 30))).toBe('2027-01-05');
  });
});

describe('accountScore', () => {
  it('has no points while nothing is scored', () => {
    expect(accountScore(account('a'), DEFAULT_SETTINGS)).toEqual({ points: null, maxPoints: 100, completeness: 0, priority: null });
  });

  it('counts only scored criteria, caps them and says how complete it is', () => {
    expect(accountScore(account('a', { scoreSize: 40, scoreArea: 0, scoreGap: 20 }), DEFAULT_SETTINGS)).toEqual({ points: 45, maxPoints: 100, completeness: 0.6, priority: 'C' });
  });

  it.each([[80, 'A'], [79, 'B'], [60, 'B'], [40, 'C'], [39, 'D']])('ranks %i of 100 as %s', (points, priority) => {
    const settings = { ...DEFAULT_SETTINGS, scoreMax: { ...DEFAULT_SETTINGS.scoreMax, scoreSize: 100, scoreArea: 0, scoreGap: 0, scoreRelationship: 0, scoreSignals: 0, scoreFit: 0, scoreAccess: 0 } };
    expect(accountScore(account('a', { scoreSize: points }), settings).priority).toBe(priority);
  });
});

describe('accountRows', () => {
  const rows = (...args: Parameters<typeof accountRows>) => accountRows(...args).map((row) => row.account.id);

  it('ranks non-customers by students within their country, with ties sharing a place', () => {
    const state = stateWith({ account: [
      account('big', { students: 90, lifecycle: 'Customer' }), account('a', { students: 50 }), account('b', { students: 50 }),
      account('c', { students: 10 }), account('unknown'), account('abroad', { students: 5, country: 'Sampleland' })
    ] });
    expect(Object.fromEntries(accountRows(state).map((row) => [row.account.id, row.marketRank]))).toEqual({ big: null, a: 1, b: 1, c: 3, unknown: null, abroad: 1 });
    expect(accountRows(state, { text: 'university c' })[0]?.marketRank).toBe(3);
  });

  it('filters by words without regard to accents and case', () => {
    const state = stateWith({ account: [account('a', { name: 'Universität Beispiel', city: 'Musterstadt' }), account('b', { lifecycle: 'Customer', type: 'Private university' })] });
    expect(rows(state, { text: 'MUSTERSTADT universitat' })).toEqual(['a']);
    expect(rows(state, { lifecycle: 'Customer' })).toEqual(['b']);
    expect(rows(state, { type: 'Private university', country: 'Sampleland' })).toEqual([]);
  });

  it('sorts unknown values last', () => {
    const state = stateWith({
      account: [account('a'), account('b', { students: 0, scoreFit: 0 }), account('c', { students: 5, scoreFit: 3 })],
      activity: [record('activity', 'x', { accountId: 'b', date: '2026-01-01' })],
      meeting: [record('meeting', 'm', { accountId: 'a', date: '2026-02-01' })]
    });
    expect(rows(state)).toEqual(['c', 'b', 'a']);
    expect(rows(state, { sort: 'score' })).toEqual(['c', 'b', 'a']);
    expect(rows(state, { sort: 'name' })).toEqual(['a', 'b', 'c']);
    expect(rows(state, { sort: 'lastActivity' })).toEqual(['a', 'b', 'c']);
  });

  const stageOf = (...opportunities: ReturnType<typeof opportunity>[]) => accountRows(stateWith({ account: [account('a')], opportunity: opportunities }))[0]?.stage;

  it('shows the open opportunity that is furthest along', () => {
    expect(stageOf()).toBeNull();
    expect(stageOf(opportunity('1', { stage: 'Won' }), opportunity('2', { stage: 'Contacted' }), opportunity('3', { stage: 'Identified' }))).toBe('Contacted');
  });

  it('prefers an active opportunity over a parked one', () => {
    expect(stageOf(opportunity('1', { stage: 'Nurture' }), opportunity('2', { stage: 'Negotiation' }))).toBe('Negotiation');
    expect(stageOf(opportunity('1', { stage: 'Nurture' }), opportunity('2', { stage: 'Identified' }))).toBe('Nurture');
  });

  it('shows the latest closed opportunity when none is open', () => {
    const lost = opportunity('1', { stage: 'Lost', updatedAt: '2026-01-01' });
    const won = opportunity('2', { stage: 'Won', updatedAt: '2026-06-01' });
    expect(stageOf(lost, won)).toBe('Won');
    expect(stageOf(won, lost)).toBe('Won');
  });
});

describe('opportunityValue', () => {
  const deal = opportunity('o', { arr: 1000, services: 400, stage: 'Negotiation' });

  it('follows the settings', () => {
    expect(opportunityValue(deal, DEFAULT_SETTINGS)).toEqual({ annual: 1400, lifetime: 7000, probability: 0.3, weightedArr: 300 });
    const settings = { ...DEFAULT_SETTINGS, includeArr: false, servicesFactor: 0.5, lifetimeYears: 2, stageProbability: { Negotiation: 0.8 } };
    expect(opportunityValue(deal, settings)).toEqual({ annual: 200, lifetime: 400, probability: 0.8, weightedArr: 800 });
  });

  it('fixes won and lost, and counts unknown amounts as nothing', () => {
    expect(opportunityValue({ ...deal, stage: 'Won' }, DEFAULT_SETTINGS).weightedArr).toBe(1000);
    expect(opportunityValue({ ...deal, stage: 'Lost' }, DEFAULT_SETTINGS).weightedArr).toBe(0);
    expect(opportunityValue(opportunity('x'), DEFAULT_SETTINGS)).toMatchObject({ annual: 0, weightedArr: 0 });
  });
});

describe('pipeline and dashboard', () => {
  const state = stateWith({
    account: [account('a', { lifecycle: 'Customer' }), account('b'), account('c', { lifecycle: 'Inactive' })],
    opportunity: [
      opportunity('identified', { arr: 1 }), opportunity('contacted', { arr: 10, stage: 'Contacted' }), opportunity('demo', { arr: 100, stage: 'Demonstration' }),
      opportunity('undated', { arr: 1000, stage: 'Demonstration' }), opportunity('nurture', { arr: 5, stage: 'Nurture' }), opportunity('won', { arr: 7, stage: 'Won' })
    ],
    task: [
      task('late', { dueDate: '2027-01-03', opportunityId: 'contacted' }), task('today', { dueDate: '2027-01-04' }), task('week', { dueDate: '2027-01-11' }),
      task('later', { dueDate: '2027-01-12' }), task('someday', { opportunityId: 'undated' }), task('finished', { dueDate: '2027-01-01', status: 'Done', opportunityId: 'demo' }),
      task('second', { dueDate: '2027-01-20', opportunityId: 'contacted', status: 'In progress' })
    ],
    emailDraft: [record('emailDraft', 'd1', { accountId: 'a', subject: 'Hi' }), record('emailDraft', 'd2', { accountId: 'a', subject: 'Hi', status: 'Sent' })]
  });

  it('groups stages and orders deals by value', () => {
    const stages = Object.fromEntries(pipeline(state).map((stage) => [stage.stage, stage]));
    expect(stages.Demonstration).toMatchObject({ group: 'Active', arr: 1100, weightedArr: 330 });
    expect(stages.Demonstration?.items.map((item) => item.opportunity.id)).toEqual(['undated', 'demo']);
    expect(['Outreach prepared', 'Contacted', 'Negotiation', 'Nurture', 'Won', 'Lost'].map((name) => stages[name]?.group)).toEqual(['Not started', 'Active', 'Active', 'Nurture', 'Won', 'Lost']);
  });

  it('counts only active stages as open', () => {
    expect(dashboard(state, '2027-01-04')).toMatchObject({ accounts: 3, customers: 1, prospects: 1, activeOpportunities: 3, openArr: 1110, weightedArr: 333, wonArr: 7, draftsToApprove: 1 });
  });

  it('sorts tasks into overdue, soon and undated', () => {
    const { overdue, dueSoon, undated } = dashboard(state, '2027-01-04');
    expect([overdue, dueSoon, undated].map((tasks) => tasks.map(({ id }) => id))).toEqual([['late'], ['today', 'week'], ['someday']]);
  });

  it('lists active opportunities without a dated next action', () => {
    expect(nextActions(state).get('contacted')?.id).toBe('late');
    expect(dashboard(state, '2027-01-04').needsNextAction.map((item) => item.opportunity.id)).toEqual(['undated', 'demo']);
  });
});

describe('lookups', () => {
  const state = stateWith({
    account: [account('a', { shortName: 'EXU' }), account('b')],
    contact: [record('contact', 'c', { accountId: 'a', title: 'Dr.', lastName: 'Sample' })],
    opportunity: [opportunity('o')],
    activity: [record('activity', 'x1', { accountId: 'a', contactId: 'c', date: '2026-01-01' }), record('activity', 'x2', { accountId: 'a', date: '2026-02-01' })],
    task: [task('done', { status: 'Done' }), task('open')]
  });

  it('finds own records only', () => {
    expect(findRecord(state, 'account', 'a')?.id).toBe('a');
    for (const id of ['constructor', '__proto__', '', null, undefined]) expect(findRecord(state, 'account', id)).toBeNull();
  });

  it('names records', () => {
    expect(recordTitle(state, 'contact', state.records.contact.c!)).toBe('Dr. Sample');
    expect(recordTitle(state, 'opportunity', state.records.opportunity.o!)).toBe('EXU – Identified');
  });

  it('gathers what belongs to an account and what points at a record', () => {
    const related = accountRelated(state, 'a');
    expect(related.activity.map(({ id }) => id)).toEqual(['x2', 'x1']);
    expect(related.task.map(({ id }) => id)).toEqual(['open', 'done']);
    expect(accountRelated(state, 'b').contact).toEqual([]);
    expect(referencesTo(state, 'contact', 'c')).toEqual([{ kind: 'activity', count: 1 }]);
    expect(referencesTo(state, 'account', 'b')).toEqual([]);
  });
});
