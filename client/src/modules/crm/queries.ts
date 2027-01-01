// Read-only views over the CRM state. Dates are calendar days, `YYYY-MM-DD`.
import { ENTITY_KINDS, SCORE_FIELDS, STAGES, STAGE_GROUP, fieldEntries } from './schema.ts';
import type { CrmRecord, CrmSettings, CrmState, EntityKind, Stage, StageGroup } from './schema.ts';

export const recordsOf = <K extends EntityKind>(state: CrmState, kind: K): CrmRecord<K>[] =>
  Object.values(state.records[kind]) as CrmRecord<K>[];

export function findRecord<K extends EntityKind>(state: CrmState, kind: K, id: string | null | undefined): CrmRecord<K> | null {
  const records: Readonly<Record<string, CrmRecord<K>>> = state.records[kind];
  return id && Object.hasOwn(records, id) ? records[id] ?? null : null;
}

export const isOpenTask = (task: CrmRecord<'task'>) => task.status === 'Open' || task.status === 'In progress';
export const contactName = (contact: CrmRecord<'contact'>) => [contact.title, contact.firstName, contact.lastName].filter(Boolean).join(' ');
export const accountLabel = (account: CrmRecord<'account'>) => account.shortName ?? account.name ?? 'Unnamed account';

// What a record is called in lists, headings and confirmations.
export function recordTitle<K extends EntityKind>(state: CrmState, kind: K, record: CrmRecord<K>): string {
  const any = record as unknown as Record<string, string | null>;
  switch (kind) {
    case 'account': return any.name ?? 'Unnamed account';
    case 'contact': return contactName(record as unknown as CrmRecord<'contact'>);
    case 'opportunity': {
      const account = findRecord(state, 'account', any.accountId);
      return `${account ? accountLabel(account) : 'Unknown account'} – ${any.stage}`;
    }
    case 'meeting': return `Meeting on ${any.date}`;
    default: return any.title ?? any.summary ?? any.solution ?? any.product ?? any.subject ?? any.field ?? 'Untitled';
  }
}

// ── Dates

const DAY_MS = 86_400_000;
const toTime = (day: string) => Date.parse(`${day}T00:00:00Z`);
const toDay = (time: number) => new Date(time).toISOString().slice(0, 10);

export function localDay(now: Date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export const addDays = (day: string, days: number) => toDay(toTime(day) + days * DAY_MS);

// Skips Saturdays and Sundays. Public holidays are not known here.
export function addBusinessDays(day: string, days: number): string {
  let time = toTime(day);
  for (let left = days; left > 0;) {
    time += DAY_MS;
    const weekday = new Date(time).getUTCDay();
    if (weekday !== 0 && weekday !== 6) left -= 1;
  }
  return toDay(time);
}

// ── Money

export function stageProbability(stage: Stage, settings: CrmSettings): number {
  if (stage === 'Won') return 1;
  if (stage === 'Lost') return 0;
  return settings.stageProbability[stage] ?? settings.defaultProbability;
}

export interface OpportunityValue {
  readonly annual: number;
  readonly lifetime: number;
  readonly probability: number;
  readonly weightedArr: number;
}

export function opportunityValue(opportunity: CrmRecord<'opportunity'>, settings: CrmSettings): OpportunityValue {
  const arr = opportunity.arr ?? 0;
  const annual = (settings.includeArr ? arr : 0) + (opportunity.services ?? 0) * settings.servicesFactor;
  const probability = stageProbability(opportunity.stage ?? 'Identified', settings);
  return { annual, lifetime: annual * settings.lifetimeYears, probability, weightedArr: arr * probability };
}

export const stageGroupOf = (opportunity: CrmRecord<'opportunity'>): StageGroup => STAGE_GROUP[opportunity.stage ?? 'Identified'];

// ── Next actions

const byDueDate = (a: CrmRecord<'task'>, b: CrmRecord<'task'>) =>
  (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);

export const openTasks = (state: CrmState) => recordsOf(state, 'task').filter(isOpenTask).sort(byDueDate);

// The earliest open task of each opportunity is its next action.
export function nextActions(state: CrmState): ReadonlyMap<string, CrmRecord<'task'>> {
  const next = new Map<string, CrmRecord<'task'>>();
  for (const task of openTasks(state)) {
    if (task.opportunityId && !next.has(task.opportunityId)) next.set(task.opportunityId, task);
  }
  return next;
}

// ── Accounts

export interface AccountScore {
  // Sum of the criteria scored so far, or null when none is.
  readonly points: number | null;
  readonly maxPoints: number;
  // Share of the maximum points whose criterion has been scored, 0–1.
  readonly completeness: number;
  readonly priority: 'A' | 'B' | 'C' | 'D' | null;
}

export function accountScore(account: CrmRecord<'account'>, settings: CrmSettings): AccountScore {
  const maxPoints = SCORE_FIELDS.reduce((sum, field) => sum + settings.scoreMax[field], 0);
  const scored = SCORE_FIELDS.filter((field) => account[field] !== null);
  if (scored.length === 0 || maxPoints === 0) return { points: null, maxPoints, completeness: 0, priority: null };
  const points = scored.reduce((sum, field) => sum + Math.min(account[field] ?? 0, settings.scoreMax[field]), 0);
  const share = (points / maxPoints) * 100;
  return {
    points,
    maxPoints,
    completeness: scored.reduce((sum, field) => sum + settings.scoreMax[field], 0) / maxPoints,
    priority: share >= 80 ? 'A' : share >= 60 ? 'B' : share >= 40 ? 'C' : 'D'
  };
}

export type AccountSort = 'name' | 'students' | 'score' | 'lastActivity';
export interface AccountFilter {
  readonly text?: string;
  readonly lifecycle?: string;
  readonly country?: string;
  readonly type?: string;
  readonly sort?: AccountSort;
}

export interface AccountRow {
  readonly account: CrmRecord<'account'>;
  // Place among its country's non-customers by student number, largest first; null for customers and unknown sizes.
  readonly marketRank: number | null;
  readonly score: AccountScore;
  readonly stage: Stage | null;
  readonly contacts: number;
  readonly openTasks: number;
  readonly lastActivity: string | null;
}

const fold = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

function countByAccount(records: readonly { readonly accountId: string | null }[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const { accountId } of records) if (accountId) counts.set(accountId, (counts.get(accountId) ?? 0) + 1);
  return counts;
}

function marketRanks(accounts: readonly CrmRecord<'account'>[]): Map<string, number> {
  const ranks = new Map<string, number>();
  const placed = new Map<string, { place: number; rank: number; students: number }>();
  const prospects = accounts.filter((account) => account.lifecycle !== 'Customer' && account.students !== null);
  for (const account of prospects.sort((a, b) => (b.students ?? 0) - (a.students ?? 0))) {
    const country = account.country ?? '';
    const last = placed.get(country) ?? { place: 0, rank: 0, students: -1 };
    const place = last.place + 1;
    const students = account.students ?? 0;
    const rank = students === last.students ? last.rank : place;
    placed.set(country, { place, rank, students });
    ranks.set(account.id, rank);
  }
  return ranks;
}

export function accountRows(state: CrmState, filter: AccountFilter = {}): AccountRow[] {
  const accounts = recordsOf(state, 'account');
  const ranks = marketRanks(accounts);
  const contacts = countByAccount(recordsOf(state, 'contact'));
  const tasks = countByAccount(openTasks(state));
  const lastActivity = new Map<string, string>();
  for (const { accountId, date } of [...recordsOf(state, 'activity'), ...recordsOf(state, 'meeting')]) {
    if (accountId && date && date > (lastActivity.get(accountId) ?? '')) lastActivity.set(accountId, date);
  }
  // The opportunity furthest along that is still open stands for the account, else its latest closed one.
  // A parked one counts as less than any active one.
  const stages = new Map<string, Stage>();
  const weight = (stage: Stage) => {
    if (stage === 'Won' || stage === 'Lost') return -1;
    return stage === 'Nurture' ? STAGES.indexOf('Contacted') - 0.5 : STAGES.indexOf(stage);
  };
  const oldestFirst = recordsOf(state, 'opportunity').sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
  for (const { accountId, stage } of oldestFirst) {
    if (!accountId || !stage) continue;
    const current = stages.get(accountId);
    if (!current || weight(stage) >= weight(current)) stages.set(accountId, stage);
  }

  const words = fold(filter.text ?? '').split(/\s+/).filter(Boolean);
  const matches = (account: CrmRecord<'account'>) => {
    if (filter.lifecycle && account.lifecycle !== filter.lifecycle) return false;
    if (filter.country && account.country !== filter.country) return false;
    if (filter.type && account.type !== filter.type) return false;
    const text = fold([account.name, account.shortName, account.aliases, account.city, account.ref].filter(Boolean).join(' '));
    return words.every((word) => text.includes(word));
  };

  const rows = accounts.filter(matches).map((account): AccountRow => ({
    account,
    marketRank: ranks.get(account.id) ?? null,
    score: accountScore(account, state.settings),
    stage: stages.get(account.id) ?? null,
    contacts: contacts.get(account.id) ?? 0,
    openTasks: tasks.get(account.id) ?? 0,
    lastActivity: lastActivity.get(account.id) ?? null
  }));
  const byName = (a: AccountRow, b: AccountRow) => (a.account.name ?? '').localeCompare(b.account.name ?? '') || a.account.id.localeCompare(b.account.id);
  const order: Record<AccountSort, (a: AccountRow, b: AccountRow) => number> = {
    name: byName,
    // Unknown sizes and scores go last: they are unknown, not zero.
    students: (a, b) => (b.account.students ?? -1) - (a.account.students ?? -1) || byName(a, b),
    score: (a, b) => (b.score.points ?? -1) - (a.score.points ?? -1) || byName(a, b),
    lastActivity: (a, b) => (b.lastActivity ?? '').localeCompare(a.lastActivity ?? '') || byName(a, b)
  };
  return rows.sort(order[filter.sort ?? 'students']);
}

export type AccountRelated = { readonly [K in Exclude<EntityKind, 'account'>]: CrmRecord<K>[] };

const newestFirst = (a: { date?: string | null; createdAt: string }, b: { date?: string | null; createdAt: string }) =>
  (b.date ?? '').localeCompare(a.date ?? '') || b.createdAt.localeCompare(a.createdAt);

export function accountRelated(state: CrmState, accountId: string): AccountRelated {
  const of = <K extends Exclude<EntityKind, 'account'>>(kind: K) => recordsOf(state, kind).filter((record) => (record as { accountId: string | null }).accountId === accountId);
  return {
    contact: of('contact').sort((a, b) => (a.lastName ?? '').localeCompare(b.lastName ?? '')),
    opportunity: of('opportunity'),
    activity: of('activity').sort(newestFirst),
    task: of('task').sort((a, b) => Number(isOpenTask(b)) - Number(isOpenTask(a)) || byDueDate(a, b)),
    meeting: of('meeting').sort(newestFirst),
    technology: of('technology'),
    research: of('research'),
    reference: of('reference'),
    emailDraft: of('emailDraft').sort(newestFirst)
  };
}

// Records that point at this one, which a delete would orphan.
export function referencesTo(state: CrmState, kind: EntityKind, id: string): { kind: EntityKind; count: number }[] {
  return ENTITY_KINDS.flatMap((other) => {
    const keys = fieldEntries(other).filter(([, def]) => def.type === 'ref' && def.ref === kind).map(([key]) => key);
    if (keys.length === 0) return [];
    const count = recordsOf(state, other).filter((record) => keys.some((key) => (record as unknown as Record<string, unknown>)[key] === id)).length;
    return count > 0 ? [{ kind: other, count }] : [];
  });
}

// ── Pipeline and dashboard

export interface PipelineItem {
  readonly opportunity: CrmRecord<'opportunity'>;
  readonly account: CrmRecord<'account'> | null;
  readonly value: OpportunityValue;
  readonly nextAction: CrmRecord<'task'> | null;
}
export interface PipelineStage {
  readonly stage: Stage;
  readonly group: StageGroup;
  readonly items: readonly PipelineItem[];
  readonly arr: number;
  readonly weightedArr: number;
}

export function pipeline(state: CrmState): PipelineStage[] {
  const next = nextActions(state);
  const items = recordsOf(state, 'opportunity').map((opportunity): PipelineItem => ({
    opportunity,
    account: findRecord(state, 'account', opportunity.accountId),
    value: opportunityValue(opportunity, state.settings),
    nextAction: next.get(opportunity.id) ?? null
  }));
  return STAGES.map((stage) => {
    const here = items
      .filter((item) => (item.opportunity.stage ?? 'Identified') === stage)
      .sort((a, b) => (b.opportunity.arr ?? 0) - (a.opportunity.arr ?? 0) || a.opportunity.id.localeCompare(b.opportunity.id));
    return {
      stage,
      group: STAGE_GROUP[stage],
      items: here,
      arr: here.reduce((sum, item) => sum + (item.opportunity.arr ?? 0), 0),
      weightedArr: here.reduce((sum, item) => sum + item.value.weightedArr, 0)
    };
  });
}

export interface Dashboard {
  readonly accounts: number;
  readonly customers: number;
  readonly prospects: number;
  readonly contacts: number;
  // Stages in the Active group only.
  readonly activeOpportunities: number;
  readonly openArr: number;
  readonly weightedArr: number;
  readonly wonArr: number;
  readonly arrGoal: number | null;
  readonly draftsToApprove: number;
  readonly overdue: readonly CrmRecord<'task'>[];
  // Due today or in the next seven days.
  readonly dueSoon: readonly CrmRecord<'task'>[];
  readonly undated: readonly CrmRecord<'task'>[];
  // Active opportunities without an open task, or whose next one has no date.
  readonly needsNextAction: readonly PipelineItem[];
  readonly stages: readonly PipelineStage[];
}

export function dashboard(state: CrmState, today: string = localDay()): Dashboard {
  const accounts = recordsOf(state, 'account');
  const stages = pipeline(state);
  const active = stages.filter((stage) => stage.group === 'Active');
  const tasks = openTasks(state);
  const horizon = addDays(today, 7);
  const sum = (list: readonly PipelineStage[], pick: (stage: PipelineStage) => number) => list.reduce((total, stage) => total + pick(stage), 0);
  return {
    accounts: accounts.length,
    customers: accounts.filter((account) => account.lifecycle === 'Customer').length,
    prospects: accounts.filter((account) => account.lifecycle === 'Prospect').length,
    contacts: recordsOf(state, 'contact').length,
    activeOpportunities: sum(active, (stage) => stage.items.length),
    openArr: sum(active, (stage) => stage.arr),
    weightedArr: sum(active, (stage) => stage.weightedArr),
    wonArr: sum(stages.filter((stage) => stage.group === 'Won'), (stage) => stage.arr),
    arrGoal: state.settings.arrGoal,
    draftsToApprove: recordsOf(state, 'emailDraft').filter((draft) => draft.status === 'Draft').length,
    overdue: tasks.filter((task) => task.dueDate !== null && task.dueDate < today),
    dueSoon: tasks.filter((task) => task.dueDate !== null && task.dueDate >= today && task.dueDate <= horizon),
    undated: tasks.filter((task) => task.dueDate === null),
    needsNextAction: active.flatMap((stage) => stage.items).filter((item) => !item.nextAction?.dueDate),
    stages
  };
}
