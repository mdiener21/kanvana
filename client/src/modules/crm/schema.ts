// The CRM data model. Record types, forms, validation and the workbook import all derive from this one description.
import type { Id } from '../../core/module-contracts.ts';

const LEVEL = ['High', 'Medium', 'Low', 'Unknown'] as const;
const YES_NO_UNKNOWN = ['Yes', 'Partial', 'No', 'Unknown'] as const;

export const STAGES = [
  'Identified', 'Researched', 'Qualified prospect', 'Outreach prepared', 'Contacted', 'Discovery meeting',
  'Qualified opportunity', 'Demonstration', 'Proposal or POC', 'Negotiation', 'Nurture', 'Won', 'Lost'
] as const;
export type Stage = (typeof STAGES)[number];

export type StageGroup = 'Not started' | 'Active' | 'Nurture' | 'Won' | 'Lost';
export const STAGE_GROUP: Readonly<Record<Stage, StageGroup>> = {
  Identified: 'Not started',
  Researched: 'Not started',
  'Qualified prospect': 'Not started',
  'Outreach prepared': 'Not started',
  Contacted: 'Active',
  'Discovery meeting': 'Active',
  'Qualified opportunity': 'Active',
  Demonstration: 'Active',
  'Proposal or POC': 'Active',
  Negotiation: 'Active',
  Nurture: 'Nurture',
  Won: 'Won',
  Lost: 'Lost'
};

export const ENTITY_KINDS = [
  'account', 'contact', 'opportunity', 'activity', 'task', 'meeting', 'technology', 'research', 'reference', 'emailDraft'
] as const;
export type EntityKind = (typeof ENTITY_KINDS)[number];

interface FieldBase {
  readonly label: string;
  // Header of this field in the CRM workbook.
  readonly column: string;
  readonly required?: true;
  // Form section; fields without one go in the first.
  readonly section?: string;
}
export type FieldDef = FieldBase & (
  | { readonly type: 'text' | 'longtext' | 'url' | 'email' | 'date' }
  | { readonly type: 'number'; readonly integer?: true; readonly unit?: 'EUR' | 'm²' }
  | { readonly type: 'enum'; readonly options: readonly string[]; readonly default?: string }
  | { readonly type: 'ref'; readonly ref: EntityKind }
);

interface EntityDef {
  readonly label: string;
  readonly plural: string;
  // Sheet name and id column in the CRM workbook. The id is kept as the record's `ref`.
  readonly sheet: string;
  readonly idColumn: string;
  readonly fields: Readonly<Record<string, FieldDef>>;
}

const accountRef = { label: 'Account', column: 'account_id', type: 'ref', ref: 'account', required: true } as const;
const opportunityRef = { label: 'Opportunity', column: 'opportunity_id', type: 'ref', ref: 'opportunity' } as const;
const contactRef = { label: 'Contact', column: 'contact_id', type: 'ref', ref: 'contact' } as const;
const notes = { label: 'Notes', column: 'notes', type: 'longtext' } as const;
const source = { label: 'Source', column: 'source', type: 'text' } as const;

export const CRM_SCHEMA = {
  account: {
    label: 'Account',
    plural: 'Accounts',
    sheet: 'Accounts',
    idColumn: 'account_id',
    fields: {
      name: { label: 'Official name', column: 'official_name', type: 'text', required: true },
      shortName: { label: 'Short name', column: 'short_name', type: 'text' },
      aliases: { label: 'Also known as', column: 'aliases', type: 'text' },
      type: { label: 'Type', column: 'account_type', type: 'enum', options: ['Public university', 'Private university', 'University of applied sciences'] },
      control: { label: 'Control', column: 'control', type: 'text' },
      lifecycle: { label: 'Lifecycle', column: 'lifecycle', type: 'enum', options: ['Prospect', 'Customer', 'Lost', 'Inactive'], default: 'Prospect' },
      country: { label: 'Country', column: 'country', type: 'text', section: 'Address' },
      region: { label: 'State', column: 'federal_state', type: 'text', section: 'Address' },
      city: { label: 'City', column: 'city', type: 'text', section: 'Address' },
      street: { label: 'Street', column: 'street', type: 'text', section: 'Address' },
      postcode: { label: 'Postcode', column: 'postcode', type: 'text', section: 'Address' },
      phone: { label: 'Phone', column: 'phone', type: 'text', section: 'Address' },
      website: { label: 'Website', column: 'website', type: 'url', section: 'Address' },
      students: { label: 'Students', column: 'students', type: 'number', integer: true, section: 'Size' },
      studentsStatus: { label: 'Student number is', column: 'students_status', type: 'enum', options: ['Confirmed', 'Official', 'Unconfirmed', 'Conflict', 'Missing'], section: 'Size' },
      studentsBasis: { label: 'Student number counts', column: 'students_basis', type: 'text', section: 'Size' },
      studentsDegree: { label: 'Degree students', column: 'students_degree', type: 'number', integer: true, section: 'Size' },
      studentsSource: { label: 'Student number source', column: 'students_source', type: 'text', section: 'Size' },
      employees: { label: 'Employees', column: 'employees', type: 'number', integer: true, section: 'Size' },
      employeesFte: { label: 'Employees (FTE)', column: 'employees_fte', type: 'number', section: 'Size' },
      academicStaffFte: { label: 'Academic staff (FTE)', column: 'academic_staff_fte', type: 'number', section: 'Size' },
      annualBudget: { label: 'Annual budget', column: 'annual_budget_eur', type: 'number', unit: 'EUR', section: 'Size' },
      historicBudget: { label: 'Budget 2010–2012 (million EUR)', column: 'budget_2010_2012_meur', type: 'number', section: 'Size' },
      founded: { label: 'Founded', column: 'founded', type: 'number', integer: true, section: 'Size' },
      campuses: { label: 'Campuses', column: 'campuses', type: 'number', integer: true, section: 'Size' },
      buildings: { label: 'Buildings', column: 'buildings', type: 'number', integer: true, section: 'Size' },
      rooms: { label: 'Rooms', column: 'rooms', type: 'number', integer: true, section: 'Size' },
      floorArea: { label: 'Floor area', column: 'floor_area_m2', type: 'number', unit: 'm²', section: 'Size' },
      annualReportUrl: { label: 'Annual report', column: 'annual_report_url', type: 'url', section: 'Research' },
      orgChartUrl: { label: 'Organisation chart', column: 'org_chart_url', type: 'url', section: 'Research' },
      wikipediaUrl: { label: 'Wikipedia', column: 'wikipedia_url', type: 'url', section: 'Research' },
      lastResearched: { label: 'Last researched', column: 'last_researched', type: 'date', section: 'Research' },
      researchConfidence: { label: 'Research confidence', column: 'research_confidence', type: 'enum', options: LEVEL, section: 'Research' },
      scoreSize: { label: 'Student population', column: 'score_students', type: 'number', section: 'Opportunity score' },
      scoreArea: { label: 'Managed building area', column: 'score_area', type: 'number', section: 'Opportunity score' },
      scoreGap: { label: 'Navigation shortcomings', column: 'score_gap', type: 'number', section: 'Opportunity score' },
      scoreRelationship: { label: 'Existing relationships', column: 'score_relationship', type: 'number', section: 'Opportunity score' },
      scoreSignals: { label: 'Buying signals', column: 'score_signals', type: 'number', section: 'Opportunity score' },
      scoreFit: { label: 'Technical fit', column: 'score_fit', type: 'number', section: 'Opportunity score' },
      scoreAccess: { label: 'Access to stakeholders', column: 'score_access', type: 'number', section: 'Opportunity score' },
      notes
    }
  },
  contact: {
    label: 'Contact',
    plural: 'Contacts',
    sheet: 'Contacts',
    idColumn: 'contact_id',
    fields: {
      accountId: accountRef,
      title: { label: 'Title', column: 'title', type: 'text' },
      firstName: { label: 'First name', column: 'first_name', type: 'text' },
      lastName: { label: 'Last name', column: 'last_name', type: 'text', required: true },
      department: { label: 'Department', column: 'department', type: 'text' },
      position: { label: 'Position', column: 'position', type: 'text' },
      role: { label: 'Role', column: 'role', type: 'enum', options: ['Head', 'Deputy', 'Assistant', 'Specialist'] },
      email: { label: 'Email', column: 'email', type: 'email' },
      phone: { label: 'Phone', column: 'phone', type: 'text' },
      profileUrl: { label: 'Profile page', column: 'profile_url', type: 'url' },
      reportsTo: { label: 'Reports to', column: 'reports_to', type: 'text', section: 'Buying' },
      decisionAuthority: { label: 'Decision authority', column: 'decision_authority', type: 'text', section: 'Buying' },
      influence: { label: 'Influence', column: 'influence', type: 'enum', options: LEVEL, section: 'Buying' },
      buyingRole: { label: 'Buying role', column: 'buying_role', type: 'enum', options: ['Champion', 'Decision-maker', 'Evaluator', 'Gatekeeper', 'Unknown'], section: 'Buying' },
      relationship: { label: 'Relationship', column: 'relationship', type: 'enum', options: ['Unknown', 'Contacted', 'Engaged', 'Supportive'], section: 'Buying' },
      outreach: { label: 'Outreach', column: 'outreach_eligibility', type: 'enum', options: ['Not assessed', 'Allowed', 'Consent given', 'Objected', 'Use other channel'], default: 'Not assessed', section: 'Buying' },
      lastVerified: { label: 'Last verified', column: 'last_verified', type: 'date' },
      source,
      notes
    }
  },
  opportunity: {
    label: 'Opportunity',
    plural: 'Opportunities',
    sheet: 'Opportunities',
    idColumn: 'opportunity_id',
    fields: {
      accountId: accountRef,
      stage: { label: 'Stage', column: 'stage', type: 'enum', options: STAGES, default: 'Identified', required: true },
      stageConfirmed: { label: 'Stage confirmed', column: 'stage_confirmed', type: 'enum', options: ['Yes', 'No'] },
      originalStatus: { label: 'Original status', column: 'original_status', type: 'text' },
      revenuePotential: { label: 'Revenue potential', column: 'revenue_potential_eur', type: 'number', unit: 'EUR', section: 'Value' },
      arr: { label: 'Recurring revenue per year', column: 'arr_eur', type: 'number', unit: 'EUR', section: 'Value' },
      services: { label: 'Expert services', column: 'expert_services_eur', type: 'number', unit: 'EUR', section: 'Value' },
      owner: { label: 'Owner', column: 'owner', type: 'text' },
      expectedClose: { label: 'Expected close', column: 'expected_close', type: 'date' },
      competitor: { label: 'Competitor', column: 'competitor', type: 'text' },
      lossReason: { label: 'Loss reason', column: 'loss_reason', type: 'text' },
      blockers: { label: 'Blockers and missing stakeholders', column: 'blockers_missing_stakeholders', type: 'longtext' },
      notes
    }
  },
  activity: {
    label: 'Activity',
    plural: 'Activities',
    sheet: 'Activities',
    idColumn: 'activity_id',
    fields: {
      accountId: accountRef,
      opportunityId: opportunityRef,
      contactId: contactRef,
      date: { label: 'Date', column: 'date', type: 'date' },
      period: { label: 'Period, if no exact date', column: 'period', type: 'text' },
      type: { label: 'Type', column: 'type', type: 'enum', options: ['Email', 'Call', 'Meeting', 'Tender', 'Note', 'Unknown'], default: 'Note', required: true },
      direction: { label: 'Direction', column: 'direction', type: 'enum', options: ['Outbound', 'Inbound', 'Unknown'] },
      summary: { label: 'Summary', column: 'summary', type: 'longtext', required: true },
      outcome: { label: 'Outcome', column: 'outcome', type: 'longtext' },
      recordStatus: { label: 'Record is', column: 'record_status', type: 'enum', options: ['Complete', 'Incomplete'] },
      source
    }
  },
  task: {
    label: 'Task',
    plural: 'Tasks',
    sheet: 'Tasks',
    idColumn: 'task_id',
    fields: {
      accountId: accountRef,
      opportunityId: opportunityRef,
      title: { label: 'Task', column: 'task', type: 'text', required: true },
      type: { label: 'Type', column: 'type', type: 'text' },
      priority: { label: 'Priority', column: 'priority', type: 'enum', options: LEVEL },
      status: { label: 'Status', column: 'status', type: 'enum', options: ['Open', 'In progress', 'Done', 'Cancelled'], default: 'Open', required: true },
      owner: { label: 'Owner', column: 'owner', type: 'text' },
      dueDate: { label: 'Due', column: 'due_date', type: 'date' },
      completedOn: { label: 'Completed on', column: 'completed_on', type: 'date' },
      notes
    }
  },
  meeting: {
    label: 'Meeting',
    plural: 'Meetings',
    sheet: 'Meetings',
    idColumn: 'meeting_id',
    fields: {
      accountId: accountRef,
      opportunityId: opportunityRef,
      date: { label: 'Date', column: 'date', type: 'date', required: true },
      location: { label: 'Location', column: 'location', type: 'text' },
      attendees: { label: 'Attendees', column: 'attendees', type: 'longtext' },
      objective: { label: 'Objective', column: 'objective', type: 'longtext' },
      outcome: { label: 'Outcome', column: 'outcome', type: 'longtext' },
      nextTaskId: { label: 'Next action', column: 'next_action_task_id', type: 'ref', ref: 'task' },
      notesUrl: { label: 'Minutes', column: 'notes_url', type: 'url' }
    }
  },
  technology: {
    label: 'Current solution',
    plural: 'Current solutions',
    sheet: 'Technology',
    idColumn: 'technology_id',
    fields: {
      accountId: accountRef,
      category: { label: 'Category', column: 'category', type: 'text', required: true },
      solution: { label: 'Solution', column: 'solution', type: 'text', required: true },
      indoorMapping: { label: 'Indoor mapping', column: 'indoor_mapping', type: 'enum', options: YES_NO_UNKNOWN },
      url: { label: 'Link', column: 'url', type: 'url' },
      asOf: { label: 'As of', column: 'as_of', type: 'text' },
      status: { label: 'Status', column: 'status', type: 'text' },
      originalText: { label: 'Original text', column: 'original_text', type: 'longtext' },
      source
    }
  },
  research: {
    label: 'Finding',
    plural: 'Research',
    sheet: 'Research',
    idColumn: 'research_id',
    fields: {
      accountId: accountRef,
      field: { label: 'About', column: 'field', type: 'text', required: true },
      value: { label: 'Value', column: 'value', type: 'longtext', required: true },
      source,
      sourceUrl: { label: 'Source link', column: 'source_url', type: 'url' },
      period: { label: 'Period', column: 'period', type: 'text' },
      status: { label: 'Status', column: 'status', type: 'enum', options: ['Confirmed', 'Official', 'Reported', 'Inferred', 'Unverified', 'Outdated', 'Conflict'], default: 'Unverified' },
      verifiedOn: { label: 'Verified on', column: 'verified_on', type: 'date' },
      notes
    }
  },
  reference: {
    label: 'Customer reference',
    plural: 'Customer references',
    sheet: 'References',
    idColumn: 'reference_id',
    fields: {
      accountId: accountRef,
      product: { label: 'Product', column: 'product', type: 'text', required: true },
      liveSince: { label: 'Live since', column: 'live_since', type: 'text' },
      modules: { label: 'Modules', column: 'modules', type: 'text' },
      permission: { label: 'Permission to name them', column: 'permission', type: 'enum', options: ['Not asked', 'Asked', 'Granted', 'Declined'], default: 'Not asked' },
      referenceUrl: { label: 'Link', column: 'reference_url', type: 'url' },
      notes
    }
  },
  emailDraft: {
    label: 'Email draft',
    plural: 'Email drafts',
    sheet: 'Email_Drafts',
    idColumn: 'draft_id',
    fields: {
      accountId: accountRef,
      contactId: contactRef,
      opportunityId: opportunityRef,
      subject: { label: 'Subject', column: 'subject', type: 'text', required: true },
      body: { label: 'Text', column: 'body', type: 'longtext' },
      status: { label: 'Status', column: 'status', type: 'enum', options: ['Draft', 'Approved', 'Sent', 'Discarded'], default: 'Draft' },
      createdOn: { label: 'Written on', column: 'created_on', type: 'date' },
      sentOn: { label: 'Sent on', column: 'sent_on', type: 'date' },
      notes
    }
  }
} as const satisfies Record<EntityKind, EntityDef>;

type Schema = typeof CRM_SCHEMA;
export type FieldKey<K extends EntityKind> = Extract<keyof Schema[K]['fields'], string>;

type FieldValue<F> =
  F extends { type: 'number' } ? number
    : F extends { type: 'enum'; options: readonly (infer Option)[] } ? Option
      : F extends { type: 'ref'; ref: infer Target extends string } ? Id<Target>
        : string;

// An empty field is null, never missing, so "unknown" is always visible as such.
export type CrmFields<K extends EntityKind> = { readonly [F in keyof Schema[K]['fields']]: FieldValue<Schema[K]['fields'][F]> | null };
export type CrmRecord<K extends EntityKind = EntityKind> = CrmFields<K> & {
  readonly id: Id<K>;
  // The permanent id from the CRM workbook, e.g. AT-UNI-001; null for a record made in the app.
  readonly ref: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
};

// The same definitions with their literal types widened, for code that loops over fields.
export const entityDef = (kind: EntityKind): EntityDef => CRM_SCHEMA[kind];
export const fieldEntries = (kind: EntityKind): [string, FieldDef][] => Object.entries(entityDef(kind).fields);

export const SCORE_FIELDS = ['scoreSize', 'scoreArea', 'scoreGap', 'scoreRelationship', 'scoreSignals', 'scoreFit', 'scoreAccess'] as const satisfies readonly FieldKey<'account'>[];
export type ScoreField = (typeof SCORE_FIELDS)[number];

export interface CrmSettings {
  // annual value = ARR × (includeArr ? 1 : 0) + expert services × servicesFactor; lifetime value = annual × lifetimeYears
  readonly includeArr: boolean;
  readonly servicesFactor: number;
  readonly lifetimeYears: number;
  readonly arrGoal: number | null;
  readonly defaultProbability: number;
  // Only stages that differ from the default; Won is always 1 and Lost 0.
  readonly stageProbability: Readonly<Partial<Record<Stage, number>>>;
  readonly scoreMax: Readonly<Record<ScoreField, number>>;
  // Business days after the first email; index 0 is the first email itself.
  readonly followUpDays: readonly number[];
}

export const DEFAULT_SETTINGS: CrmSettings = {
  includeArr: true,
  servicesFactor: 1,
  lifetimeYears: 5,
  arrGoal: null,
  defaultProbability: 0.3,
  stageProbability: {},
  scoreMax: { scoreSize: 25, scoreArea: 15, scoreGap: 20, scoreRelationship: 15, scoreSignals: 10, scoreFit: 10, scoreAccess: 5 },
  followUpDays: [0, 5, 12, 25, 90]
};

export const CRM_STATE_VERSION = 1;
export interface CrmState {
  readonly version: typeof CRM_STATE_VERSION;
  readonly records: { readonly [K in EntityKind]: Readonly<Record<string, CrmRecord<K>>> };
  readonly settings: CrmSettings;
}
