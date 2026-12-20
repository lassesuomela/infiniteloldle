import { useState } from "react";
import type {
  VersusRoomView,
  VersusRound,
  VersusRoundAsset,
  VersusSend,
} from "../../types/versus";
import GuessImage from "../games/components/ui/GuessImage";
import { assetSrc } from "./assets";
import {
  elapsedSeconds,
  guessMessage,
  MODE_DESCRIPTIONS,
  tries,
} from "./messages";
import { answerImage, ModeGuesses, ModePicker, presentations } from "./modes";
import {
  formatClock,
  remainingMs,
  roundNow,
  secondsUntil,
  sharpness,
} from "./roundClock";
import { ordinal } from "./standings";
import { Icon, ModeChip, Progress, TopBar } from "./ui";

const hasStarted = (round: VersusRound, now: number): boolean =>
  round.startsAt !== null && now >= round.startsAt;

export function RoundBar({ view, now }: { view: VersusRoomView; now: number }) {
  const { round, pause, settings } = view;
  if (!round) return <TopBar>{null}</TopBar>;
  const at = roundNow(pause, now);
  const left = remainingMs(round.endsAt, at);
  const isRunning = view.phase === "in_round" && hasStarted(round, at);

  return (
    <TopBar>
      <span className="vs-brand">
        <strong>{`Round ${round.number}`}</strong>
        <span className="vs-muted">{` of ${round.total}`}</span>
      </span>
      <ModeChip mode={round.mode} />
      <span className="vs-muted vs-topbar__scoring">
        {settings.scoring === "speed" ? "Speed scoring" : "First correct wins"}
      </span>
      {isRunning && (
        <div className="vs-topbar__end">
          {pause && (
            <>
              <Icon name="pause" />
              <span className="vs-muted">Timer paused at</span>
            </>
          )}
          {left === null ? (
            <span className="vs-muted">No time limit</span>
          ) : (
            <>
              {!pause && settings.timeLimitSec !== null && (
                <Progress value={left / (settings.timeLimitSec * 1000)} />
              )}
              <span
                className="vs-clock vs-mono"
                role="timer"
                aria-label="Time left"
              >
                {formatClock(left)}
              </span>
            </>
          )}
        </div>
      )}
    </TopBar>
  );
}

function SolvedCard({
  view,
  round,
}: {
  view: VersusRoomView;
  round: VersusRound;
}) {
  const { me, players } = view;
  const own = players.find((player) => player.id === me.id);
  const { answer } = me;
  if (!own || !answer) return null;
  const solvedInMs = own.solvedInMs ?? 0;
  const rank =
    1 +
    players.filter(
      (player) => player.solvedInMs !== null && player.solvedInMs < solvedInMs,
    ).length;
  const waiting = players.filter(
    (player) => player.status === "connected" && player.solvedInMs === null,
  ).length;
  const points = me.points ?? 0;

  return (
    <>
      <div className="vs-victory">
        <h2>Solved!</h2>
        <img src={answerImage(round.mode, answer.key)} alt={answer.name} />
        <h3>{answer.name}</h3>
        {answer.title && <p>{answer.title}</p>}
        <p>{`Solved in ${elapsedSeconds(solvedInMs)} s · ${tries(own.tries)}`}</p>
        <p className="vs-points">
          {`+${points} ${points === 1 ? "point" : "points"} · ${ordinal(rank)} to solve`}
        </p>
      </div>
      <p className="vs-center">
        {`Waiting for ${waiting} ${waiting === 1 ? "player" : "players"}`}
      </p>
      <p className="vs-center vs-muted">
        The round ends when everyone solves it or the timer runs out. Chat is
        open to you now.
      </p>
    </>
  );
}

function SolvedBanner({ view }: { view: VersusRoomView }) {
  const others = view.players.filter(
    (player) => player.id !== view.me.id && player.solvedInMs !== null,
  );
  const latest = others.sort(
    (a, b) => (b.solvedInMs ?? 0) - (a.solvedInMs ?? 0),
  )[0];
  if (!latest || latest.solvedInMs === null) return null;
  const done = view.players.filter((p) => p.solvedInMs !== null).length;
  const playing = view.players.filter((p) => p.status === "connected").length;

  return (
    <p className="vs-banner">
      <Icon name="check" />
      {`${latest.nickname} solved it in ${elapsedSeconds(latest.solvedInMs)} s · ${done} of ${playing} done`}
    </p>
  );
}

function Guessing({
  view,
  round,
  asset,
  send,
  now,
}: {
  view: VersusRoomView;
  round: VersusRound;
  asset: VersusRoundAsset | null;
  send: VersusSend;
  now: number;
}) {
  const [error, setError] = useState("");
  const presentation = presentations[round.mode];
  const sharp = sharpness(
    round.startsAt,
    view.settings.timeLimitSec,
    roundNow(view.pause, now),
  );
  const src = asset?.roundId === round.id ? assetSrc(asset.asset) : null;

  const guess = (name: string) => {
    void send("guess:submit", { guess: name }).then((reply) => {
      setError(reply.ok ? "" : guessMessage(reply.error));
    });
  };

  return (
    <>
      <SolvedBanner view={view} />
      <h3 className="vs-center">{presentation.heading}</h3>

      {"image" in presentation ? (
        <>
          <div className={`vs-image vs-image--${round.mode}`}>
            <GuessImage
              id={presentation.image.id}
              alt={presentation.image.alt}
              src={src ?? ""}
              guessCount={0}
              blurEm={1 - sharp}
              isSolved={false}
            />
          </div>
          <div className="vs-sharpening vs-muted">
            <small>Sharpening</small>
            <Progress value={sharp} />
            <small>same for everyone</small>
          </div>
        </>
      ) : (
        <p className="vs-center vs-muted">Only you see your comparisons</p>
      )}

      <div className="vs-picker">
        <ModePicker
          mode={round.mode}
          guessed={view.me.guesses.map((made) => made.guess)}
          onGuess={guess}
        />
        {error && (
          <p className="vs-error" role="alert">
            {error}
          </p>
        )}
      </div>

      <ModeGuesses mode={round.mode} guesses={view.me.guesses} />
    </>
  );
}

export default function Round({
  view,
  asset,
  send,
  now,
}: {
  view: VersusRoomView;
  asset: VersusRoundAsset | null;
  send: VersusSend;
  now: number;
}) {
  const { round } = view;
  if (!round) {
    return <p className="vs-center vs-muted">Loading the round…</p>;
  }
  if (round.startsAt === null) {
    return (
      <div className="vs-countdown">
        <ModeChip mode={round.mode} />
        <p className="vs-muted">Waiting for everyone…</p>
      </div>
    );
  }
  const at = roundNow(view.pause, now);
  if (at < round.startsAt) {
    return (
      <div className="vs-countdown">
        <ModeChip mode={round.mode} />
        <h2>{`Round ${round.number} of ${round.total}`}</h2>
        <p className="vs-muted">{MODE_DESCRIPTIONS[round.mode]}</p>
        <div className="vs-ring" role="timer" aria-label="Starts in">
          <strong>{secondsUntil(round.startsAt, at)}</strong>
        </div>
      </div>
    );
  }
  return view.me.answer ? (
    <SolvedCard view={view} round={round} />
  ) : (
    <Guessing
      key={round.id}
      view={view}
      round={round}
      asset={asset}
      send={send}
      now={now}
    />
  );
}
