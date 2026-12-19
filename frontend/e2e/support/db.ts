import { execFileSync } from "node:child_process";
import { resolveE2EEnv } from "./env";

export type UserRow = {
  id: number;
  nickname: string;
  currentChampion: number;
  currentSplashSkinId: number | null;
  currentAbilityId: number | null;
  currentItemId: number | null;
  currentOldItemId: number | null;
};

const AGENT_CONTAINER_PREFIX = "loldle-agent-";
// The backend issues 46 random bytes as base64: 62 characters plus "==" padding.
const TOKEN_PATTERN = /^[A-Za-z0-9+/]{62}[A-Za-z0-9+/=]{2}$/;

export function querySql(
  sql: string,
  options?: { container?: string; password?: string },
): string[][] {
  const container =
    options?.container ?? resolveE2EEnv(process.env).mysqlContainer;
  if (!container.startsWith(AGENT_CONTAINER_PREFIX)) {
    throw new Error(
      `querySql only reads the throwaway agent DB: container must start with "${AGENT_CONTAINER_PREFIX}", got "${container}"`,
    );
  }
  // The mysql client also ends a statement at "\g" and runs commands such as "\!" (shell) from -e text.
  if (!/^\s*SELECT\s/i.test(sql) || sql.includes(";") || sql.includes("\\")) {
    throw new Error(
      "querySql only runs a single SELECT statement, without ';' or mysql client '\\' commands",
    );
  }
  const password =
    options?.password ?? resolveE2EEnv(process.env).mysqlPassword;

  let output: string;
  try {
    output = execFileSync(
      "docker",
      [
        "exec",
        container,
        "mysql",
        "-uroot",
        `-p${password}`,
        "-N",
        "-B",
        "loldle",
        "-e",
        sql,
      ],
      { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    );
  } catch (error) {
    const stderr =
      error instanceof Error && "stderr" in error ? String(error.stderr) : "";
    throw new Error(
      `querySql failed in ${container} (is the stack up? run scripts/agent/agent-stack.sh e2e): ${stderr.trim()}`,
    );
  }

  return output
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => line.split("\t"));
}

function toInt(column: string, value: string | undefined): number {
  if (value === undefined || value === "NULL") {
    throw new Error(`users.${column} is NULL`);
  }
  return Number(value);
}

function toNullableInt(value: string | undefined): number | null {
  return value === undefined || value === "NULL" ? null : Number(value);
}

export function parseUserRow(row: string[]): UserRow {
  const [id, nickname, currentChampion, splash, ability, item, oldItem] = row;
  return {
    id: toInt("id", id),
    nickname: nickname ?? "",
    currentChampion: toInt("currentChampion", currentChampion),
    currentSplashSkinId: toNullableInt(splash),
    currentAbilityId: toNullableInt(ability),
    currentItemId: toNullableInt(item),
    currentOldItemId: toNullableInt(oldItem),
  };
}

export function findUserByToken(token: string): UserRow | null {
  if (!TOKEN_PATTERN.test(token)) {
    throw new Error("findUserByToken needs a 64-character base64 token");
  }
  const rows = querySql(
    "SELECT id, nickname, currentChampion, currentSplashSkinId, currentAbilityId, currentItemId, currentOldItemId " +
      `FROM users WHERE token = '${token}'`,
  );
  const row = rows[0];
  return row === undefined ? null : parseUserRow(row);
}
