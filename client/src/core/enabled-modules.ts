// Which optional applications this device shows. Their data is handled either way (#389).
import { installedManifests } from './registry.ts';
import { safeParseObject } from '../modules/utils.js';

export const ENABLED_MODULES_KEY = 'kanvana:modules';

const listeners = new Set<() => void>();

const readStored = () => (safeParseObject(localStorage.getItem(ENABLED_MODULES_KEY)) ?? {}) as Record<string, unknown>;

const notify = () => [...listeners].forEach((listener) => listener());

// A null key means the whole storage was cleared.
function onStorage(event: StorageEvent) {
  if (event.key === ENABLED_MODULES_KEY || event.key === null) notify();
}

export function isModuleEnabled(id: string): boolean {
  const manifest = installedManifests.find((candidate) => candidate.id === id);
  if (!manifest) return false;
  const stored = readStored()[id];
  return typeof stored === 'boolean' ? stored : manifest.enabledByDefault;
}

export function setModuleEnabled(id: string, on: boolean): void {
  if (isModuleEnabled(id) === on) return;
  localStorage.setItem(ENABLED_MODULES_KEY, JSON.stringify({ ...readStored(), [id]: on }));
  notify();
}

export function onModulesChanged(listener: () => void): () => void {
  if (listeners.size === 0) window.addEventListener('storage', onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener('storage', onStorage);
  };
}
