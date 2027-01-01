import type { ModuleManifest } from '../../core/module-contracts.ts';

export const crmManifest = {
  id: 'crm',
  name: 'CRM',
  description: 'Accounts, contacts, sales pipeline and follow-ups.',
  kind: 'app',
  requires: [],
  entry: './crm.html',
  icon: 'handshake',
  enabledByDefault: false
} as const satisfies ModuleManifest;
