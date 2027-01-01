// A redraw replaces the focused button, and an action can remove the row it was in.
import { $ } from '../../dom.js';

const focusKeys = (): string[] => [...document.querySelectorAll<HTMLElement>('[data-focus]')].map((element) => element.dataset.focus ?? '');
const findByKey = (key: string) => $(`[data-focus="${CSS.escape(key)}"]`) as HTMLElement | null;

// Returns a function that puts the focus back: on the same control, else on its neighbour in the list, else on the heading.
export function rememberFocus(): () => void {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || active === document.body) return () => {};
  const key = active.dataset.focus;
  const keys = key ? focusKeys() : [];
  return () => {
    if (active.isConnected && !active.closest('[hidden], [inert]')) {
      active.focus({ preventScroll: true });
      return;
    }
    const at = key ? keys.indexOf(key) : -1;
    const action = `${key?.split(':')[0]}:`;
    const neighbours = [...keys.slice(at + 1), ...keys.slice(0, Math.max(at, 0)).reverse()].filter((other) => other.startsWith(action));
    const target = (key ? [key, ...neighbours] : []).map(findByKey).find((element) => element !== null);
    (target ?? ($('.crm-view h2') as HTMLElement | null))?.focus({ preventScroll: target !== undefined });
  };
}

// Replaces the content of a region, keeping open sections, sideways scroll and the focus.
export function redraw(region: HTMLElement, ...content: readonly Node[]): void {
  const open = new Map([...region.querySelectorAll<HTMLDetailsElement>('details[data-key]')].map((details) => [details.dataset.key, details.open]));
  const scrolled = new Map([...region.querySelectorAll<HTMLElement>('[data-scroll]')].map((element) => [element.dataset.scroll, element.scrollLeft]));
  const restoreFocus = region.contains(document.activeElement) ? rememberFocus() : null;
  region.replaceChildren(...content);
  for (const details of region.querySelectorAll<HTMLDetailsElement>('details[data-key]')) details.open = open.get(details.dataset.key) ?? details.open;
  for (const element of region.querySelectorAll<HTMLElement>('[data-scroll]')) element.scrollLeft = scrolled.get(element.dataset.scroll) ?? 0;
  restoreFocus?.();
}
