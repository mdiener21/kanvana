// Shows what a workbook or backup would change before anything is saved.
import type { Result } from '../../../core/module-contracts.ts';
import { h } from '../../dom.js';
import { generateUUID } from '../../utils.js';
import type { ImportBundle, ImportPlan } from '../api.ts';
import { readBackup } from '../backup.ts';
import { ENTITY_KINDS, entityDef } from '../schema.ts';
import { readCrmWorkbook } from '../workbook.ts';
import type { CrmContext } from './context.ts';
import { button } from './elements.ts';
import { countOf, formatNumber } from './format.ts';
import { openModal } from './modal.ts';

export type ImportSource = 'workbook' | 'backup';
type ReadFile = Result<{ bundle: ImportBundle; warnings: readonly string[] }>;

const SOURCES: Readonly<Record<ImportSource, { title: string; accept: string }>> = {
  workbook: { title: 'Import workbook', accept: '.xlsx' },
  backup: { title: 'Restore backup', accept: '.json,application/json' }
};

async function readFile(source: ImportSource, file: Blob): Promise<ReadFile> {
  if (source === 'workbook') return readCrmWorkbook(await file.arrayBuffer(), generateUUID);
  const read = readBackup(await file.text());
  if (!read.ok) return read;
  const { dropped } = read.value;
  return { ok: true, value: { bundle: read.value, warnings: dropped === 0 ? [] : [`${countOf(dropped, 'record')} in the file could not be read and will be left out.`] } };
}

function countsTable({ counts }: ImportPlan): HTMLElement {
  const kinds = ENTITY_KINDS.filter((kind) => counts[kind].added + counts[kind].changed + counts[kind].same > 0);
  return h('table', { class: 'crm-table' },
    h('thead', {}, h('tr', {}, ...['Records', 'New', 'Changed', 'Unchanged'].map((label, index) => h('th', { scope: 'col', class: index > 0 ? 'crm-num' : null }, label)))),
    h('tbody', {}, ...kinds.map((kind) => h('tr', {}, h('th', { scope: 'row' }, entityDef(kind).plural),
      ...[counts[kind].added, counts[kind].changed, counts[kind].same].map((count) => h('td', { class: 'crm-num' }, formatNumber(count)))))));
}

const choice = (value: string, label: string, hint: string, checked: boolean): HTMLElement => h('label', { class: 'crm-check' },
  h('input', { type: 'radio', name: 'crm-import-mode', value, checked: checked ? '' : null }),
  h('span', {}, label, h('small', { class: 'crm-muted' }, hint)));

// Exported for the tests, which can't drive the browser's file picker.
export async function openImport(ctx: CrmContext, source: ImportSource, file: Blob): Promise<void> {
  const body = h('div', { class: 'crm-form' }, h('p', { role: 'status' }, 'Reading the file…'));
  const modal = openModal({ title: SOURCES[source].title, content: body });

  const actions = (...buttons: HTMLElement[]) => h('div', { class: 'form-actions crm-form-actions' }, h('span', { class: 'tt-spacer' }), ...buttons);
  function finish(text: string, isError = false): void {
    const close = button(isError ? 'Close' : 'Done', () => modal.close(), { style: 'primary' });
    body.replaceChildren(h('p', { role: isError ? 'alert' : 'status', class: isError ? 'crm-form-error' : '' }, text), actions(close));
    close.focus();
  }

  const read = await readFile(source, file).catch((err: unknown): ReadFile => {
    console.error('[Kanvana] CRM import could not read the file', err);
    return { ok: false, error: { code: 'INVALID_INPUT', message: 'The file could not be read.' } };
  });
  if (!modal.element.isConnected) return;
  if (!read.ok) return finish(read.error.message, true);
  const { bundle, warnings } = read.value;
  const planned = ctx.crm.planImport(bundle);
  if (!planned.ok) return finish(planned.error.message, true);

  const sum = (key: 'added' | 'changed') => ENTITY_KINDS.reduce((total, kind) => total + planned.value.counts[kind][key], 0);
  const added = sum('added');
  const changed = sum('changed');

  function apply(): void {
    const overwrite = (body.querySelector('input[name="crm-import-mode"]:checked') as HTMLInputElement | null)?.value === 'overwrite';
    // Planned again, because another tab may have changed the data while the preview was open.
    const plan = ctx.crm.planImport(bundle);
    const result = plan.ok ? ctx.crm.applyImport(plan.value, { overwrite }) : plan;
    if (!result.ok) return finish(result.error.message, true);
    finish(`${countOf(result.value.added, 'record')} added, ${countOf(result.value.updated, 'record')} overwritten.`);
  }

  if (added + changed === 0 && !bundle.settings) return finish(warnings[0] ?? 'Everything in this file is already in the CRM. Nothing to import.');
  const replaced = [changed > 0 ? `the differing fields of ${countOf(changed, 'record')}` : '', bundle.settings ? 'your CRM settings' : ''].filter(Boolean).join(' and ');
  const overwriteHint = replaced ? `Replaces ${replaced} with the file’s values.` : 'No record differs at the moment.';
  const go = button('Import', apply, { style: 'primary' });
  body.replaceChildren(
    h('p', {}, added + changed === 0 ? 'The records in this file are already in the CRM. Its settings can still be taken over.' : 'Nothing has been saved yet. This is what the file holds compared with your CRM.'),
    countsTable(planned.value),
    ...(warnings.length === 0 ? [] : [h('details', { class: 'crm-warning', open: warnings.length <= 5 ? '' : null },
      h('summary', {}, countOf(warnings.length, 'thing to check', 'things to check')),
      h('ul', {}, ...warnings.map((warning) => h('li', {}, warning))))]),
    h('fieldset', { class: 'crm-choices' }, h('legend', {}, 'What should be imported?'),
      choice('add', 'Add new records only', 'Records you already have stay as they are.', true),
      choice('overwrite', 'Also overwrite records that differ', overwriteHint, false)),
    actions(button('Cancel', () => modal.close()), go));
  go.focus();
}

export function chooseImport(ctx: CrmContext, source: ImportSource): void {
  const input = h('input', { type: 'file', accept: SOURCES[source].accept }) as HTMLInputElement;
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    if (file) void openImport(ctx, source, file);
  });
  input.click();
}
