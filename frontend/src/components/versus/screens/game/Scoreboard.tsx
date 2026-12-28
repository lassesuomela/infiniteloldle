import type {
  VersusPlayer,
  VersusRoomView,
  VersusScoring,
} from "../../../../types/versus";
import { elapsedSeconds, tries } from "../../logic/messages";
import { Icon } from "../../ui/ui";

function statusOf(player: VersusPlayer, scoring: VersusScoring): string {
  if (player.status === "away") return "Left the round";
  if (player.status === "disconnected") return "Disconnected";
  if (player.solvedInMs === null) return `Guessing · ${tries(player.tries)}`;
  return scoring === "first"
    ? "Got it first"
    : `Solved · ${elapsedSeconds(player.solvedInMs)} s`;
}

// Shown where the status text has no room, so colour isn't the only sign.
function statusIcon(player: VersusPlayer): string | null {
  if (player.status !== "connected") return "wifi_off";
  return player.solvedInMs === null ? null : "check_circle";
}

export default function Scoreboard({ view }: { view: VersusRoomView }) {
  return (
    <ul className="vs-scoreboard" aria-label="Scoreboard">
      {view.players.map((player) => {
        const isMe = player.id === view.me.id;
        const icon = statusIcon(player);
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
                {icon && (
                  <span className="vs-score__icon">
                    <Icon name={icon} />
                  </span>
                )}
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
