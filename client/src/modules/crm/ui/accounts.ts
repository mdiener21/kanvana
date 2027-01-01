import { h } from '../../dom.js';
import { accountRows, recordsOf } from '../queries.ts';
import type { AccountRow, AccountSort } from '../queries.ts';
import { entityDef } from '../schema.ts';
import type { CrmContext, CrmView } from './context.ts';
import { accountLink, badge, button, emptyNote, viewHeader } from './elements.ts';
import type { Child } from './elements.ts';
import { redraw } from './focus.ts';
import { fillSelect } from './form-fields.ts';
import { NONE, countOf, formatDay, formatNumber, formatPercent } from './format.ts';
import { addAccount } from './record-actions.ts';

const SORTS: readonly (readonly [AccountSort, string])[] = [['students', 'Most students'], ['score', 'Highest score'], ['lastActivity', 'Latest activity'], ['name', 'Name']];

const optionsOf = (key: string): (readonly [string, string])[] => {
  const field = entityDef('account').fields[key];
  return field?.type === 'enum' ? field.options.map((option) => [option, option]) : [];
};

export function scoreText({ points, maxPoints, completeness, priority }: AccountRow['score']): string {
  if (points === null) return 'Not scored';
  const share = `${priority} · ${formatNumber(points)} of ${formatNumber(maxPoints)}`;
  return completeness < 1 ? `${share} (${formatPercent(Math.round(completeness * 100) / 100)} scored)` : share;
}

interface Column {
  readonly label: string;
  readonly class?: string;
  cell(row: AccountRow): Child;
}

const columnsFor = (ctx: CrmContext): readonly Column[] => [
  { label: 'Account', class: 'crm-cell-main', cell: ({ account }) => h('div', {},
    accountLink(ctx.state(), account.id, 'account'),
    h('p', { class: 'crm-row-meta' },
      account.shortName && account.shortName !== account.name ? h('span', {}, account.name) : null,
      account.city || account.country ? h('span', {}, [account.city, account.country].filter(Boolean).join(', ')) : null)) },
  { label: 'Lifecycle', cell: ({ account }) => (account.lifecycle ? badge(account.lifecycle, account.lifecycle === 'Customer' ? 'good' : 'neutral') : NONE) },
  { label: 'Rank in country', class: 'crm-num', cell: (row) => (row.marketRank === null ? NONE : `#${row.marketRank}`) },
  { label: 'Students', class: 'crm-num', cell: (row) => formatNumber(row.account.students) },
  { label: 'Stage', cell: (row) => row.stage ?? NONE },
  { label: 'Score', cell: (row) => scoreText(row.score) },
  { label: 'Open tasks', class: 'crm-num', cell: (row) => formatNumber(row.openTasks) },
  { label: 'Last activity', cell: (row) => (row.lastActivity ? formatDay(row.lastActivity) : 'None') }
];

// Explicit roles: phones lay the rows out as blocks, which would drop the table semantics.
function accountTable(columns: readonly Column[], rows: readonly AccountRow[]): HTMLElement {
  return h('table', { class: 'crm-table crm-account-table', role: 'table' },
    h('thead', { role: 'rowgroup' }, h('tr', { role: 'row' }, ...columns.map((column) => h('th', { scope: 'col', role: 'columnheader', class: column.class }, column.label)))),
    h('tbody', { role: 'rowgroup' }, ...rows.map((row) => h('tr', { role: 'row' },
      ...columns.map((column) => h('td', { role: 'cell', class: column.class, 'data-label': column.label }, column.cell(row)))))));
}

export function createAccounts(ctx: CrmContext): CrmView {
  const search = h('input', { type: 'search', class: 'tt-input', placeholder: 'Name, city or ID', onInput: () => drawList() }) as HTMLInputElement;
  const select = () => h('select', { class: 'tt-select', onChange: () => drawList() }) as HTMLSelectElement;
  const lifecycle = select();
  const country = select();
  const type = select();
  const sort = select();
  const filters = [search, lifecycle, country, type];
  const status = h('p', { class: 'crm-muted', role: 'status' });
  const list = h('div', {});
  const labelled = (label: string, control: HTMLElement, className = '') => h('label', { class: `crm-filter ${className}` }, h('span', {}, label), control);

  const element = h('div', { class: 'crm-view' },
    viewHeader('Accounts', button('Add account', () => addAccount(ctx), { style: 'primary', icon: 'plus', focus: 'add:account' })),
    h('div', { class: 'crm-toolbar', role: 'search' },
      labelled('Search', search, 'crm-filter-search'), labelled('Lifecycle', lifecycle), labelled('Country', country), labelled('Type', type), labelled('Sort by', sort)),
    status, list);

  function clearFilters(): void {
    for (const filter of filters) filter.value = '';
    drawList();
    search.focus();
  }

  function drawList(): void {
    const state = ctx.state();
    const total = recordsOf(state, 'account').length;
    const rows = accountRows(state, { text: search.value, lifecycle: lifecycle.value, country: country.value, type: type.value, sort: sort.value as AccountSort });
    status.textContent = rows.length === total ? countOf(total, 'account') : `${formatNumber(rows.length)} of ${countOf(total, 'account')}`;
    const nothing = total === 0 ? emptyNote('No accounts yet.')
      : h('div', {}, emptyNote('No account matches.'), button('Clear search and filters', clearFilters));
    redraw(list, rows.length > 0 ? accountTable(columnsFor(ctx), rows) : nothing);
  }

  function refresh(): void {
    const countries = [...new Set(recordsOf(ctx.state(), 'account').flatMap((account) => account.country ?? []))].sort((a, b) => a.localeCompare(b));
    // Kept out of an open list: only a changed set of countries redraws the select.
    if (country.options.length !== countries.length + 1 || countries.some((name, index) => country.options[index + 1]?.value !== name)) {
      fillSelect(country, countries.map((name) => [name, name]), 'All', countries.includes(country.value) ? country.value : '');
    }
    drawList();
  }

  fillSelect(lifecycle, optionsOf('lifecycle'), 'All', '');
  fillSelect(type, optionsOf('type'), 'All', '');
  fillSelect(sort, SORTS, null, 'students');
  refresh();
  return { element, title: () => 'Accounts', refresh };
}
