import type {
  VersusRoomView,
  VersusRoundResult,
  VersusRoundSummary,
} from "../../../../types/versus";
import { elapsedSeconds, MODE_TITLES, tries } from "../../logic/messages";
import { answerImage } from "../../ui/modes";
import { formatClock, secondsUntil } from "../../logic/roundClock";
import { firstSolver, ordinal, roundRows } from "../../logic/standings";
import { Icon, Progress, RoomTools, TopBar } from "../../ui/ui";
import type { VersusPicture } from "../../connection/versusReducer";

// Mirrors RULES.nextRoundMs on the server.
const NEXT_ROUND_MS = 15_000;

export function ResultBar({
  view,
  now,
  onLeave,
}: {
  view: VersusRoomView;
  now: number;
  onLeave?: () => void;
}) {
  const { round, nextRoundAt } = view;
  if (!round) {
    return (
      <TopBar>
        <RoomTools {...(onLeave && { onLeave })} />
      </TopBar>
    );
  }
  const next = round.number === round.total ? "Final results" : "Next round";

  return (
    <TopBar>
      <span className="vs-brand">
        <strong>{`Round ${round.number}`}</strong>
        <span className="vs-muted">{` of ${round.total}`}</span>
        <strong> · result</strong>
      </span>
      {nextRoundAt !== null && (
        <div className="vs-topbar__end">
          <span className="vs-muted">
            {`${next} in ${secondsUntil(nextRoundAt, now)} s`}
          </span>
          <Progress value={1 - (nextRoundAt - now) / NEXT_ROUND_MS} />
        </div>
      )}
      <RoomTools {...(onLeave && { onLeave })} />
    </TopBar>
  );
}

const Change = ({ change }: { change: number | null }) => {
  if (!change) return <span className="vs-change">–</span>;
  return (
    <span
      className={`vs-change vs-change--${change > 0 ? "up" : "down"}`}
    >{`${change > 0 ? "▲" : "▼"}${Math.abs(change)}`}</span>
  );
};

function Standings({
  view,
  history,
}: {
  view: VersusRoomView;
  history: VersusRoundSummary[];
}) {
  const isSpeed = view.settings.scoring === "speed";

  return (
    <table className="vs-table">
      <thead>
        <tr>
          <th>Rank</th>
          <th>Player</th>
          <th>This round</th>
          {isSpeed && <th className="vs-num">Time</th>}
          <th className="vs-num">Points</th>
          <th className="vs-num">Total</th>
        </tr>
      </thead>
      <tbody>
        {roundRows(history).map((row) => (
          <tr
            key={row.playerId}
            className={row.playerId === view.me.id ? "vs-me" : undefined}
          >
            <td>
              <strong>{row.rank}</strong>
              <Change change={row.change} />
            </td>
            <td>
              {row.nickname}
              {row.playerId === view.me.id && <small>you</small>}
            </td>
            <td className={row.solved ? "vs-good" : "vs-muted"}>
              {row.solveOrder === null
                ? `Not solved · ${tries(row.tries)}`
                : `Solved, ${ordinal(row.solveOrder)}`}
            </td>
            {isSpeed && (
              <td className="vs-num vs-mono">
                {row.elapsedMs === null
                  ? "–"
                  : formatClock(elapsedSeconds(row.elapsedMs) * 1000)}
              </td>
            )}
            <td className="vs-num vs-gold">
              {row.points > 0 ? `+${row.points}` : "0"}
            </td>
            <td className="vs-num">
              <strong>{row.total}</strong>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function FirstWins({
  view,
  summary,
  winner,
}: {
  view: VersusRoomView;
  summary: VersusRoundSummary;
  winner: VersusRoundResult;
}) {
  const { answer, mode } = summary;
  const isMe = winner.playerId === view.me.id;
  const seconds = elapsedSeconds(winner.elapsedMs ?? 0);
  const count = winner.tries > 0 ? ` · ${tries(winner.tries)}` : "";

  return (
    <div className={`vs-victory${isMe ? "" : " vs-victory--lost"}`}>
      <h2>{isMe ? "Victory!" : `${winner.nickname} got it first`}</h2>
      <img src={answerImage(mode, answer.key)} alt={answer.name} />
      <h3>{answer.name}</h3>
      {isMe && <p>You got it first</p>}
      <p>
        {isMe
          ? `Solved in ${seconds} s${count}`
          : `Solved in ${seconds} s · ${winner.nickname} now has ${winner.total} ${winner.total === 1 ? "point" : "points"}`}
      </p>
      {isMe && <p className="vs-points">{`+${winner.points} point`}</p>}
      <ul className="vs-victory__scores">
        {[...view.players]
          .sort((a, b) => b.score - a.score)
          .map((player) => (
            <li key={player.id}>
              <span>
                {player.nickname}
                {player.id === view.me.id && " (you)"}
              </span>
              <strong>{player.score}</strong>
            </li>
          ))}
      </ul>
    </div>
  );
}

export default function RoundResult({
  view,
  picture,
}: {
  view: VersusRoomView;
  picture: VersusPicture | null;
}) {
  const { history, round, settings } = view;
  const summary = history[history.length - 1];
  if (!summary) return null;
  const { answer, mode } = summary;
  const winner = firstSolver(summary);
  // The round's own picture, now sharp, where the sprite alone would lose it.
  const shown =
    (mode === "splash" && picture && picture.roundId === round?.id
      ? picture.src
      : null) ?? answerImage(mode, answer.key);

  if (!winner) {
    return (
      <>
        <div className="vs-panel vs-answer">
          <img src={shown} alt={answer.name} />
          <div>
            <p className="vs-warn">
              <Icon name="timer" /> Time ran out
            </p>
            <h2>Nobody got it</h2>
            <p>{`The answer was ${answer.name}`}</p>
            <p className="vs-muted">
              No points this round. Standings stay the same.
            </p>
          </div>
        </div>
        <Standings view={view} history={history} />
      </>
    );
  }

  if (settings.scoring === "first") {
    return <FirstWins view={view} summary={summary} winner={winner} />;
  }

  return (
    <>
      <div className="vs-answer">
        <img src={shown} alt={answer.name} />
        <div>
          <p className="vs-muted">The answer was</p>
          <h2>{answer.name}</h2>
          <p className="vs-muted">
            {[MODE_TITLES[mode], answer.title].filter(Boolean).join(" · ")}
          </p>
          <p>
            <Icon name="crown" />{" "}
            {`${winner.nickname} solved it first, in ${elapsedSeconds(winner.elapsedMs ?? 0)} s`}
          </p>
        </div>
      </div>
      <Standings view={view} history={history} />
    </>
  );
}
