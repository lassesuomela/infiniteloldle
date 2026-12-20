import type {
  VersusPlayer,
  VersusRoomView,
  VersusScoring,
} from "../../types/versus";
import { elapsedSeconds, tries } from "./messages";

function statusOf(player: VersusPlayer, scoring: VersusScoring): string {
  if (player.status === "away") return "Left the round";
  if (player.status === "disconnected") return "Disconnected";
  if (player.solvedInMs === null) return `Guessing · ${tries(player.tries)}`;
  return scoring === "first"
    ? "Got it first"
    : `Solved · ${elapsedSeconds(player.solvedInMs)} s`;
}

export default function Scoreboard({ view }: { view: VersusRoomView }) {
  return (
    <ul className="vs-scoreboard" aria-label="Scoreboard">
      {view.players.map((player) => {
        const isMe = player.id === view.me.id;
        const classes = [
          "vs-score",
          isMe && "vs-score--me",
          player.solvedInMs !== null && "vs-score--solved",
          player.status !== "connected" && "vs-score--gone",
        ];
        return (
          <li key={player.id} className={classes.filter(Boolean).join(" ")}>
            <div>
              <div className="vs-score__name">
                <span>{player.nickname}</span>
                {isMe && <small>you</small>}
              </div>
              <div className="vs-score__status">
                {statusOf(player, view.settings.scoring)}
              </div>
            </div>
            <strong>{player.score}</strong>
          </li>
        );
      })}
    </ul>
  );
}
