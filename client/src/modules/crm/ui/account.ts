import { h } from '../../dom.js';
import { accountRelated, accountRows } from '../queries.ts';
import type { AccountRow } from '../queries.ts';
import { closedTaskGroup, contactGroup, draftGroup, historyGroup, opportunityGroup, referenceGroup, researchGroup, taskGroup, technologyGroup } from './account-groups.ts';
import { scoreText } from './accounts.ts';
import type { CrmContext, CrmView } from './context.ts';
import { badge, button, createShowAll, emptyNote, externalLink, facts, icon, viewHeader } from './elements.ts';
import { redraw } from './focus.ts';
import { UNKNOWN, formatDay, formatNumber } from './format.ts';
import { openLogEmail } from './log-email.ts';
import { addRecord, editRecord } from './record-actions.ts';
import { filledFields, shortUrl } from './record-card.ts';

const backLink = (): HTMLElement => h('a', { class: 'crm-link crm-back', href: '#accounts', 'data-focus': 'back' }, icon('arrow-left'), 'All accounts');

const SHOWN = ['name', 'type', 'lifecycle', 'city', 'country', 'website', 'students', 'studentsStatus', 'notes'];

function studentsText({ account }: AccountRow): string {
  const status = account.studentsStatus;
  return `${formatNumber(account.students)}${account.students !== null && status && status !== 'Confirmed' ? ` (${status.toLowerCase()})` : ''}`;
}

function keyFacts(ctx: CrmContext, row: AccountRow): HTMLElement {
  const { account } = row;
  const state = ctx.state();
  const more = ['', 'Address', 'Size', 'Research', 'Opportunity score']
    .map((name) => ({ name, entries: filledFields(state, 'account', account, SHOWN, name) }))
    .filter(({ entries }) => entries.length > 0);
  return h('div', { class: 'crm-panel' },
    facts([
      ['Students', studentsText(row)],
      account.lifecycle === 'Customer' ? null : ['Market rank', row.marketRank === null ? UNKNOWN : `#${row.marketRank}${account.country ? ` in ${account.country}` : ''}`],
      ['Score', scoreText(row.score)],
      ['Location', [account.city, account.country].filter(Boolean).join(', ') || UNKNOWN],
      ['Website', account.website ? externalLink(account.website, shortUrl(account.website)) : UNKNOWN],
      ['Last activity', row.lastActivity ? formatDay(row.lastActivity) : 'None']
    ]),
    account.notes ? h('p', { class: 'crm-row-text' }, account.notes) : null,
    more.length === 0 ? null : h('details', { class: 'crm-more', 'data-key': 'account-facts' },
      h('summary', { 'data-focus': 'account-facts' }, 'All details'),
      ...more.map(({ name, entries }) => h('div', {}, h('h4', {}, name || 'General'), facts(entries)))));
}

export function createAccount(ctx: CrmContext, id: string): CrmView {
  const element = h('div', { class: 'crm-view' });
  const showAll = createShowAll(() => refresh());
  const findRow = () => accountRows(ctx.state()).find((row) => row.account.id === id) ?? null;

  function refresh(): void {
    const row = findRow();
    if (!row) {
      redraw(element, backLink(), viewHeader('Account not found'), emptyNote('This account was deleted, or it was never on this device.'));
      return;
    }
    const { account } = row;
    const group = { ctx, accountId: id, related: accountRelated(ctx.state(), id), showAll };
    redraw(element,
      backLink(),
      viewHeader(account.name ?? 'Unnamed account',
        button('Log email', () => openLogEmail(ctx, id), { style: 'primary', icon: 'mail', focus: 'log-email' }),
        button('Log activity', () => addRecord(ctx, 'activity', { accountId: id, type: 'Call' }, 'Log activity'), { icon: 'plus', focus: 'log-activity' }),
        button('Edit', () => editRecord(ctx, 'account', id), { icon: 'pencil', focus: 'edit-account', name: 'Edit account' })),
      h('p', { class: 'crm-inline crm-account-badges' },
        account.lifecycle ? badge(account.lifecycle, account.lifecycle === 'Customer' ? 'good' : 'neutral') : null,
        account.type ? badge(account.type) : null),
      keyFacts(ctx, row),
      h('div', { class: 'crm-columns' },
        h('div', { class: 'crm-stack' }, taskGroup(group), opportunityGroup(group), contactGroup(group), historyGroup(group), closedTaskGroup(group)),
        h('div', { class: 'crm-stack' }, technologyGroup(group), draftGroup(group), referenceGroup(group), researchGroup(group))));
  }

  refresh();
  return { element, title: () => findRow()?.account.name ?? 'Account not found', refresh };
}
