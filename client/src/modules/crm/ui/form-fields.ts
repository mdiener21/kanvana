// Draws one labelled control for a field of the CRM schema.
import { h } from '../../dom.js';
import { accountLabel, recordTitle, recordsOf, findRecord } from '../queries.ts';
import { SCORE_FIELDS } from '../schema.ts';
import type { CrmState, EntityKind, FieldDef, ScoreField } from '../schema.ts';
import { formatDay } from './format.ts';

export type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
export interface FormField {
  readonly key: string;
  readonly element: HTMLElement;
  readonly control: Control;
  // What the control cannot express as a value, e.g. letters in a number field.
  inputError(): string | null;
  showError(message: string | null): void;
}

interface FieldOptions {
  readonly id: string;
  readonly value: string;
  readonly state: CrmState;
  readonly accountId: string | null;
}

// Free text that is compared or repeated, so earlier values are offered.
const SUGGESTED = new Set(['account.country', 'account.region', 'account.control', 'task.type', 'task.owner', 'opportunity.owner', 'opportunity.competitor', 'technology.category', 'research.field', 'reference.product']);
const INPUT_TYPES = { text: 'text', url: 'url', email: 'email', date: 'date', number: 'number' } as const;

const option = (value: string, label: string) => h('option', { value }, label);

export function fillSelect(select: HTMLSelectElement, options: readonly (readonly [value: string, label: string])[], emptyLabel: string | null, value: string): void {
  const missing = value !== '' && !options.some(([candidate]) => candidate === value);
  select.replaceChildren(
    ...(emptyLabel === null ? [] : [option('', emptyLabel)]),
    ...options.map(([candidate, label]) => option(candidate, label)),
    ...(missing ? [option(value, 'No longer exists')] : []));
  select.value = value;
}

const withAccount = (kind: EntityKind, record: object): string | null => (kind === 'account' ? null : (record as { accountId: string | null }).accountId);

// Two opportunities of one account can share a stage, so their dates tell them apart.
function refLabel(state: CrmState, kind: EntityKind, record: ReturnType<typeof recordsOf>[number], twins: boolean): string {
  if (kind === 'account') {
    const account = findRecord(state, 'account', record.id);
    return account ? accountLabel(account) : '';
  }
  return recordTitle(state, kind, record) + (twins ? ` (${formatDay(record.createdAt.slice(0, 10))})` : '');
}

export function refOptions(state: CrmState, kind: EntityKind, accountId: string | null): (readonly [string, string])[] {
  const records = recordsOf(state, kind).filter((record) => kind === 'account' || withAccount(kind, record) === accountId);
  const titles = records.map((record) => refLabel(state, kind, record, false));
  return records
    .map((record, index): readonly [string, string] => [record.id, refLabel(state, kind, record, kind !== 'account' && titles.indexOf(titles[index] ?? '') !== titles.lastIndexOf(titles[index] ?? ''))])
    .sort(([, a], [, b]) => a.localeCompare(b));
}

function createControl(def: FieldDef, { id, value, state, accountId }: FieldOptions): Control {
  if (def.type === 'enum' || def.type === 'ref') {
    const select = h('select', { id, class: 'tt-select' }) as HTMLSelectElement;
    const options = def.type === 'enum' ? def.options.map((text) => [text, text] as const) : refOptions(state, def.ref, accountId);
    const emptyLabel = def.type === 'ref' && def.required ? `Choose ${def.label.toLowerCase()}` : def.required ? null : 'Not set';
    fillSelect(select, options, emptyLabel, value);
    return select;
  }
  if (def.type === 'longtext') {
    const area = h('textarea', { id, class: 'tt-input', rows: '4' }) as HTMLTextAreaElement;
    area.value = value;
    return area;
  }
  const input = h('input', { id, class: 'tt-input', type: INPUT_TYPES[def.type], autocomplete: 'off' }) as HTMLInputElement;
  if (def.type === 'number') {
    input.min = '0';
    input.step = def.integer ? '1' : 'any';
    input.inputMode = def.integer ? 'numeric' : 'decimal';
  }
  input.value = value;
  return input;
}

function suggestions(kind: EntityKind, key: string, state: CrmState, listId: string): HTMLElement | null {
  if (!SUGGESTED.has(`${kind}.${key}`)) return null;
  const values = recordsOf(state, kind).map((record) => (record as unknown as Record<string, unknown>)[key]);
  const known = [...new Set(values.filter((value): value is string => typeof value === 'string'))].sort((a, b) => a.localeCompare(b));
  return known.length === 0 ? null : h('datalist', { id: listId }, ...known.map((value) => h('option', { value })));
}

function unitOf(key: string, def: FieldDef, state: CrmState): string | null {
  if (def.type !== 'number') return null;
  if (SCORE_FIELDS.includes(key as ScoreField)) return `of ${state.settings.scoreMax[key as ScoreField]}`;
  return def.unit ?? null;
}

export function createField(kind: EntityKind, key: string, def: FieldDef, options: FieldOptions): FormField {
  const { id, state } = options;
  const control = createControl(def, options);
  const list = suggestions(kind, key, state, `${id}-list`);
  if (list) control.setAttribute('list', `${id}-list`);
  if (def.required) control.setAttribute('aria-required', 'true');
  const unit = unitOf(key, def, state);
  const error = h('p', { id: `${id}-error`, class: 'crm-field-error', hidden: '' });
  if (unit) control.setAttribute('aria-describedby', `${id}-unit`);
  const element = h('div', { class: `crm-field${def.type === 'longtext' ? ' crm-field-wide' : ''}`, 'data-field': key },
    h('label', { for: id }, def.label, def.required ? h('span', { class: 'crm-required' }, ' (required)') : null),
    unit ? h('div', { class: 'crm-field-unit' }, control, h('span', { id: `${id}-unit` }, unit)) : control,
    list, error);

  return {
    key,
    element,
    control,
    inputError: () => (control.validity?.badInput ? `${def.label} must be a ${def.type === 'date' ? 'full date' : 'number'}.` : null),
    showError(message) {
      error.hidden = message === null;
      error.textContent = message ?? '';
      control.toggleAttribute('aria-invalid', false);
      if (message !== null) control.setAttribute('aria-invalid', 'true');
      control.setAttribute('aria-describedby', [unit ? `${id}-unit` : '', message === null ? '' : `${id}-error`].join(' ').trim());
    }
  };
}
