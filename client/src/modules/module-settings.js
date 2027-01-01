import { isModuleEnabled, onModulesChanged, setModuleEnabled } from '../core/enabled-modules.ts';
import { installedModules } from '../core/registry.ts';
import { $, $$, $id, h } from './dom.js';
import { renderIcons } from './icons.js';

function moduleField({ manifest, projection }) {
  const inputId = `settings-module-${manifest.id}`;
  const helpId = `${inputId}-help`;
  const checkbox = h('input', {
    id: inputId, type: 'checkbox', 'data-module-id': manifest.id, 'aria-describedby': helpId,
    onChange: (event) => setModuleEnabled(manifest.id, event.target.checked)
  });
  const syncNote = projection?.sync === 'local-only'
    ? ` Kept on this device only. It does not sync yet, so download a backup from the ${manifest.name} page.`
    : '';
  return h('div', { class: 'form-group checkbox-group' },
    h('label', {}, checkbox, ` ${manifest.name}`),
    h('small', { id: helpId, class: 'form-help' }, `${manifest.description}${syncNote}`)
  );
}

function moduleLink({ id, name, entry, icon }) {
  return h('a', { id: `${id}-quick-btn`, class: 'control-btn icon-only module-quick-btn', href: entry, 'aria-label': name, title: name },
    h('span', { 'data-lucide': icon, 'aria-hidden': 'true' }),
    h('span', { class: 'quick-label', 'aria-hidden': 'true' }, name)
  );
}

function renderModules() {
  const list = $id('settings-modules-list');
  for (const checkbox of $$('[data-module-id]', list ?? document)) checkbox.checked = isModuleEnabled(checkbox.dataset.moduleId);

  const bar = $('.toolbar-quick-actions');
  if (!bar) return;
  $$('.module-quick-btn', bar).forEach((link) => link.remove());
  const links = installedModules.filter(({ manifest }) => isModuleEnabled(manifest.id)).map(({ manifest }) => moduleLink(manifest));
  if (!links.length) return;
  // First on the phone bar's second page, so the four main tabs keep their place.
  const next = $id('reports-quick-btn');
  links.forEach((link) => bar.insertBefore(link, next));
  renderIcons();
}

export function initializeModuleSettings() {
  $id('settings-modules-list')?.replaceChildren(...installedModules.map(moduleField));
  renderModules();
  return onModulesChanged(renderModules);
}
