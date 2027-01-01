import { fireEvent, screen, within } from '@testing-library/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { recordsOf } from '../../../src/modules/crm/queries.ts';
import { mountPage, seedAccounts } from './mount.ts';
import type { Seeded } from './mount.ts';

let page: ReturnType<typeof mountPage>;
let seeded: Seeded;
const form = () => screen.getByRole('dialog');
const field = (label: string | RegExp) => within(form()).getByLabelText(label);
const submit = () => fireEvent.click(within(form()).getByRole('button', { name: 'Log email' }));
const notice = () => document.querySelector('.crm-notice p')?.textContent;

beforeEach(() => {
  vi.stubGlobal('scrollTo', () => {});
  page = mountPage({ hash: '#account/id-1', seed: (crm) => { seeded = seedAccounts(crm); } });
  fireEvent.click(screen.getByRole('button', { name: 'Log email' }));
});
afterEach(() => {
  page.unmount();
  vi.unstubAllGlobals();
});

describe('logging an email', () => {
  it('records the email and shows the date of the planned follow-up', () => {
    fireEvent.change(field('Contact'), { target: { value: seeded.allowed.id } });
    fireEvent.input(field(/What was it about/), { target: { value: 'Introduced the campus map' } });
    submit();

    const state = page.crm.state()!;
    expect(recordsOf(state, 'activity')).toMatchObject([{ type: 'Email', direction: 'Outbound', date: '2027-01-04', contactId: seeded.allowed.id, opportunityId: seeded.opportunity.id, summary: 'Introduced the campus map' }]);
    expect(recordsOf(state, 'task')).toMatchObject([{ dueDate: '2027-01-11', opportunityId: seeded.opportunity.id }]);
    expect(notice()).toMatch(/Follow-up planned for .*11.*2027/);
    expect(screen.getByText('Short follow-up with something new')).toBeDefined();
  });

  it('plans nothing when that is unticked', () => {
    fireEvent.input(field(/What was it about/), { target: { value: 'Introduced the campus map' } });
    fireEvent.click(field('Plan the follow-up'));
    submit();
    expect(recordsOf(page.crm.state()!, 'task')).toHaveLength(0);
    expect(notice()).toBe('Email logged.');
  });

  it('warns about a contact who objected, and says why no follow-up was planned', () => {
    fireEvent.change(field('Contact'), { target: { value: seeded.objected.id } });
    expect(within(form()).getByText(/has objected to being contacted/).hidden).toBe(false);
    fireEvent.input(field(/What was it about/), { target: { value: 'Apologised' } });
    submit();
    expect(recordsOf(page.crm.state()!, 'task')).toHaveLength(0);
    expect(notice()).toBe('Email logged. No follow-up planned. This contact has objected to being contacted.');
  });

  it('shows what is missing and records nothing', () => {
    submit();
    const summary = field(/What was it about/);
    expect(summary.getAttribute('aria-invalid')).toBe('true');
    expect(within(form()).getByText('Summary is required.').hidden).toBe(false);
    expect(recordsOf(page.crm.state()!, 'activity')).toHaveLength(0);
  });

  it('offers only the contacts of this account, and no link to the address of one who objected', () => {
    expect([...(field('Contact') as HTMLSelectElement).options].map((option) => option.textContent)).toEqual(['Not set', 'Kim Muster', 'Silent']);
    expect(document.querySelector('a[href="mailto:kim@example.org"]')).not.toBeNull();
    expect(document.querySelector('a[href="mailto:silent@example.org"]')).toBeNull();
    expect(screen.getByText('Objected: do not contact')).toBeDefined();
  });
});
