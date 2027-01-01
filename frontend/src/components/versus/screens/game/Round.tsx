import { useState } from "react";
import type {
  VersusRoomView,
  VersusRound,
  VersusRoundAsset,
  VersusSend,
} from "../../../../types/versus";
import GuessImage from "../../../games/components/ui/GuessImage";
import {
  elapsedSeconds,
  guessMessage,
  MODE_DESCRIPTIONS,
  SCORING_NAMES,
  tries,
} from "../../logic/messages";
import {
  answerImage,
  ModeGuesses,
  ModePicker,
  presentations,
} from "../../ui/modes";
import {
  extraBlur,
  formatClock,
  remainingMs,
  roundNow,
  secondsUntil,
  sharpness,
} from "../../logic/roundClock";
import { ordinal } from "../../logic/standings";
import { Icon, ModeChip, Progress, RoomTools, TopBar } from "../../ui/ui";
import type { VersusPicture } from "../../connection/versusReducer";

const hasStarted = (round: VersusRound, now: number): boolean =>
  round.startsAt !== null && now >= round.startsAt;

export function RoundBar({
  view,
  now,
  onLeave,
}: {
  view: VersusRoomView;
  now: number;
  onLeave?: () => void;
}) {
  const { round, pause, settings } = view;
  if (!round) {
    return (
      <TopBar>
        <RoomTools {...(onLeave && { onLeave })} />
      </TopBar>
    );
  }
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
        {SCORING_NAMES[settings.scoring]}
      </span>
      {isRunning && (
        <div className="vs-topbar__end">
          {pause && (
            <>
              <Icon name="pause" />
              <span className="vs-muted">
                {left === null ? "Paused" : "Timer paused at"}
              </span>
            </>
          )}
          {left === null ? (
            !pause && <span className="vs-muted">No time limit</span>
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
      <RoomTools {...(onLeave && { onLeave })} />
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
        <img src={answerImage(round.mode, answer)} alt={answer.name} />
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
        The round ends when everyone solves it or the timer runs out.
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

type PictureProps = {
  asset: VersusRoundAsset | null;
  picture: VersusPicture | null;
  isHidden: boolean;
};

function Guessing({
  view,
  round,
  asset,
  picture,
  isHidden,
  send,
  now,
}: {
  view: VersusRoomView;
  round: VersusRound;
  send: VersusSend;
  now: number;
} & PictureProps) {
  const [error, setError] = useState("");
  const presentation = presentations[round.mode];
  const shown = picture?.roundId === round.id ? picture : null;
  const maxBlur =
    asset?.roundId === round.id && asset.asset.kind === "sealed"
      ? asset.asset.maxBlur
      : 0;
  const sharp = sharpness(
    round.startsAt,
    view.settings.timeLimitSec,
    roundNow(view.pause, now),
  );
  const isBlocky = view.settings.blur === "blocky";
  // The server holds back sharper stages; this only smooths the steps between
  // them, as a share of the picture's width (its container). Blocks stay steps.
  const blur =
    shown && !isBlocky ? extraBlur(maxBlur * (1 - sharp), shown.blur) : 0;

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
            {isHidden ? (
              <div className="vs-image__hidden">
                <Icon name="pause" />
                <span>Picture hidden while paused</span>
              </div>
            ) : (
              shown && (
                <div
                  className={
                    isBlocky && shown.blur > 0
                      ? "vs-image__frame vs-image__frame--blocky"
                      : "vs-image__frame"
                  }
                >
                  <GuessImage
                    id={presentation.image.id}
                    alt={presentation.image.alt}
                    src={shown.src}
                    guessCount={0}
                    blurLength={`${(blur * 100).toFixed(3)}cqw`}
                    isSolved={false}
                    ignoreOwnSettings
                  />
                </div>
              )
            )}
          </div>
          <div className="vs-sharpening vs-muted">
            <small>Sharpens over time</small>
            <Progress value={sharp} />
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
  picture,
  isHidden,
  send,
  now,
}: {
  view: VersusRoomView;
  send: VersusSend;
  now: number;
} & PictureProps) {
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
      picture={picture}
      isHidden={isHidden}
      send={send}
      now={now}
    />
  );
}
