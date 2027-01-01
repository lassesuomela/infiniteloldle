import { useId, useState } from "react";
import type { VersusPause, VersusSend } from "../../../../types/versus";
import {
  actionMessage,
  joinNames,
  reconnectMessage,
} from "../../logic/messages";
import { GAME_HOLD_MS, secondsUntil } from "../../logic/roundClock";
import { Overlay } from "../../ui/ui";

export function PauseOverlay({
  pause,
  isHost,
  endsGame,
  now,
  send,
}: {
  pause: VersusPause;
  isHost: boolean;
  // Too few players are left to go on without the missing ones.
  endsGame: boolean;
  now: number;
  send: VersusSend;
}) {
  const [error, setError] = useState("");
  const isWaitingForPlayers = pause.waitingFor.length > 0;
  const names = pause.waitingFor.map((waiting) => waiting.nickname);

  const resume = () => {
    void send("game:resume", {}).then((reply) => {
      setError(reply.ok ? "" : actionMessage(reply.error));
    });
  };

  return (
    <Overlay title="Game paused" className="vs-overlay--pause">
      <p>
        {isWaitingForPlayers
          ? `${joinNames(names)} lost connection.`
          : "Getting the game ready again."}
      </p>
      {isWaitingForPlayers && (
        <div className="vs-ring" role="timer" aria-label="Time to reconnect">
          <strong>{secondsUntil(pause.resumesAt, now)}</strong>
          <small>seconds</small>
        </div>
      )}
      <p className="vs-muted">
        {isWaitingForPlayers
          ? endsGame
            ? `The game resumes when they're back. It ends if you're the only one here when the ${GAME_HOLD_MS / 1000} s run out.`
            : `The game resumes when they're back or the ${GAME_HOLD_MS / 1000} s run out.`
          : "It resumes by itself, with the time that was left."}
      </p>
      {isHost && isWaitingForPlayers && (
        <button
          type="button"
          className={`vs-btn ${endsGame ? "vs-btn--danger" : "vs-btn--gold"}`}
          onClick={resume}
        >
          {endsGame ? "End the game" : "Resume now"}
        </button>
      )}
      {error && (
        <p className="vs-error" role="alert">
          {error}
        </p>
      )}
    </Overlay>
  );
}

export type ReconnectOverlayProps = {
  disconnectedAt: number;
  attempt: number;
  stage: "lobby" | "playing" | "over";
  // The socket is back but the room hasn't answered yet.
  isRejoining: boolean;
  // The client's own clock, unlike the pause overlay.
  now: number;
  onLeave: () => void;
};

export function ReconnectOverlay({
  disconnectedAt,
  attempt,
  stage,
  isRejoining,
  now,
  onLeave,
}: ReconnectOverlayProps) {
  const messageId = useId();

  return (
    <Overlay
      title={isRejoining ? "Back online" : "Reconnecting…"}
      className="vs-overlay--reconnect"
      role="alertdialog"
      describedBy={messageId}
    >
      <p id={messageId} className="vs-muted">
        {reconnectMessage({
          stage,
          isRejoining,
          elapsedMs: now - disconnectedAt,
        })}
      </p>
      {!isRejoining && attempt > 0 && (
        <p className="vs-muted">{`Attempt ${attempt}`}</p>
      )}
      <button type="button" className="vs-btn vs-btn--danger" onClick={onLeave}>
        {stage === "lobby" ? "Leave the lobby" : "Leave the game"}
      </button>
    </Overlay>
  );
}
