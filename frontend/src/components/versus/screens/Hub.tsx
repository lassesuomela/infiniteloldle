import { type FormEvent, useState } from "react";
import type { VersusFailure, VersusMode } from "../../../types/versus";
import { createMessage, joinMessage, MODE_TITLES } from "../logic/messages";
import { limitCodeInput, parseRoomCode } from "../logic/roomCode";
import { Icon } from "../ui/ui";

export type HubProps = {
  // A create or join is on its way to the server.
  isBusy: boolean;
  // The player profile needed to connect is still being created.
  isSettingUp?: boolean;
  joinError: VersusFailure | null;
  createError: VersusFailure | null;
  onCreate: () => void;
  onJoin: (code: string) => void;
};

const STEPS = [
  {
    icon: "groups",
    title: "Invite friends",
    text: "Create a lobby and share the invite link or the code. Up to 10 players fit in a room.",
  },
  {
    icon: "bolt",
    title: "Guess",
    text: "Everyone gets the same champion, splash art, ability or item at the same time. Blurred pictures sharpen at the same pace for everyone.",
  },
  {
    icon: "emoji_events",
    title: "Score points",
    text: "The first correct guess gets the point and ends the round, unless the host picks speed scoring.",
  },
] as const;

const MODES: Record<VersusMode, string> = {
  champion:
    "Each guess shows which traits match, such as position, region and release year.",
  splash:
    "Name the champion from a blurred splash art that sharpens over time.",
  ability: "Name the champion from a blurred ability icon.",
  item: "Name the item from its blurred icon.",
  oldItem: "The same with items that have been removed from the game.",
};

const QUESTIONS = [
  [
    "How do I play LoL Versus with friends?",
    "Create a lobby, send your friends the invite link or the 8-character room code, and start the game once everyone is ready.",
  ],
  [
    "How many players can join?",
    "2 to 10 players, for 1 to 10 rounds. The host picks a time limit of 30 to 180 seconds per round, or turns it off.",
  ],
  [
    "Is it free, and do I need an account?",
    "It's free to play in your browser. A player profile with a random nickname is made for you, with no sign-up.",
  ],
  [
    "How does speed scoring work?",
    "Everyone who solves the round in time scores. An instant solve is worth 100 points, falling to 20 at the time limit.",
  ],
] as const;

export default function Hub({
  isBusy,
  isSettingUp = false,
  joinError,
  createError,
  onCreate,
  onJoin,
}: HubProps) {
  const isLocked = isBusy || isSettingUp;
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
    : joinError && joinMessage(joinError);

  return (
    <div className="vs-hub">
      <h1 className="vs-title">
        Versus{" "}
        <span className="vs-title__sub">
          Multiplayer League of Legends guessing game
        </span>
      </h1>
      <p className="vs-muted">
        Play Infinite LoLdle with your friends in real time. Up to 10 players
        race to solve the same puzzle.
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
              disabled={isLocked}
              onClick={() => {
                setUsed("create");
                onCreate();
              }}
            >
              Create lobby
            </button>
            <div className="vs-hub__status">
              {isSettingUp ? (
                <p className="vs-muted">Setting up your player profile…</p>
              ) : isBusy && used === "create" ? (
                <p className="vs-muted vs-hub__connecting">Connecting…</p>
              ) : (
                createError && (
                  <p className="vs-error" role="alert">
                    {createMessage(createError)}
                  </p>
                )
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
                aria-describedby={message ? "vs-code-error" : undefined}
                autoComplete="off"
                onChange={(event) => {
                  setInput(limitCodeInput(event.target.value));
                  setIsInvalid(false);
                }}
              />
              <button
                type="submit"
                className="vs-btn vs-btn--outline"
                disabled={isLocked}
              >
                Join
              </button>
            </div>
            <div className="vs-hub__status">
              {isBusy && used === "join" ? (
                <p className="vs-muted vs-hub__connecting">Connecting…</p>
              ) : (
                message && (
                  <p id="vs-code-error" className="vs-error" role="alert">
                    {message}
                  </p>
                )
              )}
            </div>
          </div>
        </form>
      </div>

      <h2 id="vs-how" className="vs-hub__heading">
        How to play
      </h2>
      <ol className="vs-hub__steps" aria-labelledby="vs-how">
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

      <section>
        <h2 className="vs-hub__heading">Game modes</h2>
        <dl className="vs-hub__list">
          {Object.entries(MODES).map(([mode, text]) => (
            <div key={mode}>
              <dt>{MODE_TITLES[mode as VersusMode]}</dt>
              <dd className="vs-muted">{text}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section>
        <h2 className="vs-hub__heading">Frequently asked questions</h2>
        <div className="vs-hub__list">
          {QUESTIONS.map(([question, answer]) => (
            <div key={question}>
              <h3>{question}</h3>
              <p className="vs-muted">{answer}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
