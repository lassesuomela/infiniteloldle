import { type FormEvent, useState } from "react";
import type { VersusFailure } from "../../types/versus";
import { joinMessage } from "./messages";
import { parseRoomCode } from "./roomCode";
import { Icon } from "./ui";

export type HubProps = {
  isConnected: boolean;
  error: VersusFailure | null;
  onCreate: () => void;
  onJoin: (code: string) => void;
};

const STEPS = [
  ["1 · Gather", "2 to 8 players join with the code. Everyone readies up."],
  [
    "2 · Race",
    "Each round picks a mode: champion, splash, ability, item or legacy item.",
  ],
  [
    "3 · Score",
    "First solve wins the round. With speed scoring, faster solves earn more.",
  ],
] as const;

export default function Hub({
  isConnected,
  error,
  onCreate,
  onJoin,
}: HubProps) {
  const [input, setInput] = useState("");
  const [isInvalid, setIsInvalid] = useState(false);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const code = parseRoomCode(input);
    setIsInvalid(code === null);
    if (code !== null) onJoin(code);
  };

  const message = isInvalid
    ? "A room code has 8 letters and numbers."
    : error && joinMessage(error);

  return (
    <div className="vs-hub">
      <h1 className="vs-title">Versus</h1>
      <p className="vs-muted">
        Up to 8 players get the same puzzle at the same moment. First correct
        guess takes the round.
      </p>
      {!isConnected && <p className="vs-muted">Connecting…</p>}

      <div className="vs-hub__cards">
        <section className="vs-panel">
          <h2>
            <Icon name="add" /> Create lobby
          </h2>
          <p className="vs-muted">
            You become the host. Pick rounds, modes and scoring in the lobby,
            then share the invite link.
          </p>
          <button
            type="button"
            className="vs-btn vs-btn--gold vs-btn--block"
            disabled={!isConnected}
            onClick={onCreate}
          >
            Create lobby
          </button>
        </section>

        <form className="vs-panel" onSubmit={submit}>
          <h2>
            <Icon name="login" /> Join with code
          </h2>
          <label htmlFor="vs-code">Room code or invite link</label>
          <div className="vs-inline">
            <input
              id="vs-code"
              className="vs-input vs-mono"
              value={input}
              aria-invalid={message ? true : undefined}
              autoComplete="off"
              onChange={(event) => {
                setInput(event.target.value);
                setIsInvalid(false);
              }}
            />
            <button
              type="submit"
              className="vs-btn vs-btn--outline"
              disabled={!isConnected}
            >
              Join
            </button>
          </div>
          {message && (
            <p className="vs-error" role="alert">
              {message}
            </p>
          )}
        </form>
      </div>

      <div className="vs-hub__steps">
        {STEPS.map(([title, text]) => (
          <div key={title}>
            <h3>{title}</h3>
            <p className="vs-muted">{text}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
