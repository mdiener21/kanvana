// What a click on a record does, shared by every view that shows it.
import { alertDialog } from '../../dialog.js';
import type { FieldInput } from '../api.ts';
import { findRecord, recordTitle } from '../queries.ts';
import { entityDef } from '../schema.ts';
import type { CrmRecord, EntityKind } from '../schema.ts';
import type { CrmContext } from './context.ts';
import { rememberFocus } from './focus.ts';
import { formatDay } from './format.ts';
import { confirmAction } from './modal.ts';
import { openRecordForm } from './record-form.ts';

const DATED_TODAY: Partial<Record<EntityKind, string>> = { activity: 'date', meeting: 'date', emailDraft: 'createdOn' };

export async function deleteRecord(ctx: CrmContext, kind: EntityKind, id: string): Promise<boolean> {
  const state = ctx.state();
  const record = findRecord(state, kind, id);
  const label = entityDef(kind).label;
  if (!record) return true;
  const restoreFocus = rememberFocus();
  const title = recordTitle(state, kind, record);
  const confirmed = await confirmAction({ title: `Delete ${label.toLowerCase()}?`, message: `“${title.length > 120 ? `${title.slice(0, 120)}…` : title}” will be deleted. This can't be undone.`, confirmText: 'Delete' });
  if (!confirmed) return false;
  const result = ctx.crm.remove(kind, id);
  if (!result.ok) await alertDialog({ title: 'Not deleted', message: result.error.message });
  else ctx.notify(`${label} deleted.`);
  restoreFocus();
  return result.ok;
}

export function editRecord(ctx: CrmContext, kind: EntityKind, id: string): void {
  openRecordForm(ctx, kind, {
    id,
    onDelete: async () => {
      const deleted = await deleteRecord(ctx, kind, id);
      if (deleted && kind === 'account') ctx.go({ view: 'accounts' });
      return deleted;
    }
  });
}

export function addRecord<K extends EntityKind>(ctx: CrmContext, kind: K, defaults: FieldInput<K> = {}, title?: string): void {
  const dated = DATED_TODAY[kind];
  openRecordForm(ctx, kind, { defaults: { ...(dated ? { [dated]: ctx.crm.today() } : {}), ...defaults }, ...(title ? { title } : {}) });
}

export function addAccount(ctx: CrmContext): void {
  openRecordForm(ctx, 'account', { onSaved: (account) => ctx.go({ view: 'account', id: account.id }) });
}

export const setDueDate = (ctx: CrmContext, id: string): void => openRecordForm(ctx, 'task', { id, title: 'When is this due?', only: ['dueDate'] });

export function completeTask(ctx: CrmContext, task: CrmRecord<'task'>): void {
  const result = ctx.crm.completeTask(task.id);
  if (!result.ok) return ctx.notify(result.error.message);
  ctx.notify(`Done: ${task.title}`, {
    label: 'Undo',
    run: () => { ctx.crm.update('task', task.id, { status: task.status, completedOn: task.completedOn }); }
  });
}

export function reopenTask(ctx: CrmContext, id: string): void {
  const result = ctx.crm.update('task', id, { status: 'Open', completedOn: null });
  ctx.notify(result.ok ? `Open again, due ${formatDay(result.value.dueDate)}.` : result.error.message);
}
