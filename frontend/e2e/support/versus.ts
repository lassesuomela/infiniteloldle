import { execFileSync } from "node:child_process";

// Only ever the throwaway stack's Redis, and only GET.
const CONTAINER = "loldle-agent-redis";
const ROOM_CODE = /^[A-Z0-9]{8}$/;

type Snapshot = {
  room: {
    phase: string;
    round: { number: number; answer: { name: string } } | null;
  };
};

// The answer of the given round, or null until that round is open for guesses.
export function roundAnswer(code: string, number: number): string | null {
  if (!ROOM_CODE.test(code)) throw new Error(`Not a room code: ${code}`);
  const value = execFileSync(
    "docker",
    ["exec", CONTAINER, "redis-cli", "GET", `versus:room:${code}`],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  ).trim();
  if (value === "") return null;
  const { room } = JSON.parse(value) as Snapshot;
  return room.phase === "in_round" && room.round?.number === number
    ? room.round.answer.name
    : null;
}
