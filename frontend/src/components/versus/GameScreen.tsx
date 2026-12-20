import type { ReactNode } from "react";
import type {
  VersusRoomView,
  VersusRoundAsset,
  VersusSend,
} from "../../types/versus";
import { PauseOverlay } from "./Pause";
import Round, { RoundBar } from "./Round";
import RoundResult, { ResultBar } from "./RoundResult";
import Scoreboard from "./Scoreboard";

export type GameScreenProps = {
  view: VersusRoomView;
  asset: VersusRoundAsset | null;
  send: VersusSend;
  // Server time, ticking.
  now: number;
  chat: ReactNode;
};

export default function GameScreen({
  view,
  asset,
  send,
  now,
  chat,
}: GameScreenProps) {
  const isResult = view.phase === "round_end";
  const isHost = view.players.some(
    (player) => player.id === view.me.id && player.isHost,
  );
  // The champion comparisons need the full width.
  const isWide = !isResult && view.round?.mode === "champion";

  return (
    <>
      {isResult ? (
        <ResultBar view={view} now={now} />
      ) : (
        <RoundBar view={view} now={now} />
      )}
      <div className="vs-page">
        {!isResult && <Scoreboard view={view} />}
        <div className={`vs-game${isWide ? " vs-game--wide" : ""}`}>
          <div className="vs-game__main">
            {isResult ? (
              <RoundResult view={view} asset={asset} />
            ) : (
              <Round view={view} asset={asset} send={send} now={now} />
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
