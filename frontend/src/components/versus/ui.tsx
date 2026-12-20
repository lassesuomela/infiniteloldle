import { type ReactNode, useState } from "react";
import { CopyToClipboard } from "react-copy-to-clipboard";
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

export function CopyButton({
  text,
  label,
  className = "vs-btn",
}: {
  text: string;
  label: string;
  className?: string;
}) {
  const [isCopied, setIsCopied] = useState(false);

  return (
    <CopyToClipboard text={text} onCopy={() => setIsCopied(true)}>
      <button type="button" className={className}>
        {isCopied ? "Copied!" : label}
      </button>
    </CopyToClipboard>
  );
}
