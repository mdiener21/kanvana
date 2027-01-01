import { DATA_CHANGED, off, on } from '../events.js';
import { commitTogether, scheduleDomainEvent } from '../event-sourcing/emitter.js';
import { loadModuleState } from '../storage.js';
import { generateUUID } from '../utils.js';
import { createCrm } from './api.ts';
import type { Crm } from './api.ts';
import { CRM_SCOPE } from './projection.ts';
import type { CrmState } from './schema.ts';

// The app's adapter: reads the Read Model, emits domain events, and redraws on DATA_CHANGED.
export const createStorageCrm = (): Crm => createCrm({
  readState: () => loadModuleState(CRM_SCOPE) as CrmState | null,
  emit: (event) => { scheduleDomainEvent(event); },
  commitTogether: <T>(mutation: () => T): T => commitTogether(mutation) as T,
  subscribe(listener) {
    on(DATA_CHANGED, listener);
    return () => off(DATA_CHANGED, listener);
  },
  newId: generateUUID
});
