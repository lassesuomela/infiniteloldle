import { type FormEvent, type ReactNode, useId, useState } from "react";
import { limitCodeInput, parseRoomCode } from "../logic/roomCode";
import { Icon } from "../ui/ui";

export default function Notice({
  title,
  text,
  icon,
  badge,
  children,
  footer,
}: {
  title: string;
  text: string;
  icon?: string;
  badge?: string;
  children?: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="vs-notice">
      {icon && (
        <div className="vs-notice__icon">
          <Icon name={icon} />
        </div>
      )}
      {badge && <span className="vs-notice__badge">{badge}</span>}
      <h2>{title}</h2>
      <p className="vs-muted">{text}</p>
      <div className="vs-inline">{children}</div>
      {footer}
    </div>
  );
}

export function JoinAnother({ onJoin }: { onJoin: (code: string) => void }) {
  const id = useId();
  const [input, setInput] = useState("");
  const [isInvalid, setIsInvalid] = useState(false);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const code = parseRoomCode(input);
    setIsInvalid(code === null);
    if (code !== null) onJoin(code);
  };

  return (
    <form className="vs-notice__join" onSubmit={submit}>
      <p className="vs-notice__divider vs-muted">or join another room</p>
      <div className="vs-inline">
        <input
          className="vs-input vs-mono"
          placeholder="Room code"
          aria-label="Room code or invite link"
          aria-invalid={isInvalid ? true : undefined}
          aria-describedby={isInvalid ? id : undefined}
          autoComplete="off"
          value={input}
          onChange={(event) => {
            setInput(limitCodeInput(event.target.value));
            setIsInvalid(false);
          }}
        />
        <button type="submit" className="vs-btn vs-btn--outline">
          Join
        </button>
      </div>
      {isInvalid && (
        <p id={id} className="vs-error" role="alert">
          A room code has 8 letters and numbers.
        </p>
      )}
    </form>
  );
}
