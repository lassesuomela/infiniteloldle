import { useEffect, useRef } from "react";

// What the Back button should close first, newest last.
const handlers: (() => void)[] = [];

const hasBeenActive = (): boolean =>
  navigator.userActivation?.hasBeenActive ?? true;

const TRAP = { vsTrap: true };

const isTrap = (): boolean =>
  (history.state as { vsTrap?: boolean } | null)?.vsTrap === true;

const pushTrap = () => {
  history.pushState({ ...(history.state as object | null), ...TRAP }, "");
};

// Closes the newest thing on top of the room (a dialog, the settings sheet)
// when Back is pressed.
export function useBackHandler(handler: (() => void) | null): void {
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });
  const isOn = handler !== null;
  useEffect(() => {
    if (!isOn) return;
    const entry = () => latest.current?.();
    handlers.push(entry);
    return () => {
      const index = handlers.lastIndexOf(entry);
      if (index !== -1) handlers.splice(index, 1);
    };
  }, [isOn]);
}

// While active, Back stays on the page: it closes the topmost handler, or calls
// `onBack` when there is none, instead of dropping the player out of the room.
export function useBackTrap(isActive: boolean, onBack: () => void): void {
  const latest = useRef(onBack);
  useEffect(() => {
    latest.current = onBack;
  });

  useEffect(() => {
    if (!isActive) return;
    let isPushed = false;
    const push = () => {
      if (isPushed) return;
      isPushed = true;
      pushTrap();
    };
    // Browsers skip an entry added before the player has touched the page, so
    // it waits for the first touch.
    const interactions = ["pointerdown", "keydown"] as const;
    const onInteract = () => {
      for (const name of interactions) {
        window.removeEventListener(name, onInteract);
      }
      push();
    };
    if (hasBeenActive()) {
      push();
    } else {
      for (const name of interactions) {
        window.addEventListener(name, onInteract);
      }
    }

    const onPop = () => {
      // Landing on a trap entry is not Back: React Router replaying an entry.
      if (isTrap()) return;
      // Back used up the entry, so the next press needs a new one.
      pushTrap();
      (handlers[handlers.length - 1] ?? latest.current)();
    };
    window.addEventListener("popstate", onPop);

    return () => {
      for (const name of interactions) {
        window.removeEventListener(name, onInteract);
      }
      window.removeEventListener("popstate", onPop);
      if (isPushed && isTrap()) history.back();
    };
  }, [isActive]);
}
