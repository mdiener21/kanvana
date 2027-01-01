import { describe, expect, it } from 'vitest';
import type { ImportBundle } from '../../../src/modules/crm/api.ts';
import { ENTITY_KINDS, entityDef, fieldEntries } from '../../../src/modules/crm/schema.ts';
import { readCrmWorkbook } from '../../../src/modules/crm/workbook.ts';
import { createHarness, expectFailure, unwrap } from './api-harness.ts';
import { xlsx } from './xlsx-fixture.ts';
import type { FixtureCell } from './xlsx-fixture.ts';

type Rows = Record<string, FixtureCell>[];
type Sheets = Record<string, FixtureCell[][]>;

const table = (columns: string[], rows: Rows): FixtureCell[][] => [columns, ...rows.map((row) => columns.map((column) => row[column] ?? null))];

// Every sheet with all its columns, so a test only sees the warnings it causes.
function workbook(given: Record<string, Rows> = {}, settings: FixtureCell[][] = []): Sheets {
  const sheets = ENTITY_KINDS.map((kind) => {
    const { sheet, idColumn } = entityDef(kind);
    return [sheet, table([idColumn, ...fieldEntries(kind).map(([, def]) => def.column)], given[sheet] ?? [])];
  });
  return { ...Object.fromEntries(sheets), Settings: settings };
}

const SETTINGS: FixtureCell[][] = [
  ['Setting', 'Value'],
  ['Include ARR in customer value (1 = yes)', 0],
  ['expert services factor per year', 0.5],
  ['Customer lifetime in years', 7],
  ['ARR goal in EUR', 250000],
  ['Default win probability', 0.2],
  [],
  ['Stage', 'pipeline_group', 'probability', null, 'criterion', 'max_points'],
  ['Identified', 'Not started', 0.2, null, 'Student population (registered)', 30],
  ['Negotiation', 'Active', 0.8, null, 'Managed building area', 10],
  ['Won', 'Won', 1, null, 'Existing navigation shortcomings', 20],
  ['Lost', 'Lost', 0, null, 'Existing relationships', 15],
  [null, null, null, null, 'Identified buying signals', 10],
  [null, null, null, null, 'Technical integration fit', 10],
  [null, null, null, null, 'Access to relevant stakeholders', 5],
  [],
  ['follow_up_step', 'business_day'],
  ['First email', 0],
  ['Reminder', 3],
  ['Last', 10]
];

const FULL = workbook({
  Accounts: [
    { account_id: 'AT-UNI-001', official_name: 'Example University', students: 12000, postcode: 1010, website: 'example.org', lifecycle: 'Customer', last_researched: '2026-12-01' },
    { account_id: 'AT-UNI-002', official_name: 'Sample University' }
  ],
  Contacts: [{ contact_id: 'CON-0001', account_id: 'AT-UNI-001', last_name: 'Sample', email: 'sample@example.org' }],
  Opportunities: [{ opportunity_id: 'OPP-0001', account_id: 'AT-UNI-001', stage: 'Contacted', arr_eur: 5000 }],
  Activities: [{ activity_id: 'ACT-0001', account_id: 'AT-UNI-001', opportunity_id: 'OPP-0001', contact_id: 'CON-0001', summary: 'Called', type: 'Call', date: '2026-11-03' }],
  Tasks: [{ task_id: 'TSK-0001', account_id: 'AT-UNI-001', opportunity_id: 'OPP-0001', task: 'Send the offer' }],
  Meetings: [{ meeting_id: 'MTG-0001', account_id: 'AT-UNI-001', date: '2026-11-20', next_action_task_id: 'TSK-0001' }]
}, SETTINGS);

const readWith = async (sheets: Sheets, newId = createHarness().newId) => unwrap(await readCrmWorkbook(xlsx(sheets), newId));
const byRef = (bundle: ImportBundle, ref: string) => bundle.records.find((record) => record.ref === ref);

describe('readCrmWorkbook', () => {
  it('turns rows into linked records without warnings', async () => {
    const { bundle, warnings } = await readWith(FULL);
    expect(warnings).toEqual([]);
    expect(bundle.records).toHaveLength(7);
    const account = byRef(bundle, 'AT-UNI-001');
    expect(account).toMatchObject({ kind: 'account', fields: { name: 'Example University', students: 12000, postcode: '1010', website: 'https://example.org', lastResearched: '2026-12-01', rooms: null } });
    expect(byRef(bundle, 'ACT-0001')?.fields).toMatchObject({ accountId: account?.id, opportunityId: byRef(bundle, 'OPP-0001')?.id, contactId: byRef(bundle, 'CON-0001')?.id });
    expect(byRef(bundle, 'MTG-0001')?.fields.nextTaskId).toBe(byRef(bundle, 'TSK-0001')?.id);
  });

  it('reads the settings', async () => {
    const { bundle } = await readWith(FULL);
    expect(bundle.settings).toEqual({
      includeArr: false, servicesFactor: 0.5, lifetimeYears: 7, arrGoal: 250000, defaultProbability: 0.2,
      stageProbability: { Negotiation: 0.8 },
      scoreMax: { scoreSize: 30, scoreArea: 10, scoreGap: 20, scoreRelationship: 15, scoreSignals: 10, scoreFit: 10, scoreAccess: 5 },
      followUpDays: [0, 3, 10]
    });
  });

  it('leaves out settings that are missing or unusable, and warns about the latter', async () => {
    const { bundle, warnings } = await readWith(workbook({}, [['Customer lifetime in years', 'five'], ['ARR goal in EUR'], ['Default win probability', 0.4], ['follow_up_step', 'business_day'], ['First', 0], ['Second', 0]]));
    expect(bundle.settings).toEqual({ defaultProbability: 0.4 });
    expect(warnings).toEqual(['Settings: these settings have values that can’t be used and were left out. (customer lifetime in years, follow_up_step)']);
  });

  it('matches columns by header in any order and ignores unknown ones', async () => {
    const sheets = { ...workbook(), Accounts: [['derived_rank', 'OFFICIAL_NAME ', 'account_id'], [1, 'Example University', 'AT-UNI-001']] };
    const { bundle, warnings } = await readWith(sheets);
    expect(bundle.records[0]).toMatchObject({ ref: 'AT-UNI-001', fields: { name: 'Example University' } });
    expect(bundle.records[0]?.fields).not.toHaveProperty('students');
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/^Accounts: columns not found and left out: short_name, .*notes\.$/);
  });

  it('gives empty or unusable choices their default', async () => {
    const { bundle, warnings } = await readWith(workbook({
      Accounts: [{ account_id: 'AT-UNI-001', official_name: 'Example University' }],
      Opportunities: [{ opportunity_id: 'OPP-0001', account_id: 'AT-UNI-001', stage: 'Daydream' }]
    }));
    const { crm, state } = createHarness();
    unwrap(crm.applyImport(unwrap(crm.planImport(bundle)), { overwrite: false }));
    expect(Object.values(state().records.account)[0]?.lifecycle).toBe('Prospect');
    expect(Object.values(state().records.opportunity)[0]?.stage).toBe('Identified');
    expect(warnings).toEqual(['Opportunities, stage: the value is not one of the allowed values and was left out. (OPP-0001)']);
  });

  it('skips rows without id, required value or account, and keeps the first of two equal ids', async () => {
    const { bundle, warnings } = await readWith(workbook({
      Accounts: [
        { account_id: 'AT-UNI-001', official_name: 'Example University' },
        { account_id: 'AT-UNI-001', official_name: 'Second University' },
        { account_id: 'AT-UNI-002' },
        { official_name: 'Nameless University' },
        {}
      ],
      Contacts: [
        { contact_id: 'CON-0001', account_id: 'AT-UNI-002', last_name: 'Sample' },
        { contact_id: 'CON-0002', account_id: 'AT-UNI-001' }
      ],
      Activities: [{ activity_id: 'ACT-0001', account_id: 'AT-UNI-001', contact_id: 'CON-0001', summary: 'Mailed', date: 'last spring' }]
    }));
    expect(bundle.records.map(({ ref }) => ref)).toEqual(['AT-UNI-001', 'ACT-0001']);
    expect(byRef(bundle, 'AT-UNI-001')?.fields.name).toBe('Example University');
    expect(byRef(bundle, 'ACT-0001')?.fields).toMatchObject({ contactId: null, date: null });
    expect(warnings).toEqual([
      'Accounts: account_id is used more than once; only the first row was kept. (AT-UNI-001)',
      'Accounts: rows were skipped because official_name is missing. (AT-UNI-002)',
      'Accounts: rows without account_id were skipped. (row 5)',
      'Contacts: rows were skipped because account_id is empty or not in the workbook. (CON-0001)',
      'Contacts: rows were skipped because last_name is missing. (CON-0002)',
      'Activities, contact_id: the linked record is not in the workbook, so the link was left empty. (ACT-0001)',
      'Activities, date: the value is not a date and was left out. (ACT-0001)'
    ]);
  });

  it('summarises a problem that many rows share', async () => {
    const accounts = Array.from({ length: 8 }, (_, index) => ({ account_id: `AT-UNI-00${index + 1}`, official_name: 'Example University', students: '1 200', website: 'javascript:alert(1)' }));
    const { bundle, warnings } = await readWith(workbook({ Accounts: accounts }));
    expect(bundle.records[0]?.fields).toMatchObject({ students: null, website: null });
    const refs = '(AT-UNI-001, AT-UNI-002, AT-UNI-003, AT-UNI-004, AT-UNI-005 and 3 more)';
    expect(warnings).toEqual([
      `Accounts, website: the value is not a web address and was left out. ${refs}`,
      `Accounts, students: the value is not a number this field accepts and was left out. ${refs}`
    ]);
  });

  it('warns about missing sheets but refuses a workbook without accounts', async () => {
    const { Meetings: _meetings, Settings: _settings, ...rest } = FULL;
    const { bundle, warnings } = await readWith(rest);
    expect(bundle.settings).toBeNull();
    expect(warnings).toEqual(['The sheet “Meetings” is missing.', 'The sheet “Settings” is missing.']);
    expectFailure(await readCrmWorkbook(xlsx({ Budget: [['month', 'sum']] }), () => 'x'), 'INVALID_INPUT', /isn’t a CRM workbook/);
    expectFailure(await readCrmWorkbook(xlsx({ Accounts: [['username']] }), () => 'x'), 'INVALID_INPUT', /isn’t a CRM workbook/);
    expectFailure(await readCrmWorkbook(new ArrayBuffer(8), () => 'x'), 'INVALID_INPUT', /not an Excel file/);
  });
});

describe('importing a workbook', () => {
  async function imported() {
    const harness = createHarness();
    const importAgain = async (overwrite: boolean) => {
      const { bundle } = await readWith(FULL, harness.newId);
      const plan = unwrap(harness.crm.planImport(bundle));
      return { plan, result: unwrap(harness.crm.applyImport(plan, { overwrite })) };
    };
    const first = await importAgain(false);
    return { ...harness, importAgain, first };
  }

  it('creates the records and takes the settings into an empty CRM', async () => {
    const { first, state } = await imported();
    expect(first.result).toEqual({ added: 7, updated: 0 });
    expect(state().settings.lifetimeYears).toBe(7);
    const activity = Object.values(state().records.activity)[0];
    expect(state().records.account[activity?.accountId ?? '']?.ref).toBe('AT-UNI-001');
  });

  it('adds and changes nothing the second time', async () => {
    const { importAgain, state } = await imported();
    const before = state();
    const { plan, result } = await importAgain(true);
    expect(result).toEqual({ added: 0, updated: 0 });
    expect(plan.entries.every((entry) => entry.change === 'same')).toBe(true);
    expect(state().records).toEqual(before.records);
  });

  it('keeps edits made in the app unless asked to overwrite', async () => {
    const { crm, importAgain, state } = await imported();
    const account = Object.values(state().records.account).find(({ ref }) => ref === 'AT-UNI-001');
    unwrap(crm.update('account', account?.id ?? '', { students: 13000 }));
    unwrap(crm.updateSettings({ lifetimeYears: 9 }));
    const edited = () => [state().records.account[account?.id ?? '']?.students, state().settings.lifetimeYears];

    const { plan } = await importAgain(false);
    expect(plan.counts.account).toEqual({ added: 0, changed: 1, same: 1 });
    expect(edited()).toEqual([13000, 9]);

    expect((await importAgain(true)).result).toEqual({ added: 0, updated: 1 });
    expect(edited()).toEqual([12000, 7]);
  });
});
