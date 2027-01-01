import type { Crm } from '../api.ts';
import type { CrmState } from '../schema.ts';
import type { Route } from './route.ts';

export interface NoticeAction {
  readonly label: string;
  run(): void;
}

export interface CrmContext {
  readonly crm: Crm;
  // Views only render while the data is readable.
  state(): CrmState;
  go(route: Route): void;
  notify(text: string, action?: NoticeAction): void;
}

export interface CrmView {
  readonly element: HTMLElement;
  readonly title: () => string;
  refresh(): void;
}
