import { type ReactNode, useState } from "react";
import {
  MAX_PLAYERS,
  type VersusAck,
  type VersusPlayer,
  type VersusRoomView,
  type VersusSend,
} from "../../../../types/versus";
import { SettingsForm, SettingsSummary } from "./LobbySettings";
import ShareButton from "./Share";
import { actionMessage } from "../../logic/messages";
import { formatRoomCode, inviteLink } from "../../logic/roomCode";
import CopyButton from "../../../CopyButton";
import {
  Dialog,
  Icon,
  Overlay,
  RoomTools,
  ScreenTitle,
  TopBar,
} from "../../ui/ui";
import { useIsMobile } from "../../ui/useIsMobile";

export type LobbyProps = {
  view: VersusRoomView;
  send: VersusSend;
  onLeave: () => void;
  chat: ReactNode;
};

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
  // Hidden to begin with, so a shared screen doesn't give the room away.
  const [isHidden, setIsHidden] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [kicking, setKicking] = useState<VersusPlayer | null>(null);
  const [error, setError] = useState("");
  const isMobile = useIsMobile();
  const { players, settings, code } = view;
  const me = players.find((player) => player.id === view.me.id);
  const isHost = me?.isHost === true;
  const connected = players.filter((player) => player.status === "connected");
  const waiting = connected.filter((player) => !player.isHost && !player.ready);
  const hasEnough = connected.length >= 2;
  // The invite card has the link then.
  const isAlone = players.length === 1;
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
      ? waiting.length === 1
        ? `Waiting for ${waiting[0]?.nickname} to ready up`
        : "Waiting for everyone to be ready"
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
      <ScreenTitle>Lobby</ScreenTitle>
      <TopBar>
        <span className="vs-brand">Infinite LoLdle</span>
        <span className="vs-muted">Versus</span>
        <RoomTools />
      </TopBar>
      <div className="vs-page">
        <div className="vs-panel vs-code">
          <div className="vs-code__room">
            <span className="vs-muted">Room code</span>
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
            {!isAlone && (
              <ShareButton url={link} className="vs-btn vs-btn--gold" />
            )}
            <CopyButton text={code} label="Copy code" className="vs-btn" />
            {!isAlone && (
              <CopyButton
                text={link}
                label="Copy invite link"
                className="vs-btn vs-btn--outline"
              />
            )}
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
            {isAlone && (
              <section className="vs-panel vs-invite">
                <h2>Invite players to start</h2>
                <p className="vs-muted">Send this link to your friends.</p>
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
                <ShareButton url={link} className="vs-btn vs-btn--block" />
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
                      isHost && !player.isHost ? () => setKicking(player) : null
                    }
                  />
                ))}
                {Array.from(
                  { length: MAX_PLAYERS - players.length },
                  (_, index) => {
                    const slot = players.length + index;
                    return slot < lockedFrom ? (
                      <li key={slot} className="vs-slot vs-slot--open">
                        <span>Open slot</span>
                      </li>
                    ) : (
                      <li key={slot} className="vs-slot vs-slot--locked">
                        <Icon name="lock" />
                        <span>{`Slot ${slot + 1} locked`}</span>
                      </li>
                    );
                  },
                )}
              </ul>
            </section>

            <div className="vs-start">
              {isHost ? (
                <>
                  <button
                    type="button"
                    className={`vs-btn vs-btn--gold vs-btn--large${reason === null ? " vs-btn--pulse" : ""}`}
                    disabled={reason !== null}
                    aria-describedby={reason ? "vs-start-reason" : undefined}
                    onClick={() => run(send("game:start", {}))}
                  >
                    Start game
                  </button>
                  {reason && (
                    <span id="vs-start-reason" className="vs-muted">
                      {reason}
                    </span>
                  )}
                  {hasEnough && waiting.length > 0 && (
                    <button
                      type="button"
                      className="vs-btn vs-btn--outline vs-btn--large vs-start__force"
                      onClick={() => run(send("game:start", { force: true }))}
                    >
                      <Icon name="fast_forward" /> Start anyway
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className={`vs-btn vs-btn--large vs-ready${me?.ready ? " vs-ready--on" : " vs-btn--gold vs-btn--pulse"}`}
                    onClick={() =>
                      run(send("room:ready", { ready: !me?.ready }))
                    }
                  >
                    {me?.ready ? (
                      <>
                        <Icon name="check_circle" />
                        <span>You&apos;re ready</span>
                        <small>Press to cancel</small>
                      </>
                    ) : (
                      <>
                        <Icon name="bolt" /> Ready up
                      </>
                    )}
                  </button>
                  <span className="vs-muted">
                    {me?.ready
                      ? "Waiting for the host to start"
                      : "Ready up so the host can start"}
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
        <Dialog
          className="vs-sheet"
          label="Room settings"
          onClose={() => setIsEditing(false)}
        >
          <TopBar>
            <span className="vs-brand">Room settings</span>
          </TopBar>
          <div className="vs-sheet__body">
            {form}
            {error && (
              <p className="vs-error" role="alert">
                {error}
              </p>
            )}
            <button
              type="button"
              className="vs-btn vs-btn--gold vs-btn--block mt-4"
              onClick={() => setIsEditing(false)}
            >
              Back to lobby
            </button>
          </div>
        </Dialog>
      )}

      {kicking && (
        <Overlay
          title={`Remove ${kicking.nickname}?`}
          role="alertdialog"
          onClose={() => setKicking(null)}
        >
          <p className="vs-muted">
            They can come back with the room code or the invite link.
          </p>
          <div className="vs-inline vs-overlay__actions">
            <button
              type="button"
              className="vs-btn vs-btn--gold"
              onClick={() => setKicking(null)}
            >
              Keep
            </button>
            <button
              type="button"
              className="vs-btn vs-btn--danger"
              onClick={() => {
                run(send("room:kick", { playerId: kicking.id }));
                setKicking(null);
              }}
            >
              Remove
            </button>
          </div>
        </Overlay>
      )}
    </>
  );
}
