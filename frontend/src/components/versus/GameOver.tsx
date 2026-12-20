import { useState } from "react";
import type {
  VersusEndReason,
  VersusPlayer,
  VersusRoomView,
  VersusRoundSummary,
  VersusSend,
} from "../../types/versus";
import { actionMessage, elapsedSeconds, MODE_NAMES } from "./messages";
import { formatClock } from "./roundClock";
import {
  bestRound,
  firstSolver,
  leaders,
  ordinal,
  placings,
  roundsWon,
} from "./standings";
import CopyButton from "../CopyButton";
import { Icon, RoomTools, ScreenTitle, TopBar } from "./ui";
import { useIsMobile } from "./useIsMobile";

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

const names = (players: VersusPlayer[]) =>
  players.length < 2
    ? (players[0]?.nickname ?? "")
    : `${players
        .slice(0, -1)
        .map((player) => player.nickname)
        .join(", ")} and ${players[players.length - 1]?.nickname}`;

// The server sends the players in standings order.
function resultText(
  players: VersusPlayer[],
  places: number[],
  played: number,
): string {
  return [
    `Infinite LoLdle Versus, ${rounds(played)}`,
    ...players.map(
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
  players: VersusPlayer[];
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
                key={player.id}
                className={player.id === meId ? "vs-num vs-me" : "vs-num"}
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
                    (result) => result.playerId === player.id,
                  );
                  const isFirst =
                    own?.solved === true && own.elapsedMs === first?.elapsedMs;
                  return (
                    <td
                      key={player.id}
                      className={player.id === meId ? "vs-num vs-me" : "vs-num"}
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
  const { players, history, me, endReason } = view;
  const won = roundsWon(history);
  const places = placings(players);
  const winners = leaders(players);
  const [winner] = winners;
  const tie = winners.length > 1;
  const meIndex = players.findIndex((player) => player.id === me.id);
  const place = places[meIndex] ?? 0;
  const tiedPlace = places.filter((other) => other === place).length > 1;
  const isHost = players[meIndex]?.isHost === true;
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
        <span className="vs-brand">{`Game over · ${rounds(history.length)}`}</span>
        <div className="vs-topbar__end">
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
              <p className="vs-muted">{tie ? "Joint winners" : "Winner"}</p>
              <h1>{tie ? "Tie" : winner.nickname}</h1>
              {tie && <p>{names(winners)}</p>}
              <p className="vs-muted">
                {`${winner.score} points${tie ? " each" : ""} · won ${won.get(winner.id) ?? 0} of ${rounds(history.length)}`}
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
              <div key={player.id} className={`vs-podium__${rank}`}>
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
            {`You placed ${ordinal(place)}${tiedPlace ? " (tied)" : ""}.${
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
                    key={player.id}
                    className={player.id === me.id ? "vs-me" : undefined}
                  >
                    <td>
                      <strong>{places[index]}</strong>
                    </td>
                    <td>
                      {player.nickname}
                      {player.id === me.id && <small>you</small>}
                    </td>
                    <td className="vs-num">{won.get(player.id) ?? 0}</td>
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
