import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';

const dialog = (page: Page) => page.locator('.crm-modal');
const section = (page: Page, title: string) => page.locator('.crm-section', { has: page.getByRole('heading', { level: 3, name: title }) });

async function addAccount(page: Page, name: string) {
  await page.goto('/crm.html');
  await page.getByRole('button', { name: 'Turn on CRM' }).click();
  await page.getByRole('button', { name: 'Add account' }).click();
  await dialog(page).getByLabel('Official name').fill(name);
  await dialog(page).getByLabel('Country').fill('Austria');
  await dialog(page).getByRole('button', { name: 'Add account' }).click();
  await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
}

test('from a new account to a planned follow-up, and all of it is there after a reload', async ({ page }) => {
  await addAccount(page, 'Example University');

  await page.getByRole('button', { name: 'Add contact' }).click();
  await dialog(page).getByLabel('Last name').fill('Muster');
  await dialog(page).getByLabel('Email', { exact: true }).fill('muster@example.org');
  await dialog(page).getByRole('button', { name: 'Add contact' }).click();
  await expect(page.getByRole('link', { name: 'muster@example.org' })).toBeVisible();

  await page.getByRole('button', { name: 'Add opportunity' }).click();
  await dialog(page).getByLabel('Recurring revenue per year').fill('9000');
  await dialog(page).getByRole('button', { name: 'Add opportunity' }).click();
  await page.getByLabel('Stage of Example University').selectOption('Contacted');

  await page.getByRole('button', { name: 'Log email' }).click();
  await dialog(page).getByLabel('What was it about?').fill('Introduced the campus map');
  await dialog(page).getByLabel('Contact', { exact: true }).selectOption({ label: 'Muster' });
  await dialog(page).getByRole('button', { name: 'Log email' }).click();
  await expect(page.getByRole('status')).toContainText('Follow-up planned for');

  await page.getByRole('link', { name: 'Overview' }).click();
  await expect(section(page, 'Due in the next 7 days')).toContainText('Short follow-up with something new');

  await page.getByRole('link', { name: 'Pipeline' }).click();
  await page.getByLabel('Stage of Example University').selectOption('Demonstration');
  const demonstration = page.locator('.crm-column', { has: page.getByRole('heading', { name: 'Demonstration' }) });
  await expect(demonstration.getByRole('link', { name: 'Example University' })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { level: 2, name: 'Pipeline' })).toBeVisible();
  await demonstration.getByRole('link', { name: 'Example University' }).click();
  await expect(section(page, 'Next actions')).toContainText('Short follow-up with something new');
  await expect(section(page, 'History')).toContainText('Introduced the campus map');
  await expect(section(page, 'Contacts')).toContainText('Muster');

  await page.goBack();
  await expect(page.getByRole('heading', { level: 2, name: 'Pipeline' })).toBeVisible();
});

test('a downloaded backup brings the data back', async ({ page }) => {
  await addAccount(page, 'Example University');
  await page.getByRole('link', { name: 'Settings' }).click();
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download backup' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^kanvana-crm-backup-\d{4}-\d{2}-\d{2}\.json$/);
  const file = await download.path();

  await page.getByRole('link', { name: 'Accounts' }).click();
  await page.getByRole('link', { name: 'Example University' }).click();
  await page.getByRole('button', { name: 'Edit account' }).click();
  await dialog(page).getByRole('button', { name: 'Delete' }).click();
  await page.locator('#dialog-confirm-btn').click();
  await expect(page.getByText('No accounts yet.')).toBeVisible();

  await page.getByRole('link', { name: 'Overview' }).click();
  const choosing = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Restore backup' }).click();
  await (await choosing).setFiles(file);
  await dialog(page).getByRole('button', { name: 'Import', exact: true }).click();
  await expect(dialog(page).getByRole('status')).toHaveText('1 record added, 0 records overwritten.');
});

test('no view is wider than a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const name = 'Example University of Applied Sciences for Technology, Business and Regional Development';
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await addAccount(page, name);
  expect(await overflow()).toBe(0);

  await page.getByRole('button', { name: 'Add opportunity' }).click();
  await dialog(page).getByLabel('Stage', { exact: false }).first().selectOption('Qualified opportunity');
  expect(await dialog(page).locator('.modal-content').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  await dialog(page).getByRole('button', { name: 'Add opportunity' }).click();
  await expect(dialog(page)).toHaveCount(0);

  for (const view of ['Overview', 'Accounts', 'Pipeline', 'Tasks', 'Settings']) {
    await page.getByRole('link', { name: view, exact: true }).click();
    await expect(page.getByRole('heading', { level: 2, name: view })).toBeVisible();
    expect(await overflow(), view).toBe(0);
  }
});
