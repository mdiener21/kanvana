// Records an email that was sent and plans the follow-up.
import { h } from '../../dom.js';
import { accountLabel, findRecord, recordsOf, stageGroupOf } from '../queries.ts';
import type { CrmContext } from './context.ts';
import { button } from './elements.ts';
import { fillSelect, refOptions } from './form-fields.ts';
import { formatDay } from './format.ts';
import { openModal } from './modal.ts';

const WARNINGS: Readonly<Record<string, string>> = {
  Objected: 'This contact has objected to being contacted. No follow-up will be planned.',
  'Use other channel': 'This contact should be reached through another channel. No follow-up will be planned.'
};

export function openLogEmail(ctx: CrmContext, accountId: string): void {
  const state = ctx.state();
  const account = findRecord(state, 'account', accountId);
  if (!account) return;
  const active = recordsOf(state, 'opportunity').filter((opportunity) => opportunity.accountId === accountId && stageGroupOf(opportunity) === 'Active');
  const only = active.length === 1 ? active[0] : undefined;

  const summary = h('textarea', { id: 'crm-log-summary', class: 'tt-input', rows: '4', 'aria-required': 'true', 'aria-describedby': 'crm-log-summary-error' }) as HTMLTextAreaElement;
  const date = h('input', { id: 'crm-log-date', class: 'tt-input', type: 'date', 'aria-describedby': 'crm-log-date-error' }) as HTMLInputElement;
  const contact = h('select', { id: 'crm-log-contact', class: 'tt-select', onChange: () => showWarning() }) as HTMLSelectElement;
  const opportunity = h('select', { id: 'crm-log-opportunity', class: 'tt-select' }) as HTMLSelectElement;
  const followUp = h('input', { type: 'checkbox', checked: '' }) as HTMLInputElement;
  const warning = h('p', { class: 'crm-warning', role: 'status', hidden: '' });
  const formError = h('p', { class: 'crm-form-error', role: 'alert', hidden: '' });
  const errors = new Map<string, { control: HTMLElement; text: HTMLElement }>([
    ['summary', { control: summary, text: h('p', { id: 'crm-log-summary-error', class: 'crm-field-error', hidden: '' }) }],
    ['date', { control: date, text: h('p', { id: 'crm-log-date-error', class: 'crm-field-error', hidden: '' }) }]
  ]);
  date.value = ctx.crm.today();
  fillSelect(contact, refOptions(state, 'contact', accountId), 'Not set', '');
  fillSelect(opportunity, refOptions(state, 'opportunity', accountId), 'Not set', only?.id ?? '');

  const field = (label: string, control: HTMLElement, key?: string, wide = false) => h('div', { class: `crm-field${wide ? ' crm-field-wide' : ''}` },
    h('label', { for: control.id }, label), control, key ? errors.get(key)?.text ?? null : null);

  function showWarning(): void {
    const text = WARNINGS[findRecord(ctx.state(), 'contact', contact.value)?.outreach ?? ''] ?? null;
    warning.hidden = text === null;
    warning.textContent = text ?? '';
  }

  function showError(message: string, key = ''): void {
    const target = errors.get(key);
    const text = target?.text ?? formError;
    text.hidden = false;
    text.textContent = message;
    target?.control.setAttribute('aria-invalid', 'true');
    target?.control.focus();
  }

  function save(): void {
    formError.hidden = true;
    for (const { control, text } of errors.values()) {
      control.removeAttribute('aria-invalid');
      text.hidden = true;
    }
    if (date.value === '') return showError('Enter the full date the email was sent.', 'date');
    const scheduleFollowUp = followUp.checked;
    const result = ctx.crm.logOutreach({ accountId, contactId: contact.value || null, opportunityId: opportunity.value || null, date: date.value, summary: summary.value, scheduleFollowUp });
    if (!result.ok) return showError(result.error.message, result.error.field);
    modal.close();
    const { followUp: task, followUpSkipped } = result.value;
    const outcome = task ? ` Follow-up planned for ${formatDay(task.dueDate)}: ${task.title}.`
      : followUpSkipped ? ` No follow-up planned. ${followUpSkipped}` : '';
    ctx.notify(`Email logged.${outcome}`);
  }

  const form = h('form', { class: 'crm-form', novalidate: '', onSubmit: (event: Event) => { event.preventDefault(); save(); } },
    h('p', { class: 'crm-form-context' }, `An email you sent to ${accountLabel(account)}`),
    formError,
    h('div', { class: 'crm-form-grid' },
      field('What was it about? (required)', summary, 'summary', true),
      field('Contact', contact),
      field('Sent on', date, 'date'),
      field('Opportunity', opportunity)),
    warning,
    h('label', { class: 'crm-check' }, followUp, 'Plan the follow-up'),
    h('div', { class: 'form-actions crm-form-actions' },
      h('span', { class: 'tt-spacer' }),
      button('Cancel', () => modal.element.querySelector<HTMLElement>('.modal-header-row button')?.click()),
      h('button', { type: 'submit', class: 'crm-btn crm-btn-primary' }, 'Log email')));

  const modal = openModal({ title: 'Log email', content: form, hasUnsavedInput: () => summary.value.trim() !== '', initialFocus: '#crm-log-summary' });
}
