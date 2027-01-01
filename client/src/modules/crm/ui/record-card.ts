// A record in a list: what matters in view, its other filled fields behind "More".
import { h } from '../../dom.js';
import { findRecord, recordTitle } from '../queries.ts';
import { SCORE_FIELDS, entityDef, fieldEntries } from '../schema.ts';
import type { CrmRecord, CrmState, EntityKind, FieldDef, ScoreField } from '../schema.ts';
import type { CrmContext } from './context.ts';
import { externalLink, facts, iconButton } from './elements.ts';
import type { Child } from './elements.ts';
import { formatDay, formatMoney, formatNumber } from './format.ts';
import { deleteRecord, editRecord } from './record-actions.ts';

export const shortUrl = (url: string): string => url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');

function fieldValue(state: CrmState, key: string, def: FieldDef, value: string | number): Child {
  if (def.type === 'url') return externalLink(String(value), shortUrl(String(value)));
  if (def.type === 'date') return formatDay(String(value));
  if (def.type === 'ref') {
    const target = findRecord(state, def.ref, String(value));
    return target ? recordTitle(state, def.ref, target) : 'No longer exists';
  }
  if (def.type !== 'number' || typeof value !== 'number') return String(value);
  if (def.unit === 'EUR') return formatMoney(value);
  if (SCORE_FIELDS.includes(key as ScoreField)) return `${formatNumber(value)} of ${formatNumber(state.settings.scoreMax[key as ScoreField])}`;
  // A year is not a quantity, so it gets no thousands separator.
  return key === 'founded' ? String(value) : `${formatNumber(value)}${def.unit ? ` ${def.unit}` : ''}`;
}

export function filledFields(state: CrmState, kind: EntityKind, record: CrmRecord, shown: readonly string[], section?: string): (readonly [string, Child])[] {
  const values = record as unknown as Readonly<Record<string, string | number | null>>;
  return fieldEntries(kind).flatMap(([key, def]) => {
    const value = values[key] ?? null;
    if (value === null || key === 'accountId' || shown.includes(key) || (section !== undefined && (def.section ?? '') !== section)) return [];
    return [[def.label, fieldValue(state, key, def, value)] as const];
  });
}

interface CardContent {
  readonly title: Child;
  readonly badges?: readonly (HTMLElement | null)[];
  readonly meta?: readonly Child[];
  readonly text?: string | null;
  readonly actions?: readonly Child[];
  // Field keys already in view.
  readonly shown: readonly string[];
}

export function recordCard(ctx: CrmContext, kind: EntityKind, record: CrmRecord, { title, badges = [], meta = [], text = null, actions = [], shown }: CardContent): HTMLElement {
  const more = filledFields(ctx.state(), kind, record, shown);
  const name = `${entityDef(kind).label.toLowerCase()} ${recordTitle(ctx.state(), kind, record).slice(0, 80)}`;
  return h('li', { class: `crm-row${actions.some((action) => action !== null) ? '' : ' crm-row-icons'}`, 'data-record': record.id },
    h('div', { class: 'crm-row-main' },
      h('p', { class: 'crm-row-title' }, title, ...badges),
      meta.some((item) => item !== null) ? h('p', { class: 'crm-row-meta' }, ...meta.map((item) => (typeof item === 'string' ? h('span', {}, item) : item))) : null,
      text ? h('p', { class: 'crm-row-text' }, text) : null,
      more.length === 0 ? null : h('details', { class: 'crm-more', 'data-key': `more:${record.id}` }, h('summary', { 'data-focus': `more:${record.id}` }, 'More'), facts(more))),
    h('div', { class: 'crm-row-actions' }, ...actions,
      iconButton('pencil', `Edit ${name}`, `edit:${record.id}`, () => editRecord(ctx, kind, record.id)),
      iconButton('trash-2', `Delete ${name}`, `delete:${record.id}`, () => void deleteRecord(ctx, kind, record.id))));
}
