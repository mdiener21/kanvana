import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isModuleEnabled, onModulesChanged, setModuleEnabled } from '../../../src/core/enabled-modules.ts';
import { resetLocalStorage } from '../setup.js';

const KEY = 'kanvana:modules';
const stops = [];
const listen = (listener) => { stops.push(onModulesChanged(listener)); return stops.at(-1); };
const storageEvent = (key) => window.dispatchEvent(Object.assign(new Event('storage'), { key }));

beforeEach(resetLocalStorage);
afterEach(() => stops.splice(0).forEach((stop) => stop()));

describe('enabled modules', () => {
  it('follow the manifest until the user chooses', () => {
    expect(isModuleEnabled('crm')).toBe(false);
    setModuleEnabled('crm', true);
    expect(isModuleEnabled('crm')).toBe(true);
    expect(JSON.parse(localStorage.getItem(KEY))).toEqual({ crm: true });
  });

  it.each(['{oops', '[]', 'null', '{"crm":"yes"}', '7'])('read %s as no choice, and can still be changed', (stored) => {
    localStorage.setItem(KEY, stored);
    expect(isModuleEnabled('crm')).toBe(false);
    setModuleEnabled('crm', true);
    expect(isModuleEnabled('crm')).toBe(true);
  });

  it('keep the choice for a module this version does not have, without enabling it', () => {
    localStorage.setItem(KEY, '{"future":true}');
    setModuleEnabled('crm', true);
    expect(JSON.parse(localStorage.getItem(KEY))).toEqual({ future: true, crm: true });
    expect(isModuleEnabled('future')).toBe(false);
  });

  it('tell listeners about a change here or in another tab, until they unsubscribe', () => {
    const listener = vi.fn();
    const stop = listen(listener);
    setModuleEnabled('crm', true);
    setModuleEnabled('crm', true);
    expect(listener).toHaveBeenCalledTimes(1);
    storageEvent(KEY);
    storageEvent('kanban-theme');
    expect(listener).toHaveBeenCalledTimes(2);
    stop();
    setModuleEnabled('crm', false);
    storageEvent(KEY);
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
