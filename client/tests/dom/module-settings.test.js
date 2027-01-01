import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, screen } from '@testing-library/dom';
import { initializeModuleSettings } from '../../src/modules/module-settings.js';

let stop = () => {};
const links = () => [...document.querySelectorAll('.toolbar-quick-actions a[href="./crm.html"]')];
const checkbox = () => screen.getByLabelText('CRM', { selector: 'input' });

beforeEach(() => {
  const source = readFileSync(resolve(__dirname, '../../src/index.html'), 'utf8');
  document.body.innerHTML = source.match(/<body[^>]*>([\s\S]*)<\/body>/i)[1];
  stop = initializeModuleSettings();
});
afterEach(() => stop());

describe('the Modules settings', () => {
  it('offer the CRM, say it stays on this device, and show no link until it is on', () => {
    expect(checkbox().checked).toBe(false);
    expect(links()).toHaveLength(0);
    const help = document.getElementById(checkbox().getAttribute('aria-describedby'));
    expect(help.textContent).toBe('Accounts, contacts, sales pipeline and follow-ups. Kept on this device only. It does not sync yet, so download a backup from the CRM page.');
  });

  it('show one link when on and none when off, however often it is toggled', () => {
    for (let round = 0; round < 2; round += 1) {
      fireEvent.click(checkbox());
      expect(links()).toHaveLength(1);
      expect(links()[0].getAttribute('aria-label')).toBe('CRM');
      fireEvent.click(checkbox());
      expect(links()).toHaveLength(0);
    }
  });

  it('follow a change made in another tab', () => {
    localStorage.setItem('kanvana:modules', '{"crm":true}');
    window.dispatchEvent(new StorageEvent('storage', { key: 'kanvana:modules' }));
    expect(checkbox().checked).toBe(true);
    expect(links()).toHaveLength(1);
  });
});
