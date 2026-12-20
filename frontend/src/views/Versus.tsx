import "../styles/Versus.css";

import { useEffect } from "react";
import { Helmet } from "react-helmet-async";
import { useNavigate, useParams } from "react-router-dom";
import Chat from "../components/versus/Chat";
import GameOver from "../components/versus/GameOver";
import GameScreen from "../components/versus/GameScreen";
import Hub from "../components/versus/Hub";
import Lobby from "../components/versus/Lobby";
import Notice from "../components/versus/Notice";
import { ReconnectOverlay } from "../components/versus/Pause";
import { useServerNow } from "../components/versus/useServerNow";
import { useVersusSocket } from "../components/versus/useVersusSocket";
import type { VersusExit } from "../components/versus/versusReducer";

const EXITS: Record<VersusExit, { title: string; text: string }> = {
  kicked: {
    title: "You were removed from the room",
    text: "The host removed you from the room.",
  },
  room_closed: {
    title: "Room closed",
    text: "This room no longer exists. Rooms close when everyone has left.",
  },
  replaced: {
    title: "Versus is open in another tab",
    text: "Only one tab can play at a time.",
  },
  unauthorized: {
    title: "Your player profile wasn't accepted",
    text: "Reload the page to set it up again.",
  },
};

const PAGE_URL = "https://www.infiniteloldle.com/game/versus";
const PAGE_TITLE =
  "Infinite LoLdle - Multiplayer LoL guessing game with friends";
const PAGE_DESCRIPTION =
  "Play LoLdle with friends. 2 to 8 players race to guess League of Legends champions, splash arts, abilities and items in real time. Free, no sign-up.";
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
  const { state, joining, joinError, send } = versus;
  const { room, exit, connection } = state;
  const now = useServerNow(state.clockOffset, state.receivedAt);
  const ownNow = now - state.clockOffset;
  const isInRoom = room !== null;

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

  const content = () => {
    if (!hasProfile) {
      if (!isBeingCreated()) {
        return (
          <Notice
            title="You need a player profile to play versus."
            text="Create one from the settings button in the header."
          />
        );
      }
      // A first visitor, crawlers included, reads the page in the meantime.
      return code === undefined ? (
        <Hub
          isSettingUp
          isBusy={false}
          error={null}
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
        <Notice {...EXITS[exit]}>
          {exit === "unauthorized" ? (
            <button
              type="button"
              className="vs-btn vs-btn--gold"
              onClick={() => window.location.reload()}
            >
              Reload
            </button>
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
          </Notice>
        );
      }
      return joining ? (
        <Notice title="Joining the room…" text="One moment." />
      ) : (
        <Hub
          isBusy={versus.isBusy}
          error={joinError}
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
      return <GameOver view={room} send={send} onLeave={versus.leave} />;
    }
    return (
      <GameScreen
        view={room}
        asset={state.asset}
        picture={state.picture}
        isReconnecting={connection === "reconnecting"}
        send={send}
        now={now}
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
      {room && connection === "reconnecting" && state.disconnectedAt && (
        <ReconnectOverlay
          disconnectedAt={state.disconnectedAt}
          attempt={state.attempt}
          isPlaying={room.phase !== "lobby" && room.phase !== "game_end"}
          now={ownNow}
        />
      )}
    </div>
  );
}
