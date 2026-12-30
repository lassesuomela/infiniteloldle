import { type ReactNode, useState } from "react";
import type {
  VersusEndReason,
  VersusRoomView,
  VersusRoundSummary,
  VersusSend,
  VersusStanding,
} from "../../../types/versus";
import {
  actionMessage,
  elapsedSeconds,
  MODE_NAMES,
  roundCount,
} from "../logic/messages";
import { formatClock } from "../logic/roundClock";
import {
  bestRound,
  firstSolver,
  leaders,
  ordinal,
  placings,
  roundsWon,
} from "../logic/standings";
import CopyButton from "../../CopyButton";
import { Icon, ScreenTitle, TopBar } from "../ui/ui";
import { useIsMobile } from "../ui/useIsMobile";

export type GameOverProps = {
  view: VersusRoomView;
  send: VersusSend;
  onLeave: () => void;
  chat: ReactNode;
};

const END_REASONS: Record<VersusEndReason, string | null> = {
  completed: null,
  not_enough_players: "not enough players were left",
  content_unavailable: "the next round couldn't be loaded",
};

const WAITING_FOR_HOST = "Waiting for the host to go back to the lobby.";

const clock = (ms: number) => formatClock(elapsedSeconds(ms) * 1000);

const PODIUM_SIZE = 3;

const nameList = (players: VersusStanding[]) =>
  [
    players
      .slice(0, -1)
      .map((player) => player.nickname)
      .join(", "),
    ...players.slice(-1).map((player) => player.nickname),
  ].join(" and ");

function resultText(
  standings: VersusStanding[],
  places: number[],
  played: number,
): string {
  return [
    `Infinite LoLdle Versus, ${roundCount(played)}`,
    ...standings.map(
      (player, index) => `${places[index]}. ${player.nickname} ${player.score}`,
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
                <td>
                  {summary.answer.name}
                  {!first && (
                    <small className="vs-table__note">Time ran out</small>
                  )}
                </td>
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
              {!first && <small>Time ran out</small>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export default function GameOver({ view, send, onLeave, chat }: GameOverProps) {
  const isMobile = useIsMobile();
  const [error, setError] = useState("");
  const [isRoundsOpen, setIsRoundsOpen] = useState(false);
  // Not view.players: the results stay as they were when someone leaves.
  const { finalStandings: players, history, me, endReason } = view;
  const won = roundsWon(history);
  const places = placings(players.map(({ score }) => score));
  const winners = leaders(players);
  const [winner] = winners;
  const isTie = winners.length > 1;
  const place = places[players.findIndex(({ playerId }) => playerId === me.id)];
  const isPlaceShared = places.filter((other) => other === place).length > 1;
  const isHost = view.players.some(
    (player) => player.id === me.id && player.isHost,
  );
  const roundsHeading = isMobile ? "Round winners" : "Round by round";
  const best = bestRound(history, me.id);
  const reason = endReason && END_REASONS[endReason];
  // Second, first, third, as they would stand.
  const podium = [1, 0, 2].flatMap((index) => {
    const player = players[index];
    return player ? [{ player, rank: places[index] ?? index + 1 }] : [];
  });

  return (
    <>
      <TopBar>
        <span className="vs-brand">{`Game over · ${roundCount(history.length)}`}</span>
        <div className="vs-topbar__end">
          {!isHost && !isMobile && (
            <span className="vs-muted">{WAITING_FOR_HOST}</span>
          )}
          <CopyButton
            text={resultText(players, places, history.length)}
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
              Back to lobby
            </button>
          )}
        </div>
      </TopBar>

      <ScreenTitle>Game over</ScreenTitle>
      <div className="vs-page">
        <div className="vs-game vs-game--chat">
          <div className="vs-game__main">
            {error && (
              <p className="vs-error vs-center" role="alert">
                {error}
              </p>
            )}
            <div className="vs-winner">
              {winner ? (
                <>
                  {!isTie && <p className="vs-muted">Winner</p>}
                  <h1>{isTie ? "Tie" : winner.nickname}</h1>
                  {isTie && <p>{nameList(winners)}</p>}
                  <p className="vs-muted">
                    {`${winner.score} ${winner.score === 1 ? "point" : "points"} ${isTie ? "each" : `· won ${won.get(winner.playerId) ?? 0} of ${roundCount(history.length)}`}`}
                  </p>
                </>
              ) : (
                <h1>No winner</h1>
              )}
              {reason && (
                <p className="vs-warn">{`The game ended early: ${reason}.`}</p>
              )}
              {!isHost && isMobile && (
                <p className="vs-muted">{WAITING_FOR_HOST}</p>
              )}
            </div>

            {winner && winners.length <= PODIUM_SIZE && (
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

            {winner && place !== undefined && (
              <div className="vs-center vs-you">
                <p>
                  <strong>{`You placed ${ordinal(place)}${isPlaceShared ? " (tied)" : ""}`}</strong>
                </p>
                {best && (
                  <p className="vs-muted">
                    {`Your best round: Round ${best.number}, ${best.name}, solved in ${clock(best.elapsedMs)}`}
                  </p>
                )}
              </div>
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
                        className={
                          player.playerId === me.id ? "vs-me" : undefined
                        }
                      >
                        <td>
                          <strong>{winner ? places[index] : "–"}</strong>
                        </td>
                        <td>
                          {player.nickname}
                          {player.playerId === me.id && <small>you</small>}
                        </td>
                        <td className="vs-num">
                          {won.get(player.playerId) ?? 0}
                        </td>
                        <td className="vs-num">
                          <strong>{player.score}</strong>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>

              <section>
                {history.length === 0 ? (
                  <>
                    <h2>{roundsHeading}</h2>
                    <p className="vs-muted">No rounds were played.</p>
                  </>
                ) : (
                  <>
                    <h2>
                      <button
                        type="button"
                        className="vs-collapse"
                        aria-expanded={isRoundsOpen}
                        aria-controls="vs-rounds"
                        onClick={() => setIsRoundsOpen(!isRoundsOpen)}
                      >
                        {roundsHeading}
                        <Icon
                          name={isRoundsOpen ? "expand_less" : "expand_more"}
                        />
                      </button>
                    </h2>
                    {isRoundsOpen && (
                      <div id="vs-rounds">
                        {isMobile ? (
                          <RoundWinners history={history} />
                        ) : (
                          <RoundTable
                            history={history}
                            players={players}
                            meId={me.id}
                          />
                        )}
                      </div>
                    )}
                  </>
                )}
              </section>
            </div>
          </div>
          <aside className="vs-game__chat">{chat}</aside>
        </div>
      </div>
    </>
  );
}
