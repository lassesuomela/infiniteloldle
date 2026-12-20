import type { ReactNode } from "react";
import type { VersusMode } from "../../types/versus";
import { MODE_TITLES } from "./messages";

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
