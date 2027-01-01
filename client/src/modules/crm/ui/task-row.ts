import { h } from '../../dom.js';
import { isOpenTask } from '../queries.ts';
import type { CrmRecord } from '../schema.ts';
import type { CrmContext } from './context.ts';
import { accountLink, badge, button, iconButton } from './elements.ts';
import { formatDay, formatDue } from './format.ts';
import { completeTask, deleteRecord, editRecord, reopenTask, setDueDate } from './record-actions.ts';

export function taskRow(ctx: CrmContext, task: CrmRecord<'task'>, { showAccount = true, deletable = false } = {}): HTMLElement {
  const today = ctx.crm.today();
  const open = isOpenTask(task);
  const overdue = open && task.dueDate !== null && task.dueDate < today;
  const when = open ? formatDue(task.dueDate, today) : `${task.status}${task.completedOn ? ` ${formatDay(task.completedOn)}` : ''}`;
  return h('li', { class: 'crm-row', 'data-task': task.id },
    h('div', { class: 'crm-row-main' },
      h('p', { class: 'crm-row-title' }, task.title,
        open && task.priority === 'High' ? badge('High priority', 'warn') : null,
        task.status === 'In progress' ? badge('In progress') : null),
      h('p', { class: 'crm-row-meta' },
        showAccount ? accountLink(ctx.state(), task.accountId, `task-account-${task.id}`) : null,
        h('span', { class: overdue ? 'crm-overdue' : '' }, when),
        task.owner ? h('span', {}, task.owner) : null),
      task.notes ? h('p', { class: 'crm-row-text' }, task.notes) : null),
    h('div', { class: 'crm-row-actions' },
      open
        ? button('Done', () => completeTask(ctx, task), { icon: 'check', focus: `done:${task.id}`, name: `Done: ${task.title}` })
        : button('Reopen', () => reopenTask(ctx, task.id), { focus: `done:${task.id}`, name: `Reopen: ${task.title}` }),
      open ? button(task.dueDate ? 'Change date' : 'Set date', () => setDueDate(ctx, task.id), { icon: 'calendar-days', focus: `date:${task.id}`, name: `${task.dueDate ? 'Change date' : 'Set date'}: ${task.title}` }) : null,
      iconButton('pencil', `Edit task ${task.title}`, `edit:${task.id}`, () => editRecord(ctx, 'task', task.id)),
      deletable ? iconButton('trash-2', `Delete task ${task.title}`, `delete:${task.id}`, () => void deleteRecord(ctx, 'task', task.id)) : null));
}
