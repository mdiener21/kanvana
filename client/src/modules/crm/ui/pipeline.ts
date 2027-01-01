import { h } from '../../dom.js';
import { pipeline } from '../queries.ts';
import type { PipelineItem, PipelineStage } from '../queries.ts';
import type { StageGroup } from '../schema.ts';
import type { CrmContext, CrmView } from './context.ts';
import { accountLink, button, emptyNote, iconButton, viewHeader } from './elements.ts';
import { redraw } from './focus.ts';
import { countOf, formatSum } from './format.ts';
import { nextActionButton, nextActionText, stageSelect, unconfirmedStage } from './opportunity-parts.ts';
import { addRecord, editRecord } from './record-actions.ts';

const COMPACT_GROUPS: readonly StageGroup[] = ['Not started', 'Nurture', 'Won', 'Lost'];

const revenue = (items: readonly PipelineItem[]) => formatSum(items.map((item) => item.opportunity.arr));
const revenueText = (item: PipelineItem) => (item.opportunity.arr === null ? 'Revenue unknown' : `${revenue([item])} per year`);

const heading = (ctx: CrmContext, { opportunity }: PipelineItem): HTMLElement => h('div', { class: 'crm-card-head' },
  h('p', { class: 'crm-row-title' }, accountLink(ctx.state(), opportunity.accountId, `opportunity-account-${opportunity.id}`)),
  iconButton('pencil', 'Edit opportunity', `edit:${opportunity.id}`, () => editRecord(ctx, 'opportunity', opportunity.id)));

const card = (ctx: CrmContext, item: PipelineItem): HTMLElement => h('li', { class: 'crm-card', 'data-opportunity': item.opportunity.id },
  heading(ctx, item),
  h('p', { class: 'crm-card-value' }, revenueText(item)),
  nextActionText(ctx, item.nextAction),
  nextActionButton(ctx, item.opportunity, item.nextAction),
  unconfirmedStage(ctx, item.opportunity),
  stageSelect(ctx, item.opportunity));

const column = (ctx: CrmContext, { stage, items }: PipelineStage): HTMLElement => h('section', { class: `crm-column${items.length === 0 ? ' is-empty' : ''}` },
  h('header', {}, h('h3', {}, stage, h('span', { class: 'crm-count' }, ` ${items.length}`)), items.length === 0 ? null : h('p', { class: 'crm-muted' }, revenue(items))),
  items.length === 0 ? null : h('ul', { class: 'crm-list' }, ...items.map((item) => card(ctx, item))));

const compactRow = (ctx: CrmContext, item: PipelineItem, group: StageGroup): HTMLElement => h('li', { class: 'crm-row', 'data-opportunity': item.opportunity.id },
  h('div', { class: 'crm-row-main' },
    h('p', { class: 'crm-row-title' }, accountLink(ctx.state(), item.opportunity.accountId, `opportunity-account-${item.opportunity.id}`)),
    h('p', { class: 'crm-row-meta' }, h('span', {}, revenueText(item)),
      group === 'Lost' && item.opportunity.lossReason ? h('span', {}, item.opportunity.lossReason) : null),
    item.nextAction ? nextActionText(ctx, item.nextAction) : null,
    unconfirmedStage(ctx, item.opportunity)),
  h('div', { class: 'crm-row-actions' },
    stageSelect(ctx, item.opportunity),
    iconButton('pencil', 'Edit opportunity', `edit:${item.opportunity.id}`, () => editRecord(ctx, 'opportunity', item.opportunity.id))));

function compactGroup(ctx: CrmContext, group: StageGroup, stages: readonly PipelineStage[], open: boolean): HTMLElement {
  // Furthest along first: those are the next to contact.
  const items = stages.filter((stage) => stage.group === group).reverse().flatMap((stage) => stage.items);
  return h('details', { class: 'crm-group', 'data-key': group, open: open && items.length > 0 ? '' : null },
    h('summary', {}, h('h3', {}, group), h('span', { class: 'crm-muted' }, items.length === 0 ? 'None' : `${countOf(items.length, 'opportunity', 'opportunities')} · ${revenue(items)}`)),
    items.length === 0 ? emptyNote('No opportunities here.') : h('ul', { class: 'crm-list' }, ...items.map((item) => compactRow(ctx, item, group))));
}

export function createPipeline(ctx: CrmContext): CrmView {
  const element = h('div', { class: 'crm-view' });

  function refresh(): void {
    const stages = pipeline(ctx.state());
    const active = stages.filter((stage) => stage.group === 'Active');
    const hasActive = active.some((stage) => stage.items.length > 0);
    redraw(element,
      viewHeader('Pipeline', button('Add opportunity', () => addRecord(ctx, 'opportunity'), { style: 'primary', icon: 'plus', focus: 'add:opportunity' })),
      hasActive
        ? h('div', { class: 'crm-board', 'data-scroll': 'board', tabindex: '0', role: 'region', 'aria-label': 'Active opportunities by stage' }, ...active.map((stage) => column(ctx, stage)))
        : emptyNote('No active opportunities. Move one to Contacted or later to see it here.'),
      h('div', { class: 'crm-groups' }, ...COMPACT_GROUPS.map((group) => compactGroup(ctx, group, stages, !hasActive && group === 'Not started'))));
  }

  refresh();
  return { element, title: () => 'Pipeline', refresh };
}
