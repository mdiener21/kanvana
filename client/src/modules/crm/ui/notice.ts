import { h } from '../../dom.js';
import type { NoticeAction } from './context.ts';
import { button } from './elements.ts';

const VISIBLE_MS = 12_000;

export interface Notice {
  readonly element: HTMLElement;
  show(text: string, action?: NoticeAction): void;
}

// Stays long enough to read a sentence; the text is also read out to screen readers.
export function createNotice(): Notice {
  const text = h('p', { role: 'status', 'aria-live': 'polite' });
  const actions = h('div', { class: 'crm-actions' });
  const element = h('div', { class: 'crm-notice', 'data-empty': '' }, text, actions);
  let timer: ReturnType<typeof setTimeout> | undefined;

  function hide(): void {
    clearTimeout(timer);
    if (element.contains(document.activeElement)) document.querySelector<HTMLElement>('.crm-view h2')?.focus({ preventScroll: true });
    text.textContent = '';
    actions.replaceChildren();
    element.setAttribute('data-empty', '');
  }
  const hideUnlessUsed = (): void => {
    if (element.matches(':hover, :focus-within')) timer = setTimeout(hideUnlessUsed, VISIBLE_MS);
    else hide();
  };

  return {
    element,
    show(message, action) {
      hide();
      text.textContent = message;
      if (action) actions.append(button(action.label, () => { action.run(); hide(); }));
      actions.append(button('Dismiss', hide, { style: 'quiet' }));
      element.removeAttribute('data-empty');
      timer = setTimeout(hideUnlessUsed, VISIBLE_MS);
    }
  };
}
