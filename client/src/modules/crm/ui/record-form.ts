// The one form for every kind of CRM record, drawn from the schema.
import { h } from '../../dom.js';
import type { FieldInput } from '../api.ts';
import { accountLabel, findRecord } from '../queries.ts';
import { entityDef, fieldEntries } from '../schema.ts';
import type { CrmRecord, EntityKind, FieldDef } from '../schema.ts';
import { emptyFields } from '../values.ts';
import type { CrmContext } from './context.ts';
import { button } from './elements.ts';
import { createField, fillSelect, refOptions } from './form-fields.ts';
import type { FormField } from './form-fields.ts';
import { openModal } from './modal.ts';

interface FormOptions<K extends EntityKind> {
  readonly title?: string;
  // An existing record to edit; without one the form creates a record.
  readonly id?: string;
  // Starting values of a new record. A given account can't be changed in the form.
  readonly defaults?: FieldInput<K>;
  readonly only?: readonly string[];
  readonly onSaved?: (record: CrmRecord<K>) => void;
  // Shows a Delete button; resolves to true once the record is gone.
  readonly onDelete?: () => Promise<boolean>;
}

const textOf = (value: unknown): string => (value === null || value === undefined ? '' : String(value));
let lastForm = 0;

function groupSections(fields: readonly FormField[], defs: ReadonlyMap<string, FieldDef>): HTMLElement[] {
  const sectionOf = (field: FormField) => defs.get(field.key)?.section ?? '';
  const grid = (name: string) => h('div', { class: 'crm-form-grid' }, ...fields.filter((field) => sectionOf(field) === name).map((field) => field.element));
  const named = [...new Set(fields.map(sectionOf))].filter((name) => name !== '');
  return [
    grid(''),
    ...named.map((name, index) => h('details', { class: 'crm-form-section', open: index === 0 ? '' : null }, h('summary', {}, name), grid(name)))
  ];
}

export function openRecordForm<K extends EntityKind>(ctx: CrmContext, kind: K, options: FormOptions<K> = {}): void {
  const { id, only, onSaved, onDelete } = options;
  const { crm } = ctx;
  const state = ctx.state();
  const def = entityDef(kind);
  const existing = id === undefined ? null : findRecord(state, kind, id);
  if (id !== undefined && !existing) {
    ctx.notify(`That ${def.label.toLowerCase()} no longer exists.`);
    return;
  }
  const defaults: Readonly<Record<string, unknown>> = options.defaults ?? {};
  const start: Readonly<Record<string, unknown>> = existing ? { ...existing } : { ...emptyFields(kind), ...defaults };
  const fixedAccount = !existing && defaults.accountId ? findRecord(state, 'account', textOf(defaults.accountId)) : null;
  const formId = `crm-form-${lastForm += 1}`;

  const entries = fieldEntries(kind).filter(([key]) => (only ? only.includes(key) : !(key === 'accountId' && fixedAccount)));
  const defs = new Map(entries);
  const fields = entries.map(([key, fieldDef]) => createField(kind, key, fieldDef, {
    id: `${formId}-${key}`, value: textOf(start[key]), state, accountId: textOf(start.accountId) || null
  }));
  // Read back from the control, which may have normalised the value.
  const initial = new Map(fields.map((field) => [field.key, field.control.value]));
  const changedValues = () => Object.fromEntries(fields.filter((field) => field.control.value !== initial.get(field.key)).map((field) => [field.key, field.control.value]));

  const formError = h('p', { class: 'crm-form-error', role: 'alert', hidden: '' });
  const title = options.title ?? `${existing ? 'Edit' : 'Add'} ${def.label.toLowerCase()}`;

  function showError(message: string, key?: string): void {
    const field = fields.find((candidate) => candidate.key === key);
    formError.hidden = field !== undefined;
    formError.textContent = field ? '' : message;
    if (!field) return;
    field.showError(message);
    field.element.closest('details')?.setAttribute('open', '');
    field.control.focus();
  }

  function save(): void {
    formError.hidden = true;
    for (const field of fields) field.showError(null);
    for (const field of fields) {
      const problem = field.inputError();
      if (problem) return showError(problem, field.key);
    }
    // An edit sends only what was changed here, so it can't undo a change made elsewhere meanwhile.
    const input = (existing ? changedValues() : { ...defaults, ...Object.fromEntries(fields.map((field) => [field.key, field.control.value])) }) as FieldInput<K>;
    const result = existing ? crm.update(kind, existing.id, input) : crm.create(kind, input);
    if (!result.ok) return showError(result.error.message, result.error.field);
    modal.close();
    ctx.notify(`${def.label} ${existing ? 'saved' : 'added'}.`);
    onSaved?.(result.value);
  }

  const remove = async () => {
    if (await onDelete?.()) modal.close();
  };

  const form = h('form', { class: 'crm-form', novalidate: '', onSubmit: (event: Event) => { event.preventDefault(); save(); } },
    fixedAccount ? h('p', { class: 'crm-form-context' }, `For ${accountLabel(fixedAccount)}`) : null,
    formError,
    ...groupSections(fields, defs),
    h('div', { class: 'form-actions crm-form-actions' },
      onDelete ? button('Delete', remove, { style: 'quiet', icon: 'trash-2' }) : null,
      h('span', { class: 'tt-spacer' }),
      button('Cancel', () => modal.element.querySelector<HTMLElement>('.modal-header-row button')?.click()),
      h('button', { type: 'submit', class: 'crm-btn crm-btn-primary' }, existing ? 'Save' : `Add ${def.label.toLowerCase()}`)));

  const accountField = fields.find((field) => field.key === 'accountId');
  accountField?.control.addEventListener('change', () => {
    for (const field of fields) {
      const fieldDef = defs.get(field.key);
      if (field === accountField || fieldDef?.type !== 'ref') continue;
      const choices = refOptions(ctx.state(), fieldDef.ref, accountField.control.value || null);
      const kept = choices.some(([value]) => value === field.control.value) ? field.control.value : '';
      fillSelect(field.control as HTMLSelectElement, choices, 'Not set', kept);
    }
  });

  const modal = openModal({
    title,
    content: form,
    hasUnsavedInput: () => Object.keys(changedValues()).length > 0,
    initialFocus: '.crm-field input, .crm-field select, .crm-field textarea'
  });
}
