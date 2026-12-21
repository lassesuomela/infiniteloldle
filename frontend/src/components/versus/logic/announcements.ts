import type { VersusRoomView } from "../../../types/versus";
import { joinNames, MODE_TITLES, systemLine } from "./messages";
import { firstSolver } from "./standings";

// Said by the chat or the screen itself.
const SKIPPED = new Set(["round_started", "time_up"]);

function phaseLine(room: VersusRoomView, previous: VersusRoomView): string {
  const { round } = room;
  switch (room.phase) {
    case "preparing_round":
      return previous.phase === "lobby" ? "The game is starting." : "";
    case "in_round": {
      if (!round) return "";
      const start =
        round.startsAt === null
          ? ""
          : ` Starts in ${Math.max(Math.ceil((round.startsAt - room.serverNow) / 1000), 0)} seconds.`;
      return `Round ${round.number} of ${round.total}, ${MODE_TITLES[round.mode]}.${start}`;
    }
    case "round_end": {
      const summary = room.history[room.history.length - 1];
      if (!summary) return "";
      const winner = firstSolver(summary);
      return `Round ${summary.number} is over. ${
        winner ? `${winner.nickname} solved it first.` : "Nobody solved it."
      } The answer was ${summary.answer.name}.`;
    }
    case "game_end": {
      const top = room.finalStandings[0];
      return `Game over. ${
        top && top.score > 0
          ? `${top.nickname} wins with ${top.score} ${top.score === 1 ? "point" : "points"}.`
          : "No winner."
      }`;
    }
    case "lobby":
      return "Back in the lobby.";
  }
}

// What a screen reader should be told when one snapshot replaces another.
export function announcement(
  previous: VersusRoomView | null,
  next: VersusRoomView,
): string {
  if (!previous || previous.code !== next.code) return "";
  const lines: string[] = [];

  if (previous.phase !== next.phase) lines.push(phaseLine(next, previous));

  if (!previous.pause && next.pause) {
    const names = next.pause.waitingFor.map((waiting) => waiting.nickname);
    lines.push(
      names.length > 0
        ? `Game paused. ${joinNames(names)} lost connection.`
        : "Game paused.",
    );
  } else if (previous.pause && !next.pause) {
    lines.push("Game resumed.");
  }

  if (!previous.me.answer && next.me.answer) {
    const points = next.me.points ?? 0;
    lines.push(
      `You solved it, for ${points} ${points === 1 ? "point" : "points"}.`,
    );
  }
  for (const made of next.me.guesses.slice(previous.me.guesses.length)) {
    if (!made.correct) lines.push(`${made.guess} is not it.`);
  }

  const seen = previous.chat[previous.chat.length - 1]?.id ?? 0;
  for (const entry of next.chat) {
    if (entry.id <= seen || entry.kind !== "system") continue;
    if (!SKIPPED.has(entry.event)) lines.push(`${systemLine(entry)}.`);
  }

  return lines.filter(Boolean).join(" ");
}
