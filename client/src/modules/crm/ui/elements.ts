// Small building blocks shared by the CRM views.
import { h } from '../../dom.js';
import { accountLabel, findRecord } from '../queries.ts';
import type { CrmState } from '../schema.ts';
import { accountHash } from './route.ts';

export type Child = Node | string | null;
type ButtonStyle = 'primary' | 'secondary' | 'quiet';

interface ButtonOptions {
  readonly style?: ButtonStyle;
  readonly icon?: string;
  // Names the control across redraws so the focus can return to it, as `action:recordId`.
  readonly focus?: string;
  // Said in full to screen readers where the visible text leaves out which record it acts on.
  readonly name?: string;
}

export const icon = (name: string): HTMLElement => h('i', { 'data-lucide': name, class: 'crm-icon', 'aria-hidden': 'true' });

export function button(label: string, onClick: () => void, { style = 'secondary', icon: iconName, focus, name }: ButtonOptions = {}): HTMLButtonElement {
  return h('button', { type: 'button', class: `crm-btn crm-btn-${style}`, 'data-focus': focus, 'aria-label': name, onClick },
    iconName ? icon(iconName) : null, label) as HTMLButtonElement;
}

export const iconButton = (iconName: string, name: string, focus: string, onClick: () => void): HTMLElement =>
  h('button', { type: 'button', class: 'crm-btn crm-btn-quiet crm-btn-icon', 'data-focus': focus, 'aria-label': name, title: name, onClick }, icon(iconName));

export type Tone = 'neutral' | 'good' | 'warn' | 'bad';
export const badge = (text: string, tone: Tone = 'neutral'): HTMLElement => h('span', { class: `crm-badge crm-badge-${tone}` }, text);

export const externalLink = (url: string, text: string): HTMLElement =>
  h('a', { class: 'crm-link', href: url, target: '_blank', rel: 'noopener noreferrer' }, text);

export function accountLink(state: CrmState, accountId: string | null, focus: string): HTMLElement {
  const account = findRecord(state, 'account', accountId);
  if (!account) return h('span', { class: 'crm-muted' }, 'Unknown account');
  return h('a', { class: 'crm-link', href: accountHash(account.id), 'data-focus': `${focus}:${account.id}` }, accountLabel(account));
}

export function facts(entries: readonly (readonly [label: string, value: Child] | null)[]): HTMLElement {
  return h('dl', { class: 'crm-facts' }, ...entries.filter((entry) => entry !== null).map(([label, value]) =>
    h('div', {}, h('dt', {}, label), h('dd', {}, value))));
}

export function viewHeader(title: string, ...actions: Child[]): HTMLElement {
  return h('header', { class: 'crm-view-header' },
    h('h2', { class: 'tt-section-title', tabindex: '-1' }, title),
    h('div', { class: 'crm-actions' }, ...actions));
}

interface SectionOptions {
  readonly count?: number;
  readonly action?: Child;
  readonly class?: string;
}

export function section(title: string, { count, action = null, class: className = '' }: SectionOptions, ...children: Child[]): HTMLElement {
  return h('section', { class: `crm-section ${className}` },
    h('header', { class: 'crm-section-header' },
      h('h3', {}, title, count === undefined ? null : h('span', { class: 'crm-count' }, ` ${count}`)),
      action),
    ...children);
}

export const emptyNote = (text: string): HTMLElement => h('p', { class: 'crm-empty' }, text);

export interface ShowAll {
  has(key: string): boolean;
  toggle(key: string): void;
}

// Long lists start short; `key` remembers the choice across redraws.
export function shortList<T>(key: string, items: readonly T[], limit: number, showAll: ShowAll, draw: (item: T) => HTMLElement): HTMLElement {
  const open = showAll.has(key);
  const list = h('ul', { class: 'crm-list' }, ...(open ? items : items.slice(0, limit)).map(draw));
  if (items.length <= limit) return list;
  return h('div', {}, list,
    button(open ? 'Show fewer' : `Show all ${items.length}`, () => showAll.toggle(key), { style: 'quiet', focus: `show-all:${key}` }));
}

export function createShowAll(onChange: () => void): ShowAll {
  const open = new Set<string>();
  return {
    has: (key) => open.has(key),
    toggle(key) {
      if (!open.delete(key)) open.add(key);
      onChange();
    }
  };
}
