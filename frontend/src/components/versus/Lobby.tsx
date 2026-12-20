import { type ReactNode, useState } from "react";
import type {
  VersusAck,
  VersusPlayer,
  VersusRoomView,
  VersusSend,
} from "../../types/versus";
import { SettingsForm, SettingsSummary } from "./LobbySettings";
import { actionMessage, joinNames } from "./messages";
import { formatRoomCode, inviteLink } from "./roomCode";
import { CopyButton, Icon, TopBar } from "./ui";
import { useIsMobile } from "./useIsMobile";

export type LobbyProps = {
  view: VersusRoomView;
  send: VersusSend;
  onLeave: () => void;
  chat: ReactNode;
};

const SLOTS = 8;

const statusOf = (player: VersusPlayer): string => {
  if (player.status === "disconnected") return "Disconnected";
  if (player.isHost) return "Host";
  return player.ready ? "Ready" : "Not ready";
};

function PlayerCard({
  player,
  isMe,
  onKick,
}: {
  player: VersusPlayer;
  isMe: boolean;
  onKick: (() => void) | null;
}) {
  const status = statusOf(player);
  return (
    <li className={`vs-slot${isMe ? " vs-slot--me" : ""}`}>
      <div className="vs-slot__name">
        <span>{player.nickname}</span>
        {isMe && <small>(you)</small>}
        {player.isHost && <Icon name="crown" />}
      </div>
      <span className={`vs-status vs-status--${status.replace(" ", "-")}`}>
        {status}
      </span>
      {onKick && (
        <button
          type="button"
          className="vs-slot__kick"
          aria-label={`Kick ${player.nickname}`}
          onClick={onKick}
        >
          <Icon name="close" />
        </button>
      )}
    </li>
  );
}

export default function Lobby({ view, send, onLeave, chat }: LobbyProps) {
  const [isHidden, setIsHidden] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [error, setError] = useState("");
  const isMobile = useIsMobile();
  const { players, settings, code } = view;
  const me = players.find((player) => player.id === view.me.id);
  const isHost = me?.isHost === true;
  const connected = players.filter((player) => player.status === "connected");
  const waiting = connected.filter((player) => !player.isHost && !player.ready);
  const hasEnough = connected.length >= 2;
  const link = inviteLink(code, window.location.origin);
  const shownCode = isHidden ? "•••• ••••" : formatRoomCode(code);

  const run = (reply: Promise<VersusAck>) => {
    void reply.then((result) => {
      setError(result.ok ? "" : actionMessage(result.error));
    });
  };

  const reason = !hasEnough
    ? "Needs at least 2 players"
    : waiting.length > 0
      ? `Waiting for ${joinNames(waiting.map((p) => p.nickname))} to ready up`
      : null;

  const openSlots = Math.max(settings.maxPlayers - players.length, 0);
  const lockedFrom = players.length + openSlots;

  const form = (
    <SettingsForm
      settings={settings}
      playerCount={players.length}
      onChange={(change) => run(send("room:settings", { settings: change }))}
    />
  );

  return (
    <>
      <TopBar>
        <span className="vs-brand">Infiniteloldle</span>
        <span className="vs-muted">Versus</span>
      </TopBar>
      <div className="vs-page">
        <div className="vs-panel vs-code">
          <div>
            <small className="vs-muted">Room code</small>
            <div className="vs-code__value vs-mono">{shownCode}</div>
          </div>
          <button
            type="button"
            className="vs-icon-btn"
            aria-label={isHidden ? "Show room code" : "Hide room code"}
            onClick={() => setIsHidden(!isHidden)}
          >
            <Icon name={isHidden ? "visibility_off" : "visibility"} />
          </button>
          <div className="vs-inline vs-code__copy">
            <CopyButton text={code} label="Copy code" />
            <CopyButton
              text={link}
              label="Copy invite link"
              className="vs-btn vs-btn--outline"
            />
          </div>
          <span className="vs-code__count">
            <strong>{`${players.length}/${settings.maxPlayers}`}</strong>{" "}
            players
          </span>
          <button
            type="button"
            className="vs-btn vs-btn--danger vs-code__leave"
            onClick={onLeave}
          >
            Leave
          </button>
        </div>

        <div className="vs-columns">
          <div className="vs-columns__main">
            {players.length === 1 && (
              <section className="vs-panel vs-invite">
                <h2>Invite players to start</h2>
                <p className="vs-muted">
                  Versus needs at least 2 players. Send the link, or read the
                  code out loud.
                </p>
                <div className="vs-inline">
                  <input
                    className="vs-input vs-mono"
                    aria-label="Invite link"
                    readOnly
                    value={
                      isHidden
                        ? inviteLink("••••••••", window.location.origin)
                        : link
                    }
                  />
                  <CopyButton
                    text={link}
                    label="Copy link"
                    className="vs-btn vs-btn--gold"
                  />
                </div>
              </section>
            )}

            <section>
              <h2>Players</h2>
              <ul className="vs-slots" aria-label="Players">
                {players.map((player) => (
                  <PlayerCard
                    key={player.id}
                    player={player}
                    isMe={player.id === view.me.id}
                    onKick={
                      isHost && !player.isHost
                        ? () => run(send("room:kick", { playerId: player.id }))
                        : null
                    }
                  />
                ))}
                {Array.from({ length: SLOTS - players.length }, (_, index) => {
                  const slot = players.length + index;
                  return slot < lockedFrom ? (
                    <li key={slot} className="vs-slot vs-slot--open">
                      <span>Open slot</span>
                      {index === 0 && (
                        <CopyButton
                          text={link}
                          label="Copy invite"
                          className="vs-btn vs-btn--small"
                        />
                      )}
                    </li>
                  ) : (
                    <li key={slot} className="vs-slot vs-slot--locked">
                      <Icon name="lock" />
                      <span>{`Slot ${slot + 1} locked`}</span>
                    </li>
                  );
                })}
              </ul>
            </section>

            <div className="vs-start">
              {isHost ? (
                <>
                  <button
                    type="button"
                    className="vs-btn vs-btn--gold vs-btn--large"
                    disabled={reason !== null}
                    onClick={() => run(send("game:start", {}))}
                  >
                    Start game
                  </button>
                  {reason && <span className="vs-muted">{reason}</span>}
                  {hasEnough && waiting.length > 0 && (
                    <button
                      type="button"
                      className="vs-link"
                      onClick={() => run(send("game:start", { force: true }))}
                    >
                      Start anyway
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="vs-btn vs-btn--gold vs-btn--large"
                    onClick={() =>
                      run(send("room:ready", { ready: !me?.ready }))
                    }
                  >
                    {me?.ready ? "Not ready" : "Ready up"}
                  </button>
                  <span className="vs-muted">
                    Waiting for the host to start
                  </span>
                </>
              )}
            </div>
            {error && (
              <p className="vs-error" role="alert">
                {error}
              </p>
            )}
            {chat}
          </div>

          <aside className="vs-panel vs-settings">
            <div className="vs-settings__head">
              <h2>Settings</h2>
              {isHost && isMobile && (
                <button
                  type="button"
                  className="vs-link"
                  onClick={() => setIsEditing(true)}
                >
                  Edit
                </button>
              )}
            </div>
            {isHost && !isMobile ? (
              form
            ) : (
              <SettingsSummary settings={settings} />
            )}
          </aside>
        </div>
      </div>

      {isHost && isMobile && isEditing && (
        <div className="vs-sheet">
          <TopBar>
            <span className="vs-brand">Room settings</span>
          </TopBar>
          <div className="vs-sheet__body">
            {form}
            <button
              type="button"
              className="vs-btn vs-btn--gold vs-btn--block mt-4"
              onClick={() => setIsEditing(false)}
            >
              Back to lobby
            </button>
          </div>
        </div>
      )}
    </>
  );
}
