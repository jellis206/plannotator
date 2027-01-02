/** The keys that switch Inboxes (the owner, 2027-01-02: "Both"): the key above Tab to the next one, with Shift to the one before; G then a number to that one. Only with several. */
import { getShortcutDigit } from '@plannotator/ui/shortcuts';
import { shownInbox, inboxesNow } from './current';
import { goInbox } from './useInboxes';

/** `allowed`: the window's own rule for a single key (App.tsx `appKeyAllowed`). */
export function switchInboxKeys(allowed: (event: KeyboardEvent) => boolean) {
  const when = (event: KeyboardEvent) => shownInbox() !== null && allowed(event);
  const go = (index: number) => {
    const inbox = inboxesNow()?.list[index];
    if (!inbox) return;
    // An empty Inbox left focus on its name, which stays: let go of it, so the next list's first row can have it.
    const at = document.activeElement;
    if (at instanceof HTMLElement && at.matches('.ib-ibx-head, .ib-ibx-title')) at.blur();
    goInbox(inbox.id, () => [{ row: null }]);
  };
  const step = (by: 1 | -1) => () => {
    const { list, current } = inboxesNow()!;
    go((list.indexOf(current) + by + list.length) % list.length);
  };
  return {
    nextInbox: { when, handle: step(1) },
    previousInbox: { when, handle: step(-1) },
    numberedInbox: { when, handle: (event: KeyboardEvent) => go(getShortcutDigit(event)! - 1) },
  };
}
