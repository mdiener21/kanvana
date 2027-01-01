import { h } from '../../dom.js';
import { addDays, isOpenTask, openTasks, recordsOf } from '../queries.ts';
import type { CrmContext, CrmView } from './context.ts';
import { button, createShowAll, emptyNote, section, shortList, viewHeader } from './elements.ts';
import { redraw } from './focus.ts';
import { addRecord } from './record-actions.ts';
import { taskRow } from './task-row.ts';

const SHORT_LIST = 25;

export function createTasks(ctx: CrmContext): CrmView {
  const element = h('div', { class: 'crm-view' });
  const showAll = createShowAll(() => refresh());

  function refresh(): void {
    const state = ctx.state();
    const today = ctx.crm.today();
    const horizon = addDays(today, 7);
    const open = openTasks(state);
    const closed = recordsOf(state, 'task').filter((task) => !isOpenTask(task))
      .sort((a, b) => (b.completedOn ?? '').localeCompare(a.completedOn ?? '') || b.updatedAt.localeCompare(a.updatedAt));
    const group = (title: string, tasks: typeof open) => (tasks.length === 0 ? null
      : section(title, { count: tasks.length }, shortList(title, tasks, SHORT_LIST, showAll, (task) => taskRow(ctx, task))));
    const groups = [
      group('Overdue', open.filter((task) => task.dueDate !== null && task.dueDate < today)),
      group('Next 7 days', open.filter((task) => task.dueDate !== null && task.dueDate >= today && task.dueDate <= horizon)),
      group('Later', open.filter((task) => task.dueDate !== null && task.dueDate > horizon)),
      group('No date', open.filter((task) => task.dueDate === null))
    ].filter((entry) => entry !== null);
    const showDone = showAll.has('closed');
    redraw(element,
      viewHeader('Tasks', button('Add task', () => addRecord(ctx, 'task'), { style: 'primary', icon: 'plus', focus: 'add:task' })),
      h('div', { class: 'crm-stack' },
        ...(groups.length > 0 ? groups : [emptyNote('No open tasks.')]),
        showDone ? group('Done and cancelled', closed) : null,
        closed.length === 0 ? null : h('p', {}, button(showDone ? 'Hide done tasks' : `Show ${closed.length} done or cancelled`, () => showAll.toggle('closed'), { style: 'quiet', focus: 'toggle:closed' }))));
  }

  refresh();
  return { element, title: () => 'Tasks', refresh };
}
