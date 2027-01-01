// The page's views and their addresses, e.g. `#account/abc`.
export const VIEWS = ['overview', 'accounts', 'pipeline', 'tasks', 'settings'] as const;
export type View = (typeof VIEWS)[number];
export type Route = { readonly view: View } | { readonly view: 'account'; readonly id: string };

export function parseRoute(hash: string): Route {
  const [name, id] = hash.replace(/^#/, '').split('/');
  if (name === 'account' && id) return { view: 'account', id };
  return { view: VIEWS.find((view) => view === name) ?? 'overview' };
}

export const routeHash = (route: Route): string => (route.view === 'account' ? `#account/${route.id}` : `#${route.view}`);
export const accountHash = (id: string): string => routeHash({ view: 'account', id });
