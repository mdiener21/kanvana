// A modal dialog: keeps Tab inside, closes on Escape and gives the focus back.
import { confirmDialog } from '../../dialog.js';
import { DEFAULT_APP_KEYBINDINGS, matchesKey } from '../../constants.js';
import { $, h } from '../../dom.js';
import { renderIcons } from '../../icons.js';
import { icon } from './elements.ts';
import { rememberFocus } from './focus.ts';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary';

interface ModalOptions {
  readonly title: string;
  readonly content: HTMLElement;
  // Asked before Escape, the close button or the backdrop discards something typed.
  readonly hasUnsavedInput?: () => boolean;
  readonly initialFocus?: string;
}
export interface Modal {
  readonly element: HTMLElement;
  close(): void;
}

let lastId = 0;

const setPageInert = (on: boolean) => $('#tt-shell')?.toggleAttribute('inert', on);

export async function confirmAction(options: { title: string; message: string; confirmText: string; cancelText?: string }): Promise<boolean> {
  const restoreFocus = rememberFocus();
  const confirmed = await confirmDialog({ ...options, destructive: true });
  restoreFocus();
  return confirmed;
}

export function openModal({ title, content, hasUnsavedInput = () => false, initialFocus }: ModalOptions): Modal {
  const restoreFocus = rememberFocus();
  const titleId = `crm-modal-title-${lastId += 1}`;

  function close() {
    element.remove();
    setPageInert(false);
    restoreFocus();
  }
  async function dismiss() {
    if (hasUnsavedInput() && !await confirmAction({ title: 'Discard what you typed?', message: 'Your changes have not been saved.', confirmText: 'Discard', cancelText: 'Keep editing' })) return;
    if (element.isConnected) close();
  }

  const element = h('div', { class: 'modal crm-modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId },
    h('div', { class: 'modal-backdrop', onClick: dismiss }),
    h('article', { class: 'modal-content' },
      h('header', { class: 'modal-header-row' },
        h('h3', { id: titleId, tabindex: '-1' }, title),
        h('button', { type: 'button', class: 'crm-btn crm-btn-quiet crm-btn-icon', 'aria-label': 'Close', onClick: dismiss }, icon('x'))),
      content)) as HTMLElement;

  element.addEventListener('keydown', (event) => {
    if (matchesKey(event, DEFAULT_APP_KEYBINDINGS.ttCloseModal)) {
      event.preventDefault();
      // The confirmation this can open listens on the document and would close at once.
      event.stopPropagation();
      void dismiss();
    } else if (event.key === 'Tab') {
      const focusable = [...element.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((candidate) => candidate.tagName === 'SUMMARY' || !candidate.closest('details:not([open]), [hidden]'));
      const edge = event.shiftKey ? focusable[0] : focusable.at(-1);
      if (document.activeElement !== edge && element.contains(document.activeElement)) return;
      event.preventDefault();
      (event.shiftKey ? focusable.at(-1) : focusable[0])?.focus();
    }
  });

  document.body.append(element);
  setPageInert(true);
  renderIcons();
  (element.querySelector<HTMLElement>(initialFocus ?? FOCUSABLE) ?? element.querySelector<HTMLElement>('h3'))?.focus();
  return { element, close };
}
