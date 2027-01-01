import { h } from '../../dom.js';
import { dashboard, recordsOf } from '../queries.ts';
import type { Dashboard, PipelineItem } from '../queries.ts';
import type { CrmContext, CrmView } from './context.ts';
import { accountLink, badge, button, createShowAll, emptyNote, section, shortList, viewHeader } from './elements.ts';
import type { ShowAll } from './elements.ts';
import { redraw } from './focus.ts';
import { NONE, formatMoney, formatNumber, formatPercent, formatSum, missingNote } from './format.ts';
import { chooseImport } from './import-dialog.ts';
import { nextActionButton, nextActionText } from './opportunity-parts.ts';
import { addAccount, addRecord } from './record-actions.ts';
import { taskRow } from './task-row.ts';

const SHORT_LIST = 6;

const emptyState = (ctx: CrmContext): HTMLElement => h('div', { class: 'crm-empty-state' },
  h('h3', {}, 'No accounts yet'),
  h('p', {}, 'Bring in your CRM workbook, restore a backup, or start with one account.'),
  h('div', { class: 'crm-actions' },
    button('Import workbook', () => chooseImport(ctx, 'workbook'), { style: 'primary', icon: 'upload', focus: 'import:workbook' }),
    button('Restore backup', () => chooseImport(ctx, 'backup'), { icon: 'archive-restore', focus: 'import:backup' }),
    button('Add account', () => addAccount(ctx), { icon: 'plus', focus: 'add:account' })),
  h('p', { class: 'crm-muted' }, 'CRM data stays on this device.'));

function opportunityRow(ctx: CrmContext, { opportunity, nextAction }: PipelineItem): HTMLElement {
  return h('li', { class: 'crm-row' },
    h('div', { class: 'crm-row-main' },
      h('p', { class: 'crm-row-title' }, accountLink(ctx.state(), opportunity.accountId, `opportunity-account-${opportunity.id}`), badge(opportunity.stage ?? NONE)),
      nextActionText(ctx, nextAction)),
    h('div', { class: 'crm-row-actions' }, nextActionButton(ctx, opportunity, nextAction)));
}

function attention(ctx: CrmContext, board: Dashboard, showAll: ShowAll): HTMLElement {
  // An undated next action is already listed with its opportunity.
  const listed = new Set(board.needsNextAction.map((item) => item.nextAction?.id));
  const undated = board.undated.filter((task) => !listed.has(task.id));
  const list = <T>(title: string, items: readonly T[], draw: (item: T) => HTMLElement) =>
    (items.length === 0 ? null : section(title, { count: items.length }, shortList(title, items, SHORT_LIST, showAll, draw)));
  const draw = (task: Dashboard['overdue'][number]) => taskRow(ctx, task);
  const groups = [
    list('Overdue', board.overdue, draw),
    list('Due in the next 7 days', board.dueSoon, draw),
    list('Active opportunities without a dated next action', board.needsNextAction, (item) => opportunityRow(ctx, item)),
    list('Tasks without a date', undated, draw)
  ].filter((group) => group !== null);
  return h('div', { class: 'crm-stack' }, ...(groups.length > 0 ? groups : [emptyNote('Nothing needs your attention in the next 7 days.')]));
}

function figure(label: string, value: string, note: string | null = null): HTMLElement {
  return h('div', { class: 'crm-figure' }, h('dt', {}, label), h('dd', {}, value, note ? h('span', { class: 'crm-figure-note' }, note) : null));
}

function figures(board: Dashboard): HTMLElement {
  const arrOf = (group: string) => board.stages.filter((stage) => stage.group === group).flatMap((stage) => stage.items).map((item) => item.opportunity.arr);
  const open = arrOf('Active');
  const won = arrOf('Won');
  const goal = board.arrGoal ? `${formatPercent(board.wonArr / board.arrGoal)} of the ${formatMoney(board.arrGoal)} goal` : missingNote(won);
  const weighted = open.some((value) => value !== null) ? formatMoney(Math.round(board.weightedArr)) : formatSum(open);
  return h('dl', { class: 'crm-figures' },
    figure('Active opportunities', formatNumber(board.activeOpportunities)),
    figure('Open revenue per year', formatSum(open), missingNote(open)),
    figure('Weighted by probability', weighted),
    figure('Won revenue per year', formatSum(won), goal),
    figure('Customers', formatNumber(board.customers)),
    figure('Prospects', formatNumber(board.prospects)));
}

const stageTable = (board: Dashboard): HTMLElement => h('table', { class: 'crm-table crm-stage-table' },
  h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Stage'), h('th', { scope: 'col', class: 'crm-num' }, 'Count'), h('th', { scope: 'col', class: 'crm-num' }, 'Revenue per year'))),
  h('tbody', {}, ...board.stages.map(({ stage, items }) => h('tr', { class: items.length === 0 ? 'crm-muted' : '' },
    h('th', { scope: 'row' }, stage),
    h('td', { class: 'crm-num' }, formatNumber(items.length)),
    h('td', { class: 'crm-num' }, formatSum(items.map((item) => item.opportunity.arr)))))));

export function createOverview(ctx: CrmContext): CrmView {
  const element = h('div', { class: 'crm-view' });
  const showAll = createShowAll(() => refresh());

  function refresh(): void {
    const state = ctx.state();
    if (recordsOf(state, 'account').length === 0) {
      redraw(element, viewHeader('Overview'), emptyState(ctx));
      return;
    }
    const board = dashboard(state, ctx.crm.today());
    redraw(element,
      viewHeader('Overview', button('Add task', () => addRecord(ctx, 'task'), { icon: 'plus', focus: 'add:task' })),
      h('div', { class: 'crm-columns' },
        attention(ctx, board, showAll),
        h('div', { class: 'crm-stack' },
          section('Figures', {}, figures(board)),
          section('Pipeline by stage', {}, stageTable(board)))));
  }

  refresh();
  return { element, title: () => 'Overview', refresh };
}
