import "../styles/Versus.css";

import { useEffect, useState } from "react";
import { Helmet } from "react-helmet-async";
import { useNavigate, useParams } from "react-router-dom";
import { useServerNow } from "../components/versus/connection/useServerNow";
import { useVersusSocket } from "../components/versus/connection/useVersusSocket";
import type { VersusExit } from "../components/versus/connection/versusReducer";
import { announcement } from "../components/versus/logic/announcements";
import Chat from "../components/versus/screens/Chat";
import GameScreen from "../components/versus/screens/game/GameScreen";
import { ReconnectOverlay } from "../components/versus/screens/game/Pause";
import GameOver from "../components/versus/screens/GameOver";
import Hub from "../components/versus/screens/Hub";
import Lobby from "../components/versus/screens/lobby/Lobby";
import Notice, { JoinAnother } from "../components/versus/screens/Notice";
import { useBackTrap } from "../components/versus/ui/backGuard";
import { Overlay } from "../components/versus/ui/ui";
import type { VersusRoomView } from "../types/versus";

const EXITS: Record<
  VersusExit,
  { title: string; text: string; icon: string; badge: string }
> = {
  kicked: {
    icon: "person_remove",
    badge: "Removed",
    title: "You were removed from the room",
    text: "The host removed you from the room.",
  },
  room_closed: {
    icon: "hourglass_bottom",
    badge: "Timed out",
    title: "Room closed",
    text: "Rooms close after 10 minutes of inactivity. Start a new lobby and share the new code with your group.",
  },
  replaced: {
    icon: "tab",
    badge: "Other tab",
    title: "Versus is open in another tab",
    text: "Only one tab can play at a time.",
  },
  unauthorized: {
    icon: "person_off",
    badge: "Profile error",
    title: "Your player profile wasn't accepted",
    text: "Reload the page to set it up again.",
  },
};

const PAGE_URL = "https://www.infiniteloldle.com/game/versus";
const PAGE_TITLE =
  "Infinite LoLdle - Multiplayer LoL guessing game with friends";
const PAGE_DESCRIPTION =
  "Play Infinite LoLdle with friends. 2 to 10 players race to guess League of Legends champions, splash arts, abilities and items in real time. Free, no sign-up.";
const PAGE_DATA = JSON.stringify({
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: "Infinite LoLdle Versus",
  url: PAGE_URL,
  description: PAGE_DESCRIPTION,
  applicationCategory: "GameApplication",
  operatingSystem: "Web",
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
});

function LeaveDialog({
  phase,
  onStay,
  onLeave,
}: {
  phase: VersusRoomView["phase"];
  onStay: () => void;
  onLeave: () => void;
}) {
  const isGame = phase !== "lobby" && phase !== "game_end";
  const isOver = phase === "game_end";
  return (
    <Overlay
      title={isGame ? "Leave the game?" : "Leave the room?"}
      role="alertdialog"
      onClose={onStay}
    >
      <p className="vs-muted">
        {isGame
          ? "The game goes on without you, and you can't join it again once you've left. With one player left, it ends."
          : isOver
            ? "You can't come back until the host has taken the room back to the lobby."
            : "You can come back with the room code or the invite link while the room is open."}
      </p>
      <div className="vs-inline vs-overlay__actions">
        <button type="button" className="vs-btn vs-btn--gold" onClick={onStay}>
          Stay
        </button>
        <button
          type="button"
          className="vs-btn vs-btn--danger"
          onClick={onLeave}
        >
          Leave
        </button>
      </div>
    </Overlay>
  );
}

// Mirrors the condition NewUser() creates a player under.
const isBeingCreated = () =>
  !!localStorage.getItem("createNewUser") ||
  !localStorage.getItem("userDeleted");

export default function Versus({
  onRoomChange,
}: {
  // The room has its own top bar, so the site's header and footer make way.
  onRoomChange: (isInRoom: boolean) => void;
}) {
  const { code } = useParams();
  const navigate = useNavigate();
  const hasProfile = localStorage.getItem("token") !== null;
  const versus = useVersusSocket({ inviteCode: code, enabled: hasProfile });
  const { state, joining, joinError, createError, send } = versus;
  const { room, exit, connection } = state;
  const now = useServerNow(state.clockOffset, state.receivedAt);
  const ownNow = now - state.clockOffset;
  const isInRoom = room !== null;
  const [isLeaving, setIsLeaving] = useState(false);
  if (isLeaving && !room) setIsLeaving(false);
  const [announced, setAnnounced] = useState<VersusRoomView | null>(null);
  const [message, setMessage] = useState({ text: "", count: 0 });
  if (room !== announced) {
    setAnnounced(room);
    const text = room ? announcement(announced, room) : "";
    if (text) setMessage((last) => ({ text, count: last.count + 1 }));
  }
  // Back asks before it leaves, instead of dropping the player from the room.
  useBackTrap(isInRoom, () => setIsLeaving(true));

  useEffect(() => {
    onRoomChange(isInRoom);
    return () => onRoomChange(false);
  }, [isInRoom, onRoomChange]);

  // A hidden room code must not stay readable in the address bar.
  const isInviteAnswered =
    code !== undefined && (isInRoom || joinError !== null || exit !== null);
  useEffect(() => {
    if (isInviteAnswered) void navigate("/game/versus", { replace: true });
  }, [isInviteAnswered, navigate]);

  // Drops the room code from the address bar too, so it isn't tried again.
  const cancel = () => {
    versus.cancel();
    if (code !== undefined) void navigate("/game/versus", { replace: true });
  };

  const content = () => {
    if (!hasProfile) {
      if (!isBeingCreated()) {
        return (
          <Notice
            title="You need a player profile to play versus"
            text="Create one from the settings button in the header."
          />
        );
      }
      // A first visitor, crawlers included, reads the page in the meantime.
      return code === undefined ? (
        <Hub
          isSettingUp
          isBusy={false}
          joinError={null}
          createError={null}
          onCreate={versus.create}
          onJoin={versus.join}
        />
      ) : (
        <Notice
          title="Setting up your player profile…"
          text="The page reloads when it's ready. Reload it yourself if nothing happens."
        />
      );
    }
    if (exit) {
      return (
        <Notice
          {...EXITS[exit]}
          footer={
            exit === "room_closed" && <JoinAnother onJoin={versus.join} />
          }
        >
          {exit === "unauthorized" ? (
            <button
              type="button"
              className="vs-btn vs-btn--gold"
              onClick={() => window.location.reload()}
            >
              Reload
            </button>
          ) : exit === "room_closed" ? (
            <>
              <button
                type="button"
                className="vs-btn vs-btn--gold"
                onClick={versus.create}
              >
                Create a new lobby
              </button>
              <button type="button" className="vs-btn" onClick={versus.restart}>
                Back to versus
              </button>
            </>
          ) : (
            <button
              type="button"
              className="vs-btn vs-btn--gold"
              onClick={versus.restart}
            >
              {exit === "replaced" ? "Use this tab" : "Back to versus"}
            </button>
          )}
          {exit === "kicked" && (
            <button type="button" className="vs-btn" onClick={versus.create}>
              Create a new lobby
            </button>
          )}
        </Notice>
      );
    }
    if (!room) {
      if (connection === "failed") {
        return (
          <Notice
            title="Can't connect"
            text="The versus server can't be reached. Still trying…"
          >
            <button
              type="button"
              className="vs-btn vs-btn--gold"
              onClick={versus.restart}
            >
              Try again
            </button>
            <button type="button" className="vs-btn" onClick={cancel}>
              Cancel
            </button>
          </Notice>
        );
      }
      return joining ? (
        <Notice title="Joining the room…" text="One moment.">
          <button type="button" className="vs-btn" onClick={cancel}>
            Cancel
          </button>
        </Notice>
      ) : (
        <Hub
          isBusy={versus.isBusy}
          joinError={joinError}
          createError={createError}
          onCreate={versus.create}
          onJoin={versus.join}
        />
      );
    }
    if (room.phase === "lobby") {
      return (
        <Lobby
          view={room}
          send={send}
          onLeave={versus.leave}
          chat={<Chat view={room} send={send} variant="lobby" />}
        />
      );
    }
    if (room.phase === "game_end") {
      return (
        <GameOver
          view={room}
          send={send}
          onLeave={() => setIsLeaving(true)}
          chat={<Chat view={room} send={send} variant="game" />}
        />
      );
    }
    return (
      <GameScreen
        view={room}
        asset={state.asset}
        picture={state.picture}
        isReconnecting={
          connection === "reconnecting" || connection === "rejoining"
        }
        send={send}
        now={now}
        onLeave={() => setIsLeaving(true)}
        chat={<Chat view={room} send={send} variant="game" />}
      />
    );
  };

  return (
    <div className="versus">
      <Helmet>
        <title>{PAGE_TITLE}</title>
        <meta name="description" content={PAGE_DESCRIPTION} />
        <link rel="canonical" href={PAGE_URL} />
        <script type="application/ld+json">{PAGE_DATA}</script>
      </Helmet>
      {content()}
      {/* Said aloud, since a screen reader can't see the screen change. */}
      <output key={message.count} className="vs-sr" aria-live="polite">
        {message.text}
      </output>
      {room && isLeaving && (
        <LeaveDialog
          phase={room.phase}
          onStay={() => setIsLeaving(false)}
          onLeave={() => {
            setIsLeaving(false);
            versus.leave();
          }}
        />
      )}
      {room &&
        (connection === "reconnecting" || connection === "rejoining") &&
        state.disconnectedAt && (
          <ReconnectOverlay
            disconnectedAt={state.disconnectedAt}
            attempt={state.attempt}
            stage={
              room.phase === "lobby"
                ? "lobby"
                : room.phase === "game_end"
                  ? "over"
                  : "playing"
            }
            isRejoining={connection === "rejoining"}
            now={ownNow}
            onLeave={versus.leave}
          />
        )}
    </div>
  );
}
