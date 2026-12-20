import type { ReactNode } from "react";
import type {
  VersusRoomView,
  VersusRoundAsset,
  VersusSend,
} from "../../../../types/versus";
import { PauseOverlay } from "./Pause";
import type { VersusPicture } from "../../connection/versusReducer";
import Round, { RoundBar } from "./Round";
import RoundResult, { ResultBar } from "./RoundResult";
import Scoreboard from "./Scoreboard";
import { ScreenTitle } from "../../ui/ui";

export type GameScreenProps = {
  view: VersusRoomView;
  asset: VersusRoundAsset | null;
  picture: VersusPicture | null;
  isReconnecting: boolean;
  send: VersusSend;
  // Server time, ticking.
  now: number;
  // Asks first; leaving a running game can't be undone.
  onLeave: () => void;
  chat: ReactNode;
};

export default function GameScreen({
  view,
  asset,
  picture,
  isReconnecting,
  send,
  now,
  onLeave,
  chat,
}: GameScreenProps) {
  const isResult = view.phase === "round_end";
  const isHost = view.players.some(
    (player) => player.id === view.me.id && player.isHost,
  );
  return (
    <>
      <ScreenTitle key={`${view.phase}-${view.round?.number ?? 0}`}>
        {isResult
          ? `Round ${view.round?.number ?? ""} result`
          : `Round ${view.round?.number ?? ""} of ${view.round?.total ?? view.settings.rounds} in play`}
      </ScreenTitle>
      {isResult ? (
        <ResultBar view={view} now={now} onLeave={onLeave} />
      ) : (
        <RoundBar view={view} now={now} onLeave={onLeave} />
      )}
      <div className="vs-page">
        {!isResult && <Scoreboard view={view} />}
        {/* The chat only shows beside a result. */}
        <div className={`vs-game${isResult ? " vs-game--chat" : ""}`}>
          <div className="vs-game__main">
            {isResult ? (
              <RoundResult view={view} picture={picture} />
            ) : (
              <Round
                view={view}
                asset={asset}
                picture={picture}
                // Nobody can guess then, so nobody gets to study the picture.
                isHidden={view.pause !== null || isReconnecting}
                send={send}
                now={now}
              />
            )}
            {view.pause && (
              <PauseOverlay
                pause={view.pause}
                isHost={isHost}
                now={now}
                send={send}
              />
            )}
          </div>
          <aside className="vs-game__chat">{chat}</aside>
        </div>
      </div>
    </>
  );
}
