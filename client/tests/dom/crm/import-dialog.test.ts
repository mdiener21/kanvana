import { fireEvent, screen, waitFor, within } from '@testing-library/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Crm } from '../../../src/modules/crm/api.ts';
import { createBackup } from '../../../src/modules/crm/backup.ts';
import { openImport } from '../../../src/modules/crm/ui/import-dialog.ts';
import { mountPage, seedAccounts } from './mount.ts';

let page: ReturnType<typeof mountPage>;
// jsdom's Blob has no text(), which every supported browser has.
const fileOf = (text: string) => ({ text: async () => text }) as Blob;
const open = (crm: Crm, text: string) => openImport({ crm, state: () => crm.state()!, go: () => {}, notify: () => {} }, 'backup', fileOf(text));
const dialog = () => screen.getByRole('dialog');
const row = (name: string) => [...(within(dialog()).getByRole('rowheader', { name }).parentElement as HTMLTableRowElement).cells].slice(1).map((cell) => cell.textContent);

// The file holds the seeded accounts; since then one name changed and one account was deleted.
function changedSinceBackup(): string {
  const file = createBackup(page.crm.state()!);
  page.crm.update('account', 'id-1', { city: 'Newtown' });
  page.crm.remove('contact', 'id-3');
  return file;
}

beforeEach(() => {
  vi.stubGlobal('scrollTo', () => {});
  page = mountPage({ hash: '#settings', seed: seedAccounts });
});
afterEach(() => {
  page.unmount();
  vi.unstubAllGlobals();
});

describe('import preview', () => {
  it('counts new, changed and unchanged records and saves nothing yet', async () => {
    const file = changedSinceBackup();
    await open(page.crm, file);
    expect(row('Accounts')).toEqual(['0', '1', '1']);
    expect(row('Contacts')).toEqual(['1', '0', '2']);
    expect(page.crm.state()!.records.contact['id-3']).toBeUndefined();
  });

  it('adds only new records unless told otherwise', async () => {
    await open(page.crm, changedSinceBackup());
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Import' }));
    expect(within(dialog()).getByRole('status').textContent).toBe('1 record added, 0 records overwritten.');
    expect(page.crm.state()!.records.contact['id-3']).toBeDefined();
    expect(page.crm.state()!.records.account['id-1']?.city).toBe('Newtown');
  });

  it('overwrites records that differ when that is chosen', async () => {
    await open(page.crm, changedSinceBackup());
    fireEvent.click(within(dialog()).getByLabelText(/Also overwrite/));
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Import' }));
    expect(within(dialog()).getByRole('status').textContent).toBe('1 record added, 1 record overwritten.');
    expect(page.crm.state()!.records.account['id-1']?.city).toBeNull();
  });

  it('lists what could not be read from the file', async () => {
    const file = JSON.parse(createBackup(page.crm.state()!));
    file.state.records.account.broken = { city: 'Nowhere' };
    await open(page.crm, JSON.stringify(file));
    await waitFor(() => expect(within(dialog()).getByText(/1 record in the file could not be read/)).toBeDefined());
  });

  it('says so when the file is something else', async () => {
    await open(page.crm, '{"hello":1}');
    expect(within(dialog()).getByRole('alert').textContent).toMatch(/isn’t a Kanvana CRM backup/);
  });
});
