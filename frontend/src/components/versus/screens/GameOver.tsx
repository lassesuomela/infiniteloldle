import { useState } from "react";
import type {
  VersusEndReason,
  VersusRoomView,
  VersusRoundSummary,
  VersusSend,
  VersusStanding,
} from "../../../types/versus";
import { actionMessage, elapsedSeconds, MODE_NAMES } from "../logic/messages";
import { formatClock } from "../logic/roundClock";
import { bestRound, firstSolver, ordinal, roundsWon } from "../logic/standings";
import CopyButton from "../../CopyButton";
import { Icon, RoomTools, ScreenTitle, TopBar } from "../ui/ui";
import { useIsMobile } from "../ui/useIsMobile";

export type GameOverProps = {
  view: VersusRoomView;
  send: VersusSend;
  onLeave: () => void;
};

const END_REASONS: Record<VersusEndReason, string | null> = {
  completed: null,
  not_enough_players: "not enough players were left",
  content_unavailable: "the next round couldn't be loaded",
};

const clock = (ms: number) => formatClock(elapsedSeconds(ms) * 1000);

const rounds = (count: number) =>
  `${count} ${count === 1 ? "round" : "rounds"}`;

function resultText(standings: VersusStanding[], played: number): string {
  return [
    `Infinite LoLdle Versus, ${rounds(played)}`,
    ...standings.map(
      (player, index) => `${index + 1}. ${player.nickname} ${player.score}`,
    ),
    `${window.location.origin}/game/versus`,
  ].join("\n");
}

function RoundTable({
  history,
  players,
  meId,
}: {
  history: VersusRoundSummary[];
  players: VersusStanding[];
  meId: number;
}) {
  return (
    <div className="vs-scroll">
      <table className="vs-table" aria-label="Round by round">
        <thead>
          <tr>
            <th>#</th>
            <th>Mode</th>
            <th>Answer</th>
            {players.map((player) => (
              <th
                key={player.playerId}
                className={player.playerId === meId ? "vs-num vs-me" : "vs-num"}
              >
                {player.nickname}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {history.map((summary) => {
            const first = firstSolver(summary);
            return (
              <tr key={summary.number}>
                <td>{summary.number}</td>
                <td>{MODE_NAMES[summary.mode]}</td>
                <td>{summary.answer.name}</td>
                {players.map((player) => {
                  const own = summary.results.find(
                    (result) => result.playerId === player.playerId,
                  );
                  const isFirst =
                    own?.solved === true && own.elapsedMs === first?.elapsedMs;
                  return (
                    <td
                      key={player.playerId}
                      className={
                        player.playerId === meId ? "vs-num vs-me" : "vs-num"
                      }
                    >
                      {own?.solved ? (
                        <span className={isFirst ? "vs-gold" : undefined}>
                          {own.points}
                        </span>
                      ) : (
                        "–"
                      )}
                      {isFirst && own.elapsedMs !== null && (
                        <small>{`1st · ${clock(own.elapsedMs)}`}</small>
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function RoundWinners({ history }: { history: VersusRoundSummary[] }) {
  return (
    <ol className="vs-winners" aria-label="Round winners">
      {history.map((summary) => {
        const first = firstSolver(summary);
        return (
          <li key={summary.number}>
            <span className="vs-muted">{summary.number}</span>
            <span className="vs-winners__answer">
              {summary.answer.name}
              <small>{MODE_NAMES[summary.mode]}</small>
            </span>
            <span className="vs-winners__who">
              {first?.nickname ?? "Nobody"}
              {first?.elapsedMs != null && (
                <small>{clock(first.elapsedMs)}</small>
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export default function GameOver({ view, send, onLeave }: GameOverProps) {
  const isMobile = useIsMobile();
  const [error, setError] = useState("");
  // Not view.players: the results stay as they were when someone leaves.
  const { finalStandings: players, history, me, endReason } = view;
  const won = roundsWon(history);
  const top = players[0];
  const winner = top && top.score > 0 ? top : null;
  const place = players.findIndex((player) => player.playerId === me.id) + 1;
  const isHost = view.players.some(
    (player) => player.id === me.id && player.isHost,
  );
  const best = bestRound(history, me.id);
  const reason = endReason && END_REASONS[endReason];
  // Second, first, third, as they would stand.
  const podium = [1, 0, 2].flatMap((index) => {
    const player = players[index];
    return player ? [{ player, rank: index + 1 }] : [];
  });

  return (
    <>
      <TopBar>
        <span className="vs-brand">{`Game over · ${rounds(history.length)}`}</span>
        <div className="vs-topbar__end">
          <CopyButton
            text={resultText(players, history.length)}
            label="Copy result"
            className="vs-btn"
          />
          <button
            type="button"
            className="vs-btn vs-btn--danger"
            onClick={onLeave}
          >
            Leave
          </button>
          {isHost && (
            <button
              type="button"
              className="vs-btn vs-btn--gold"
              onClick={() => {
                void send("game:lobby", {}).then((reply) => {
                  setError(reply.ok ? "" : actionMessage(reply.error));
                });
              }}
            >
              Play again
            </button>
          )}
          <RoomTools />
        </div>
      </TopBar>

      <ScreenTitle>Game over</ScreenTitle>
      <div className="vs-page">
        {error && (
          <p className="vs-error vs-center" role="alert">
            {error}
          </p>
        )}
        <div className="vs-winner">
          {winner ? (
            <>
              <p className="vs-muted">Winner</p>
              <h1>{winner.nickname}</h1>
              <p className="vs-muted">
                {`${winner.score} points · won ${won.get(winner.playerId) ?? 0} of ${rounds(history.length)}`}
              </p>
            </>
          ) : (
            <h1>No winner</h1>
          )}
          {reason && (
            <p className="vs-warn">{`The game ended early: ${reason}.`}</p>
          )}
          {!isHost && (
            <p className="vs-muted">The host can start another game.</p>
          )}
        </div>

        {winner && (
          <div className="vs-podium" aria-hidden="true">
            {podium.map(({ player, rank }) => (
              <div key={player.playerId} className={`vs-podium__${rank}`}>
                {rank === 1 && <Icon name="crown" />}
                <span>{player.nickname}</span>
                <div>
                  <strong>{rank}</strong>
                  <small>{player.score}</small>
                </div>
              </div>
            ))}
          </div>
        )}

        {place > 0 && (
          <p className="vs-center">
            {`You placed ${ordinal(place)}.${
              best
                ? ` Your best round: Round ${best.number}, ${best.name}, solved in ${elapsedSeconds(best.elapsedMs)} s.`
                : ""
            }`}
          </p>
        )}

        <div className="vs-results">
          <section>
            <h2>Standings</h2>
            <table className="vs-table" aria-label="Standings">
              <thead>
                <tr>
                  <th>Place</th>
                  <th>Player</th>
                  <th className="vs-num">Rounds won</th>
                  <th className="vs-num">Points</th>
                </tr>
              </thead>
              <tbody>
                {players.map((player, index) => (
                  <tr
                    key={player.playerId}
                    className={player.playerId === me.id ? "vs-me" : undefined}
                  >
                    <td>
                      <strong>{index + 1}</strong>
                    </td>
                    <td>
                      {player.nickname}
                      {player.playerId === me.id && <small>you</small>}
                    </td>
                    <td className="vs-num">{won.get(player.playerId) ?? 0}</td>
                    <td className="vs-num">
                      <strong>{player.score}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section>
            <h2>{isMobile ? "Round winners" : "Round by round"}</h2>
            {history.length === 0 ? (
              <p className="vs-muted">No rounds were played.</p>
            ) : isMobile ? (
              <RoundWinners history={history} />
            ) : (
              <RoundTable history={history} players={players} meId={me.id} />
            )}
          </section>
        </div>
      </div>
    </>
  );
}
