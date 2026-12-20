import { type FormEvent, useState } from "react";
import type { VersusFailure } from "../../types/versus";
import { joinMessage } from "./messages";
import { limitCodeInput, parseRoomCode } from "./roomCode";
import { Icon } from "./ui";

export type HubProps = {
  // A create or join is on its way to the server.
  isBusy: boolean;
  error: VersusFailure | null;
  onCreate: () => void;
  onJoin: (code: string) => void;
};

const STEPS = [
  {
    icon: "groups",
    title: "Gather your squad",
    text: "Share the code and pull in up to 7 rivals. Everyone readies up, then the host hits start.",
  },
  {
    icon: "bolt",
    title: "Race to the answer",
    text: "Same puzzle, same second. Champions, splash art, abilities, items old and new: who spots it first?",
  },
  {
    icon: "emoji_events",
    title: "Take the crown",
    text: "First solve wins the round. With speed scoring every solver scores, and the fastest earn the most.",
  },
] as const;

export default function Hub({ isBusy, error, onCreate, onJoin }: HubProps) {
  const [input, setInput] = useState("");
  const [isInvalid, setIsInvalid] = useState(false);
  const [used, setUsed] = useState<"create" | "join">("create");

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const code = parseRoomCode(input);
    setIsInvalid(code === null);
    if (code === null) return;
    setUsed("join");
    onJoin(code);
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

      <div className="vs-hub__cards">
        <section className="vs-panel">
          <h2>
            <Icon name="add" /> Create lobby
          </h2>
          <p className="vs-muted">
            You become the host. Pick rounds, modes and scoring in the lobby,
            then share the invite link.
          </p>
          <div>
            <button
              type="button"
              className="vs-btn vs-btn--gold vs-btn--block"
              disabled={isBusy}
              onClick={() => {
                setUsed("create");
                onCreate();
              }}
            >
              Create lobby
            </button>
            <div className="vs-hub__status">
              {isBusy && used === "create" && (
                <p className="vs-muted vs-hub__connecting">Connecting…</p>
              )}
            </div>
          </div>
        </section>

        <form className="vs-panel" onSubmit={submit}>
          <h2>
            <Icon name="login" /> Join with code
          </h2>
          <label htmlFor="vs-code" className="vs-muted">
            Room code or invite link
          </label>
          <div>
            <div className="vs-inline">
              <input
                id="vs-code"
                className="vs-input vs-mono"
                placeholder="e.g. QX7K 2M9P"
                value={input}
                aria-invalid={message ? true : undefined}
                autoComplete="off"
                onChange={(event) => {
                  setInput(limitCodeInput(event.target.value));
                  setIsInvalid(false);
                }}
              />
              <button
                type="submit"
                className="vs-btn vs-btn--outline"
                disabled={isBusy}
              >
                Join
              </button>
            </div>
            <div className="vs-hub__status">
              {isBusy && used === "join" ? (
                <p className="vs-muted vs-hub__connecting">Connecting…</p>
              ) : (
                message && (
                  <p className="vs-error" role="alert">
                    {message}
                  </p>
                )
              )}
            </div>
          </div>
        </form>
      </div>

      <ol className="vs-hub__steps">
        {STEPS.map(({ icon, title, text }, index) => (
          <li key={title} className="vs-step">
            <span className="vs-step__number" aria-hidden="true">
              {index + 1}
            </span>
            <span className="vs-step__icon">
              <Icon name={icon} />
            </span>
            <h3>{title}</h3>
            <p className="vs-muted">{text}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}
