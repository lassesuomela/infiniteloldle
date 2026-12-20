import { type ReactNode, useEffect, useId, useRef } from "react";
import type { VersusMode } from "../../../types/versus";
import Modifications from "../../settings/Modifications";
import { useBackHandler } from "./backGuard";
import { MODE_TITLES } from "../logic/messages";

export function Icon({ name }: { name: string }) {
  return (
    <span className="material-symbols-outlined vs-icon" aria-hidden="true">
      {name}
    </span>
  );
}

export function TopBar({ children }: { children: ReactNode }) {
  return (
    <header className="vs-topbar">
      <div className="vs-topbar__inner">{children}</div>
    </header>
  );
}

// The site's header is out of the way in a room, but its settings aren't.
export function RoomTools({ onLeave }: { onLeave?: () => void }) {
  return (
    <div className="vs-topbar__tools">
      <Modifications />
      {onLeave && (
        <button
          type="button"
          className="vs-btn vs-btn--danger vs-btn--compact"
          onClick={onLeave}
        >
          Leave
        </button>
      )}
    </div>
  );
}

export function ModeChip({ mode }: { mode: VersusMode }) {
  return <span className="vs-chip">{MODE_TITLES[mode]}</span>;
}

export function Progress({ value }: { value: number }) {
  return (
    <div className="vs-progress" aria-hidden="true">
      <div style={{ width: `${Math.min(Math.max(value, 0), 1) * 100}%` }} />
    </div>
  );
}

// The page's heading for screen readers, and where focus goes when the screen
// changes, so it isn't left on something that just disappeared.
export function ScreenTitle({ children }: { children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const active = document.activeElement;
    // Only when nothing has focus, so a field being typed in isn't interrupted.
    if (active === null || active === document.body) {
      heading.current?.focus({ preventScroll: true });
    }
  }, []);
  return (
    <h1 ref={heading} tabIndex={-1} className="vs-sr">
      {children}
    </h1>
  );
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

// Newest last; only the one on top holds focus.
const open: HTMLElement[] = [];

export type DialogProps = {
  className: string;
  role?: "dialog" | "alertdialog";
  label?: string;
  labelledBy?: string;
  describedBy?: string;
  // Without it the dialog can't be dismissed (Escape, Back).
  onClose?: () => void;
  children: ReactNode;
};

export function Dialog({
  className,
  role = "dialog",
  label,
  labelledBy,
  describedBy,
  onClose,
  children,
}: DialogProps) {
  const node = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useBackHandler(onClose ?? null);

  useEffect(() => {
    const element = node.current;
    if (!element) return;
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    open.push(element);
    element.focus({ preventScroll: true });
    const keepFocus = (event: FocusEvent) => {
      const { target } = event;
      if (open[open.length - 1] !== element || !(target instanceof Element)) {
        return;
      }
      // Bootstrap's own modals keep their focus.
      if (!element.contains(target) && !target.closest(".modal")) {
        element.focus({ preventScroll: true });
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && close.current) {
        event.stopPropagation();
        close.current();
        return;
      }
      if (event.key !== "Tab") return;
      const items = [...element.querySelectorAll<HTMLElement>(FOCUSABLE)];
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) {
        event.preventDefault();
        return;
      }
      const active = document.activeElement;
      if (event.shiftKey && (active === first || active === element)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("focusin", keepFocus);
    element.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("focusin", keepFocus);
      element.removeEventListener("keydown", onKeyDown);
      open.splice(open.indexOf(element), 1);
      (open[open.length - 1] ?? previous)?.focus({ preventScroll: true });
    };
  }, []);

  return (
    <div
      ref={node}
      className={className}
      role={role}
      aria-modal="true"
      aria-label={label}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      tabIndex={-1}
    >
      {children}
    </div>
  );
}

// A card over the whole page, such as a pause or a question.
export function Overlay({
  title,
  className = "",
  children,
  ...dialog
}: {
  title: string;
  className?: string;
  role?: DialogProps["role"];
  describedBy?: string;
  onClose?: () => void;
  children: ReactNode;
}) {
  const titleId = useId();
  return (
    <div className={`vs-overlay ${className}`.trim()}>
      <Dialog className="vs-overlay__card" labelledBy={titleId} {...dialog}>
        <h2 id={titleId}>{title}</h2>
        {children}
      </Dialog>
    </div>
  );
}
