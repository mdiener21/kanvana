// The real page on top of the real reducer, without the platform's storage. All data is made up.
import { createCrm } from '../../../src/modules/crm/api.ts';
import type { Crm } from '../../../src/modules/crm/api.ts';
import { crmProjection, initialCrmState } from '../../../src/modules/crm/projection.ts';
import type { CrmRecord, CrmState } from '../../../src/modules/crm/schema.ts';
import { mountCrm } from '../../../src/modules/crm/ui/app.ts';
import type { Result } from '../../../src/core/module-contracts.ts';

export const TODAY = '2027-01-04';

export const unwrap = <T>(result: Result<T>): T => {
  if (!result.ok) throw new Error(result.error.message);
  return result.value;
};

interface MountOptions {
  readonly hash?: string;
  readonly enabled?: boolean;
  readonly readable?: boolean;
  readonly seed?: (crm: Crm) => void;
}

export function mountPage({ hash = '', enabled = true, readable = true, seed }: MountOptions = {}) {
  let state: CrmState | null = readable ? initialCrmState() : null;
  let ids = 0;
  let isEnabled = enabled;
  const listeners = new Set<() => void>();
  const moduleListeners = new Set<() => void>();
  const crm = createCrm({
    readState: () => state,
    emit({ type, scope, entityId, payload }) {
      const decoded = crmProjection.decodeEvent({ id: `e${ids}`, type, hlc: { wallTime: 1, counter: 0, nodeId: 'test' }, at: '2027-01-04T09:00:00.000Z', actor: { type: 'human', id: null }, scope, board_id: null, entity_id: entityId, payload });
      if (state && decoded.kind === 'valid') state = crmProjection.reduce(state, decoded.value);
      listeners.forEach((listener) => listener());
    },
    commitTogether: (mutation) => mutation(),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    newId: () => `id-${ids += 1}`,
    today: () => TODAY
  });
  seed?.(crm);

  const setEnabled = (on: boolean) => {
    isEnabled = on;
    moduleListeners.forEach((listener) => listener());
  };
  window.location.hash = hash;
  document.body.innerHTML = '<div id="tt-shell"><nav id="tt-sidebar"><a class="tt-nav-btn" href="#accounts">Accounts</a></nav><main id="tt-main"></main></div>';
  const unmount = mountCrm({
    crm,
    module: {
      isEnabled: () => isEnabled,
      enable: () => setEnabled(true),
      onChanged(listener) {
        moduleListeners.add(listener);
        return () => moduleListeners.delete(listener);
      }
    }
  });
  return { crm, setEnabled, unmount };
}

export interface Seeded {
  readonly account: CrmRecord<'account'>;
  readonly other: CrmRecord<'account'>;
  readonly allowed: CrmRecord<'contact'>;
  readonly objected: CrmRecord<'contact'>;
  readonly opportunity: CrmRecord<'opportunity'>;
}

// The first account gets the id `id-1`, so tests can open it by address.
export function seedAccounts(crm: Crm): Seeded {
  const account = unwrap(crm.create('account', { name: 'Example University', country: 'Austria', students: 12000 }));
  const other = unwrap(crm.create('account', { name: 'Sample University', country: 'Austria' }));
  unwrap(crm.create('contact', { accountId: other.id, lastName: 'Elsewhere' }));
  return {
    account,
    other,
    allowed: unwrap(crm.create('contact', { accountId: account.id, firstName: 'Kim', lastName: 'Muster', email: 'kim@example.org', outreach: 'Allowed' })),
    objected: unwrap(crm.create('contact', { accountId: account.id, lastName: 'Silent', email: 'silent@example.org', outreach: 'Objected' })),
    opportunity: unwrap(crm.create('opportunity', { accountId: account.id, stage: 'Contacted', arr: 9000 }))
  };
}
