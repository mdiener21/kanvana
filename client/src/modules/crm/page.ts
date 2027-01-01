import { isModuleEnabled, onModulesChanged, setModuleEnabled } from '../../core/enabled-modules.ts';
import { bootPage } from '../page-boot.js';
import { crmManifest } from './manifest.ts';
import { createStorageCrm } from './store.ts';
import { mountCrm } from './ui/app.ts';

bootPage().then(() => {
  mountCrm({
    crm: createStorageCrm(),
    module: {
      isEnabled: () => isModuleEnabled(crmManifest.id),
      enable: () => setModuleEnabled(crmManifest.id, true),
      onChanged: onModulesChanged
    }
  });
});
