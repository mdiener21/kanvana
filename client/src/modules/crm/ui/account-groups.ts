// The groups of records on an account's page.
import { h } from '../../dom.js';
import { contactName, findRecord, isOpenTask, nextActions, opportunityValue, stageGroupOf } from '../queries.ts';
import type { AccountRelated } from '../queries.ts';
import { entityDef } from '../schema.ts';
import type { CrmRecord, EntityKind } from '../schema.ts';
import type { CrmContext } from './context.ts';
import { badge, button, emptyNote, externalLink, section, shortList } from './elements.ts';
import type { Child, ShowAll } from './elements.ts';
import { UNKNOWN, formatDay, formatMoney, formatPercent } from './format.ts';
import { nextActionButton, stageSelect, unconfirmedStage } from './opportunity-parts.ts';
import { addRecord } from './record-actions.ts';
import { recordCard, shortUrl } from './record-card.ts';
import { taskRow } from './task-row.ts';

const SHORT_LIST = 10;

export interface GroupContext {
  readonly ctx: CrmContext;
  readonly accountId: string;
  readonly related: AccountRelated;
  readonly showAll: ShowAll;
}

function recordGroup<T>({ ctx, accountId, showAll }: GroupContext, title: string, kind: Exclude<EntityKind, 'account'>, items: readonly T[], empty: string, draw: (item: T) => HTMLElement): HTMLElement {
  const label = entityDef(kind).label.toLowerCase();
  const add = button('Add', () => addRecord(ctx, kind, { accountId }), { icon: 'plus', focus: `add:${kind}`, name: `Add ${label}` });
  return section(title, { count: items.length, action: add }, items.length === 0 ? emptyNote(empty) : shortList(title, items, SHORT_LIST, showAll, draw));
}

const contactLabel = (group: GroupContext, id: string | null): string | null => {
  const contact = findRecord(group.ctx.state(), 'contact', id);
  return contact ? contactName(contact) : null;
};

export function taskGroup(group: GroupContext): HTMLElement {
  const open = group.related.task.filter(isOpenTask);
  return recordGroup(group, 'Next actions', 'task', open, 'Nothing planned.', (task) => taskRow(group.ctx, task, { showAccount: false, deletable: true }));
}

export function closedTaskGroup(group: GroupContext): HTMLElement | null {
  const closed = group.related.task.filter((task) => !isOpenTask(task));
  if (closed.length === 0) return null;
  return h('details', { class: 'crm-group', 'data-key': 'closed-tasks' },
    h('summary', { 'data-focus': 'closed-tasks' }, h('h3', {}, 'Done tasks'), h('span', { class: 'crm-muted' }, String(closed.length))),
    shortList('closed-tasks', closed, SHORT_LIST, group.showAll, (task) => taskRow(group.ctx, task, { showAccount: false, deletable: true })));
}

const isLive = (opportunity: CrmRecord<'opportunity'>) => !['Won', 'Lost'].includes(stageGroupOf(opportunity));

export function opportunityGroup(group: GroupContext): HTMLElement {
  const { ctx, related } = group;
  const next = nextActions(ctx.state());
  return recordGroup(group, 'Opportunities', 'opportunity', related.opportunity, 'No opportunity yet.', (opportunity) => {
    const { settings } = ctx.state();
    const value = opportunityValue(opportunity, settings);
    const known = (settings.includeArr && opportunity.arr !== null) || opportunity.services !== null;
    const task = next.get(opportunity.id) ?? null;
    return recordCard(ctx, 'opportunity', opportunity, {
      title: stageSelect(ctx, opportunity),
      badges: [unconfirmedStage(ctx, opportunity), task || !isLive(opportunity) ? null : badge('No next action', 'warn')],
      meta: [
        `Revenue per year: ${formatMoney(opportunity.arr)}`,
        known ? `Lifetime value: ${formatMoney(Math.round(value.lifetime))}` : null,
        `Probability: ${formatPercent(value.probability)}`,
        opportunity.expectedClose ? `Expected close: ${formatDay(opportunity.expectedClose)}` : null
      ],
      // An undated task has its own Set date button in the list above.
      actions: [task || !isLive(opportunity) ? null : nextActionButton(ctx, opportunity, task)],
      shown: ['stage', 'stageConfirmed', 'arr', 'expectedClose']
    });
  });
}

const phoneHref = (phone: string) => `tel:${(phone.split(/[,;]/)[0] ?? '').replace('(0)', '').replace(/[^\d+]/g, '')}`;
const mailHref = (email: string) => `mailto:${email.split('@').map(encodeURIComponent).join('@')}`;

export function contactGroup(group: GroupContext): HTMLElement {
  return recordGroup(group, 'Contacts', 'contact', group.related.contact, 'No contact yet.', (contact) => {
    const objected = contact.outreach === 'Objected';
    const link = (href: string, text: string): Child => (objected ? text : h('a', { class: 'crm-link', href }, text));
    return recordCard(group.ctx, 'contact', contact, {
      title: contactName(contact),
      badges: [
        objected ? badge('Objected: do not contact', 'bad') : null,
        contact.outreach === 'Use other channel' ? badge('Use another channel, not email', 'warn') : null,
        contact.buyingRole && contact.buyingRole !== 'Unknown' ? badge(contact.buyingRole) : null
      ],
      meta: [
        [contact.position, contact.department].filter(Boolean).join(', ') || null,
        contact.email ? link(mailHref(contact.email), contact.email) : null,
        contact.phone ? link(phoneHref(contact.phone), contact.phone) : null
      ],
      shown: ['title', 'firstName', 'lastName', 'position', 'department', 'email', 'phone', ...(contact.buyingRole === 'Unknown' ? [] : ['buyingRole'])]
    });
  });
}

type HistoryItem = { kind: 'activity'; record: CrmRecord<'activity'> } | { kind: 'meeting'; record: CrmRecord<'meeting'> };

export function historyGroup(group: GroupContext): HTMLElement {
  const { ctx, related, accountId, showAll } = group;
  const items: HistoryItem[] = [
    ...related.activity.map((record) => ({ kind: 'activity', record }) as const),
    ...related.meeting.map((record) => ({ kind: 'meeting', record }) as const)
  ].sort((a, b) => (b.record.date ?? '').localeCompare(a.record.date ?? '') || b.record.createdAt.localeCompare(a.record.createdAt));

  const draw = (item: HistoryItem): HTMLElement => {
    if (item.kind === 'meeting') {
      const meeting = item.record;
      return recordCard(ctx, 'meeting', meeting, {
        title: 'Meeting', meta: [formatDay(meeting.date), meeting.location], text: meeting.outcome ?? meeting.objective,
        shown: ['date', 'location', meeting.outcome ? 'outcome' : 'objective']
      });
    }
    const activity = item.record;
    return recordCard(ctx, 'activity', activity, {
      title: [activity.type === 'Unknown' ? 'Activity' : activity.type, activity.direction && activity.direction !== 'Unknown' ? activity.direction.toLowerCase() : null].filter(Boolean).join(', '),
      meta: [activity.date ? formatDay(activity.date) : activity.period ?? 'Date unknown', contactLabel(group, activity.contactId)],
      text: [activity.summary, activity.outcome ? `Outcome: ${activity.outcome}` : null].filter(Boolean).join('\n'),
      shown: ['type', 'direction', 'date', 'contactId', 'summary', 'outcome', ...(activity.date ? [] : ['period']), ...(activity.recordStatus === 'Complete' ? ['recordStatus'] : [])]
    });
  };
  const actions = h('div', { class: 'crm-actions' },
    button('Add activity', () => addRecord(ctx, 'activity', { accountId }), { icon: 'plus', focus: 'add:activity' }),
    button('Add meeting', () => addRecord(ctx, 'meeting', { accountId }), { icon: 'plus', focus: 'add:meeting' }));
  return section('History', { count: items.length, action: actions },
    items.length === 0 ? emptyNote('Nothing recorded yet.') : shortList('history', items, SHORT_LIST, showAll, draw));
}

export function technologyGroup(group: GroupContext): HTMLElement {
  return recordGroup(group, 'Current solutions', 'technology', group.related.technology, 'Current solution unknown.', (technology) => recordCard(group.ctx, 'technology', technology, {
    title: technology.solution,
    meta: [technology.category, `Indoor mapping: ${technology.indoorMapping ?? UNKNOWN}`, technology.url ? externalLink(technology.url, shortUrl(technology.url)) : null],
    shown: ['solution', 'category', 'indoorMapping', 'url']
  }));
}

const DOUBTFUL = new Set<string | null>(['Outdated', 'Conflict', 'Unverified']);

export function researchGroup(group: GroupContext): HTMLElement {
  return recordGroup(group, 'Research', 'research', group.related.research, 'No findings yet.', (finding) => recordCard(group.ctx, 'research', finding, {
    title: finding.field,
    badges: [finding.status ? badge(finding.status, DOUBTFUL.has(finding.status) ? 'warn' : 'neutral') : null],
    text: finding.value,
    meta: [finding.period, finding.sourceUrl ? externalLink(finding.sourceUrl, finding.source ?? shortUrl(finding.sourceUrl)) : finding.source],
    shown: ['field', 'value', 'status', 'period', 'source', 'sourceUrl']
  }));
}

export function referenceGroup(group: GroupContext): HTMLElement {
  return recordGroup(group, 'Customer references', 'reference', group.related.reference, 'No reference yet.', (reference) => recordCard(group.ctx, 'reference', reference, {
    title: reference.product,
    badges: [reference.permission ? badge(`Permission: ${reference.permission.toLowerCase()}`, reference.permission === 'Granted' ? 'good' : reference.permission === 'Declined' ? 'bad' : 'neutral') : null],
    meta: [reference.liveSince ? `Live since ${reference.liveSince}` : null, reference.referenceUrl ? externalLink(reference.referenceUrl, shortUrl(reference.referenceUrl)) : null],
    shown: ['product', 'permission', 'liveSince', 'referenceUrl']
  }));
}

async function copy(ctx: CrmContext, text: string, what: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    ctx.notify(`${what} copied.`);
  } catch {
    ctx.notify('The browser did not allow copying. Select the text and copy it instead.');
  }
}

export function draftGroup(group: GroupContext): HTMLElement {
  const { ctx } = group;
  return recordGroup(group, 'Email drafts', 'emailDraft', group.related.emailDraft, 'No drafts.', (draft) => {
    const { subject, body } = draft;
    const contact = contactLabel(group, draft.contactId);
    return recordCard(ctx, 'emailDraft', draft, {
      title: subject,
      badges: [draft.status ? badge(draft.status, draft.status === 'Approved' ? 'good' : 'neutral') : null],
      meta: [contact ? `To ${contact}` : null, draft.sentOn ? `Sent ${formatDay(draft.sentOn)}` : null],
      text: body,
      actions: [
        button('Copy subject', () => void copy(ctx, subject ?? '', 'Subject'), { style: 'quiet', focus: `copy-subject:${draft.id}` }),
        body ? button('Copy text', () => void copy(ctx, body, 'Text'), { icon: 'copy', focus: `copy:${draft.id}` }) : null
      ],
      shown: ['subject', 'body', 'status', 'contactId', 'sentOn']
    });
  });
}
