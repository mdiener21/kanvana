// Controls and figures of an opportunity, shared by the pipeline, the overview and the account page.
import { h } from '../../dom.js';
import { accountLabel, findRecord } from '../queries.ts';
import { STAGES } from '../schema.ts';
import type { CrmRecord, Stage } from '../schema.ts';
import type { CrmContext } from './context.ts';
import { badge, button } from './elements.ts';
import { formatDue } from './format.ts';
import { addRecord, setDueDate } from './record-actions.ts';

type Opportunity = CrmRecord<'opportunity'>;

const nameOf = (ctx: CrmContext, opportunity: Opportunity): string => {
  const account = findRecord(ctx.state(), 'account', opportunity.accountId);
  return account ? accountLabel(account) : 'unknown account';
};

export function stageSelect(ctx: CrmContext, opportunity: Opportunity): HTMLElement {
  const name = nameOf(ctx, opportunity);
  const select = h('select', {
    class: 'tt-select crm-stage-select', 'aria-label': `Stage of ${name}`, 'data-focus': `stage:${opportunity.id}`,
    onChange: () => {
      const result = ctx.crm.moveOpportunity(opportunity.id, select.value as Stage);
      ctx.notify(result.ok ? `${name} moved to ${result.value.stage}.` : result.error.message);
    }
  }, ...STAGES.map((stage) => h('option', { value: stage }, stage))) as HTMLSelectElement;
  select.value = opportunity.stage ?? 'Identified';
  return select;
}

// Stages guessed during the import stay marked until someone confirms or changes them.
export function unconfirmedStage(ctx: CrmContext, opportunity: Opportunity): HTMLElement | null {
  if (opportunity.stageConfirmed !== 'No') return null;
  return h('div', { class: 'crm-inline' }, badge('Stage not confirmed', 'warn'),
    button('Confirm', () => {
      const result = ctx.crm.moveOpportunity(opportunity.id, opportunity.stage ?? 'Identified');
      ctx.notify(result.ok ? 'Stage confirmed.' : result.error.message);
    }, { style: 'quiet', focus: `confirm-stage:${opportunity.id}`, name: `Confirm the stage of ${nameOf(ctx, opportunity)}` }));
}

export function nextActionText(ctx: CrmContext, task: CrmRecord<'task'> | null): HTMLElement {
  if (!task) return h('p', { class: 'crm-next' }, badge('No next action', 'warn'));
  const today = ctx.crm.today();
  const late = task.dueDate !== null && task.dueDate < today;
  return h('p', { class: 'crm-next' }, `${task.title} · `,
    task.dueDate ? h('span', { class: late ? 'crm-overdue' : '' }, formatDue(task.dueDate, today)) : badge('No date', 'warn'));
}

export function nextActionButton(ctx: CrmContext, opportunity: Opportunity, task: CrmRecord<'task'> | null): HTMLElement | null {
  if (task?.dueDate) return null;
  const name = nameOf(ctx, opportunity);
  return task
    ? button('Set date', () => setDueDate(ctx, task.id), { icon: 'calendar-days', focus: `next:${opportunity.id}`, name: `Set date: ${task.title}, ${name}` })
    : button('Add next action', () => addRecord(ctx, 'task', { accountId: opportunity.accountId, opportunityId: opportunity.id }, 'Add next action'),
      { icon: 'plus', focus: `next:${opportunity.id}`, name: `Add next action for ${name}` });
}
