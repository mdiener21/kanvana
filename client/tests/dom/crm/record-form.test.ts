import { fireEvent, screen, waitFor, within } from '@testing-library/dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { recordsOf } from '../../../src/modules/crm/queries.ts';
import { mountPage, seedAccounts } from './mount.ts';

let page: ReturnType<typeof mountPage> | null = null;
const mount = (options: Parameters<typeof mountPage>[0] = {}) => {
  vi.stubGlobal('scrollTo', () => {});
  page = mountPage(options);
  return page;
};
const click = (name: string | RegExp, root: HTMLElement = document.body) => fireEvent.click(within(root).getByRole('button', { name }));
const form = () => screen.getByRole('dialog');
const labels = (select: HTMLElement) => [...(select as HTMLSelectElement).options].map((option) => option.textContent);

afterEach(() => {
  page?.unmount();
  page = null;
  vi.unstubAllGlobals();
});

describe('CRM record form', () => {
  it('shows a missing required field next to that field and keeps what was typed', () => {
    const { crm } = mount({ hash: '#accounts' });
    click('Add account');
    fireEvent.input(within(form()).getByLabelText('City'), { target: { value: 'Exampletown' } });
    click('Add account', form());

    const name = within(form()).getByLabelText(/Official name/);
    expect(name.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(name.getAttribute('aria-describedby') ?? '')?.textContent).toBe('Official name is required.');
    expect(document.activeElement).toBe(name);
    expect((within(form()).getByLabelText('City') as HTMLInputElement).value).toBe('Exampletown');
    expect(recordsOf(crm.state()!, 'account')).toHaveLength(0);
  });

  it('opens the closed section that holds the field with the error', () => {
    mount({ hash: '#accounts' });
    click('Add account');
    fireEvent.input(within(form()).getByLabelText(/Official name/), { target: { value: 'Example University' } });
    const report = within(form()).getByLabelText('Annual report');
    fireEvent.input(report, { target: { value: 'javascript:alert(1)' } });
    click('Add account', form());

    expect(report.closest('details')?.open).toBe(true);
    expect(within(form()).getByText('Annual report must be a web address.').hidden).toBe(false);
  });

  it('opens the new account after saving', () => {
    mount({ hash: '#accounts' });
    click('Add account');
    fireEvent.input(within(form()).getByLabelText(/Official name/), { target: { value: 'Example University' } });
    click('Add account', form());

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Example University');
    expect(window.location.hash).toBe('#account/id-1');
  });

  it('offers only the links of the chosen account', () => {
    mount({ hash: '#account/id-1', seed: seedAccounts });
    click('Add activity');
    expect(labels(within(form()).getByLabelText('Contact'))).toEqual(['Not set', 'Kim Muster', 'Silent']);
    expect(within(form()).queryByLabelText(/Account/)).toBeNull();
  });

  it('offers the other links after the account is changed', () => {
    mount({ hash: '#tasks', seed: seedAccounts });
    click('Add task');
    const opportunity = within(form()).getByLabelText('Opportunity');
    expect(labels(opportunity)).toEqual(['Not set']);
    fireEvent.change(within(form()).getByLabelText(/Account/), { target: { value: 'id-1' } });
    expect(labels(opportunity)).toEqual(['Not set', 'Example University – Contacted']);
  });

  it('keeps typed text while other data changes, and saves only what was edited', () => {
    const { crm } = mount({ hash: '#account/id-1', seed: seedAccounts });
    click('Edit account');
    const name = within(form()).getByLabelText('Short name') as HTMLInputElement;
    fireEvent.input(name, { target: { value: 'EXU' } });
    crm.update('account', 'id-1', { city: 'Exampletown' });

    expect(name.isConnected && name.value).toBe('EXU');
    click('Save', form());
    expect(crm.state()!.records.account['id-1']).toMatchObject({ shortName: 'EXU', city: 'Exampletown' });
  });

  it('asks before Escape discards typed text, and gives the focus back to the button that opened it', async () => {
    mount({ hash: '#account/id-1', seed: seedAccounts });
    const edit = screen.getByRole('button', { name: 'Edit account' });
    edit.focus();
    fireEvent.click(edit);
    const name = within(form()).getByLabelText('Short name');
    fireEvent.input(name, { target: { value: 'EXU' } });
    fireEvent.keyDown(name, { key: 'Escape' });
    expect(document.getElementById('dialog-modal-title')?.textContent).toBe('Discard what you typed?');
    fireEvent.click(document.getElementById('dialog-confirm-btn')!);

    await waitFor(() => expect(document.querySelector('.crm-modal')).toBeNull());
    expect(document.activeElement).toBe(edit);
  });

  it('keeps Tab inside the form', () => {
    mount({ hash: '#accounts' });
    click('Add account');
    const close = within(form()).getByRole('button', { name: 'Close' });
    const submit = within(form()).getByRole('button', { name: 'Add account' });
    submit.focus();
    fireEvent.keyDown(submit, { key: 'Tab' });
    expect(document.activeElement).toBe(close);
    fireEvent.keyDown(close, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(submit);
  });

  it('says why a record that is still in use was not deleted', async () => {
    const { crm } = mount({ hash: '#account/id-1', seed: seedAccounts });
    click('Edit account');
    click('Delete', form());
    fireEvent.click(document.getElementById('dialog-confirm-btn')!);

    await waitFor(() => expect(document.getElementById('dialog-modal-title')?.textContent).toBe('Not deleted'));
    expect(document.getElementById('dialog-modal-message')?.textContent).toMatch(/still linked to 2 contacts, 1 opportunity/);
    expect(crm.state()!.records.account['id-1']).toBeDefined();
    fireEvent.click(document.getElementById('dialog-confirm-btn')!);
  });
});

describe('CRM page', () => {
  it('can be turned on, and reacts to being turned off elsewhere', () => {
    const { setEnabled } = mount({ enabled: false });
    expect(screen.getByRole('heading').textContent).toBe('CRM is turned off on this device');
    click('Turn on CRM');
    expect(screen.getByText('No accounts yet')).toBeDefined();
    setEnabled(false);
    expect(screen.getByRole('heading').textContent).toBe('CRM is turned off on this device');
  });

  it('leaves data from a newer version alone and says so', () => {
    mount({ readable: false });
    expect(screen.getByText(/saved by a newer version/)).toBeDefined();
  });

  it('keeps the search text and focus while data changes', () => {
    const { crm } = mount({ hash: '#accounts', seed: seedAccounts });
    const search = screen.getByLabelText('Search') as HTMLInputElement;
    search.focus();
    fireEvent.input(search, { target: { value: 'example' } });
    crm.create('account', { name: 'Second Example University' });

    expect(document.activeElement).toBe(search);
    expect(search.value).toBe('example');
    expect(screen.getByText('2 of 3 accounts')).toBeDefined();
  });

  it('moves the focus to the next task after one is marked done, and can undo it', () => {
    const { crm } = mount({
      hash: '#tasks',
      seed(api) {
        seedAccounts(api);
        api.create('task', { accountId: 'id-1', title: 'First', dueDate: '2027-01-05' });
        api.create('task', { accountId: 'id-1', title: 'Second', dueDate: '2027-01-06' });
      }
    });
    const done = screen.getByRole('button', { name: 'Done: First' });
    done.focus();
    fireEvent.click(done);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Done: Second' }));
    click('Undo');
    expect(screen.getByRole('button', { name: 'Done: First' })).toBeDefined();
    expect(recordsOf(crm.state()!, 'task').every((task) => task.completedOn === null)).toBe(true);
  });
});
