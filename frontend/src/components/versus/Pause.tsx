import type { VersusPause, VersusSend } from "../../types/versus";
import { joinNames } from "./messages";
import { secondsUntil } from "./roundClock";

const HOLD_MS = 30_000;

export function PauseOverlay({
  pause,
  isHost,
  now,
  send,
}: {
  pause: VersusPause;
  isHost: boolean;
  now: number;
  send: VersusSend;
}) {
  const names = pause.waitingFor.map((waiting) => waiting.nickname);

  return (
    <div className="vs-overlay vs-overlay--pause">
      <div className="vs-overlay__card">
        <h2>Game paused</h2>
        <p>
          {names.length > 0
            ? `${joinNames(names)} lost connection.`
            : "Waiting for players."}
        </p>
        <div className="vs-ring" role="timer" aria-label="Time until resume">
          <strong>{secondsUntil(pause.resumesAt, now)}</strong>
          <small>seconds</small>
        </div>
        <p className="vs-muted">
          The game resumes when they&apos;re back or the 30 s run out.
        </p>
        {isHost && (
          <button
            type="button"
            className="vs-btn vs-btn--gold"
            onClick={() => void send("game:resume", {})}
          >
            Resume now
          </button>
        )}
      </div>
    </div>
  );
}

export function ReconnectOverlay({
  disconnectedAt,
  attempt,
  isPlaying,
  now,
}: {
  disconnectedAt: number;
  attempt: number;
  isPlaying: boolean;
  // The client's own clock, unlike the pause overlay.
  now: number;
}) {
  const held = secondsUntil(disconnectedAt + HOLD_MS, now);

  return (
    <div className="vs-overlay vs-overlay--reconnect">
      <div className="vs-overlay__card">
        <h2>Reconnecting…</h2>
        <p className="vs-muted">
          {isPlaying
            ? `Your connection dropped. The game is paused for everyone and your spot is held for ${held} s.`
            : "Your connection dropped. Getting you back into the room."}
        </p>
        {attempt > 0 && <p className="vs-muted">{`Attempt ${attempt}`}</p>}
      </div>
    </div>
  );
}
