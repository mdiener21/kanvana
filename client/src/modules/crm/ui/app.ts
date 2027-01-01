// Shows the view named in the address and keeps it current.
import { $, h } from '../../dom.js';
import { renderIcons } from '../../icons.js';
import type { Crm } from '../api.ts';
import type { CrmState } from '../schema.ts';
import { createAccount } from './account.ts';
import { createAccounts } from './accounts.ts';
import type { CrmContext, CrmView } from './context.ts';
import { button, viewHeader } from './elements.ts';
import { createNotice } from './notice.ts';
import { createOverview } from './overview.ts';
import { createPipeline } from './pipeline.ts';
import { parseRoute, routeHash } from './route.ts';
import type { Route, View } from './route.ts';
import { createSettings } from './settings.ts';
import { createTasks } from './tasks.ts';

interface AppOptions {
  readonly crm: Crm;
  readonly module: {
    isEnabled(): boolean;
    enable(): void;
    onChanged(listener: () => void): () => void;
  };
}

const CREATE: Readonly<Record<View, (ctx: CrmContext) => CrmView>> = {
  overview: createOverview,
  accounts: createAccounts,
  pipeline: createPipeline,
  tasks: createTasks,
  settings: createSettings
};

const panel = (title: string, ...content: (HTMLElement | string)[]): HTMLElement => h('div', { class: 'crm-view' },
  viewHeader(title), ...content.map((item) => (typeof item === 'string' ? h('p', {}, item) : item)));

// Returns a function that stops the page.
export function mountCrm({ crm, module }: AppOptions): () => void {
  const main = $('#tt-main') as HTMLElement;
  const nav = $('#tt-sidebar') as HTMLElement;
  const notice = createNotice();
  document.body.append(notice.element);

  // Views are kept so the accounts list has its search and position when you come back to it.
  const views = new Map<string, CrmView>();
  const scrolled = new Map<string, number>();
  let shownState: CrmState | null = null;
  let shownDay = '';
  let current: { hash: string; view: CrmView } | null = null;

  const ctx: CrmContext = {
    crm,
    state() {
      const state = crm.state();
      if (!state) throw new Error('The CRM data on this device cannot be read');
      return state;
    },
    go(route) {
      if (location.hash === routeHash(route)) return;
      location.hash = routeHash(route);
      show();
    },
    notify: notice.show
  };

  function viewFor(route: Route, hash: string): CrmView {
    const kept = views.get(hash);
    if (kept) {
      // It may have missed changes while another view was shown.
      kept.refresh();
      return kept;
    }
    const view = route.view === 'account' ? createAccount(ctx, route.id) : CREATE[route.view](ctx);
    if (route.view !== 'account') views.set(hash, view);
    return view;
  }

  function showPanel(element: HTMLElement): void {
    current = null;
    nav.hidden = true;
    main.replaceChildren(element);
    renderIcons();
  }

  function show(): void {
    if (!module.isEnabled()) {
      return showPanel(panel('CRM is turned off on this device', 'Your CRM data is kept. Turn the CRM on to see it.',
        button('Turn on CRM', () => module.enable(), { style: 'primary' })));
    }
    const state = crm.state();
    if (!state) return showPanel(panel('This CRM data needs a newer version', 'The CRM data on this device was saved by a newer version of Kanvana. Reload the page or update the app to use it. Nothing was changed.'));

    nav.hidden = false;
    const route = parseRoute(location.hash);
    const hash = routeHash(route);
    if (current?.hash === hash) return;
    const isFirst = current === null;
    if (current) scrolled.set(current.hash, window.scrollY);
    const fromAccount = current?.hash.startsWith('#account/') ?? false;
    const view = viewFor(route, hash);
    current = { hash, view };
    shownState = state;
    shownDay = crm.today();
    main.replaceChildren(view.element);
    finishDraw();

    const active = route.view === 'account' ? 'accounts' : route.view;
    for (const link of nav.querySelectorAll('.tt-nav-btn')) link.setAttribute('aria-current', link.getAttribute('href') === `#${active}` ? 'page' : 'false');
    if (isFirst) return;
    (view.element.querySelector('h2') as HTMLElement | null)?.focus({ preventScroll: true });
    window.scrollTo(0, fromAccount && route.view !== 'account' ? scrolled.get(hash) ?? 0 : 0);
  }

  function finishDraw(): void {
    document.title = `${current?.view.title()} – Kanvana CRM`;
    renderIcons();
  }

  function refresh(): void {
    const state = crm.state();
    if (!current || !state || !module.isEnabled()) return show();
    if (state === shownState && crm.today() === shownDay) return;
    shownState = state;
    shownDay = crm.today();
    current.view.refresh();
    finishDraw();
  }

  // A list that only expands redraws without a data change, so its new icons are drawn here.
  const onClick = () => queueMicrotask(renderIcons);
  const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
  const stop = [crm.subscribe(refresh), module.onChanged(show)];
  window.addEventListener('hashchange', show);
  document.addEventListener('visibilitychange', onVisible);
  main.addEventListener('click', onClick);
  main.addEventListener('input', onClick);
  show();

  return () => {
    stop.forEach((unsubscribe) => unsubscribe());
    window.removeEventListener('hashchange', show);
    document.removeEventListener('visibilitychange', onVisible);
    main.removeEventListener('click', onClick);
    main.removeEventListener('input', onClick);
    notice.element.remove();
  };
}
