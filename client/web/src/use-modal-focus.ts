import { useEffect, useRef, type RefObject } from "react";

export function useModalFocus(active: boolean, restoreTo?: RefObject<HTMLElement | null>) {
  const lastFocused = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const remember = (event: FocusEvent) => {
      const target = event.target;
      if (target instanceof HTMLElement && !target.closest('[role="dialog"]')) lastFocused.current = target;
    };
    document.addEventListener("focusin", remember);
    return () => document.removeEventListener("focusin", remember);
  }, []);
  useEffect(() => {
    if (!active) return;
    const previous = restoreTo?.current ?? lastFocused.current;
    const activeDialog = () =>
      Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')).at(-1);
    const focusables = (dialog: HTMLElement) =>
      Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href],summary,[tabindex="0"]',
        ),
      ).filter(
        (element) =>
          element.getClientRects().length > 0 &&
          !element.classList.contains("layer-scrim") &&
          !element.closest("[inert]"),
      );
    const initial = activeDialog();
    if (initial && !initial.contains(document.activeElement)) {
      const elements = focusables(initial);
      (elements.find((element) => element.matches("input,textarea")) ?? elements[0])?.focus();
    }
    const listener = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || !["Tab", "Escape"].includes(event.key)) return;
      // An account-scoped dialog can remount while it is open.
      const dialog = activeDialog();
      if (!dialog) return;
      if (event.key === "Escape") {
        const close = dialog.querySelector<HTMLButtonElement>(".layer-scrim");
        close?.click();
        event.preventDefault();
      }
      if (event.key !== "Tab") return;
      const elements = focusables(dialog),
        first = elements[0],
        last = elements.at(-1);
      if (!first) {
        event.preventDefault();
        return;
      }
      if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
        last?.focus();
        event.preventDefault();
      } else if (
        !event.shiftKey &&
        (document.activeElement === last || !dialog.contains(document.activeElement))
      ) {
        first.focus();
        event.preventDefault();
      }
    };
    document.addEventListener("keydown", listener);
    return () => {
      document.removeEventListener("keydown", listener);
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [active, restoreTo]);
}
