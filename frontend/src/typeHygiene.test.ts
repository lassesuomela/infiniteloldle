// @vitest-environment node
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));

const ANY_PATTERNS: RegExp[] = [
  /:\s*any\b/,
  /\bas\s+any\b/,
  /<\s*any\s*>/,
  /\bany\s*\[\]/,
  /<\s*any\s*,/,
  /,\s*any\s*>/,
  /\|\s*any\b/,
  /\bany\s*\|/,
];

const ERROR_LINE = /^(.+?)\((\d+),(\d+)\): error (TS\d+): (.*)$/;

interface TscRun {
  spawnError: Error | undefined;
  signal: NodeJS.Signals | null;
  stderr: string;
  errors: { file: string; line: string }[];
  unparsed: string[];
}

const runTsc = (project: string): TscRun => {
  const result = spawnSync(
    process.execPath,
    [
      join(root, "node_modules/typescript/bin/tsc"),
      "--noEmit",
      "-p",
      project,
      "--strict",
      "--noImplicitAny",
      "--pretty",
      "false",
    ],
    { cwd: root, encoding: "utf8" },
  );
  const lines = (result.stdout ?? "")
    .split("\n")
    .filter((l) => l.trim() !== "");
  const errors: TscRun["errors"] = [];
  const unparsed: string[] = [];
  for (const line of lines) {
    const match = ERROR_LINE.exec(line);
    if (match !== null) {
      errors.push({ file: (match[1] ?? "").replace(/\\/g, "/"), line });
    } else if (!/^\s/.test(line)) {
      unparsed.push(line);
    }
  }
  return {
    spawnError: result.error,
    signal: result.signal,
    stderr: result.stderr ?? "",
    errors,
    unparsed,
  };
};

let tscRun: TscRun;
let tscErrors: TscRun["errors"] = [];

beforeAll(() => {
  tscRun = runTsc("tsconfig.json");
  tscErrors = tscRun.errors;
  if (
    tscRun.spawnError !== undefined ||
    tscRun.signal !== null ||
    tscRun.stderr !== "" ||
    tscRun.unparsed.length > 0
  ) {
    throw new Error(
      `tsc run unhealthy: ${JSON.stringify({
        spawnError: tscRun.spawnError?.message,
        signal: tscRun.signal,
        stderr: tscRun.stderr,
        unparsed: tscRun.unparsed,
      })}`,
    );
  }
}, 60_000);

const check = (files: string[]) => {
  const missing = files.filter((f) => !existsSync(join(root, f)));
  const present = files.filter((f) => !missing.includes(f));
  const strictErrors = tscErrors
    .filter((e) => present.includes(e.file))
    .map((e) => e.line);
  const explicitAny = present.flatMap((f) =>
    readFileSync(join(root, f), "utf8")
      .split("\n")
      .flatMap((text, i) =>
        ANY_PATTERNS.some((re) => re.test(text)) ? [`${f}:${i + 1}`] : [],
      ),
  );
  return { missing, strictErrors, explicitAny };
};

const EMPTY = { missing: [], strictErrors: [], explicitAny: [] };

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });

describe("frontend type hygiene", () => {
  it("the tsc run itself is healthy and every diagnostic is parsed", () => {
    expect(tscRun.spawnError).toBeUndefined();
    expect(tscRun.signal).toBeNull();
    expect(tscRun.stderr).toBe("");
    expect(tscRun.unparsed).toEqual([]);
  });

  it("the harness surfaces config-level diagnostics instead of dropping them", () => {
    const broken = runTsc("does-not-exist.json");
    expect(broken.unparsed.join("\n")).toContain("TS5058");
  });

  it("settings store and Modifications are strict-clean", () => {
    expect(
      check([
        "src/store/store.ts",
        "src/store/hooks.ts",
        "src/store/colorBlindSlice.ts",
        "src/store/blurModeSlice.ts",
        "src/store/hideResourceSlice.ts",
        "src/store/monochromeSlice.ts",
        "src/store/randomRotateSlice.ts",
        "src/components/Modifications.tsx",
      ]),
    ).toEqual(EMPTY);
  });

  it("utilities, guess history and entry point are strict-clean", () => {
    expect(
      check([
        "src/utils/saveStats.ts",
        "src/utils/localStorage.ts",
        "src/utils/reroll.ts",
        "src/utils/resolveCountryCode.ts",
        "src/utils/axiosInterceptor.ts",
        "src/utils/NewUser.tsx",
        "src/components/history.ts",
        "src/configs/config.ts",
        "src/index.tsx",
        "src/App.tsx",
        "src/global.d.ts",
      ]),
    ).toEqual(EMPTY);
  });

  it("non-game components and views are strict-clean", () => {
    expect(
      check([
        "src/components/About.tsx",
        "src/components/Legal.tsx",
        "src/components/Settings.tsx",
        "src/components/StatsData.tsx",
        "src/components/MyStats.tsx",
        "src/components/ScoreBoardData.tsx",
        "src/components/Header.tsx",
        "src/components/Footer.tsx",
        "src/components/styles/tooltipStyles.ts",
        "src/views/Ability.tsx",
        "src/views/About.tsx",
        "src/views/Item.tsx",
        "src/views/Legal.tsx",
        "src/views/MyStats.tsx",
        "src/views/OldItem.tsx",
        "src/views/Scoreboard.tsx",
        "src/views/Splash.tsx",
        "src/views/Stats.tsx",
      ]),
    ).toEqual(EMPTY);
  });

  it("game API types, shared game components and Game are strict-clean", () => {
    expect(
      check([
        "src/types/api.ts",
        "src/components/games/styles/selectStyles.ts",
        "src/components/games/components/ChampionDetails.tsx",
        "src/components/games/components/ChampionImg.tsx",
        "src/components/games/components/ClueBox.tsx",
        "src/components/games/components/GameTitle.tsx",
        "src/components/games/components/ItemImg.tsx",
        "src/components/games/components/Victory.tsx",
        "src/components/games/Game.tsx",
      ]),
    ).toEqual(EMPTY);
  });

  it("game API response types match the backend contract", () => {
    expect(check(["src/types/api.test.ts"])).toEqual(EMPTY);
  });

  it("ItemGame and OldItemGame are strict-clean", () => {
    expect(
      check([
        "src/components/games/ItemGame.tsx",
        "src/components/games/OldItemGame.tsx",
      ]),
    ).toEqual(EMPTY);
  });

  it("SplashArtGame and AbilitySpriteGame are strict-clean", () => {
    expect(
      check([
        "src/components/games/SplashArtGame.tsx",
        "src/components/games/AbilitySpriteGame.tsx",
      ]),
    ).toEqual(EMPTY);
  });

  it("only store/hooks.ts imports useSelector or useDispatch from react-redux", () => {
    const importRe =
      /import\s*(?:type\s*)?\{[^}]*\b(?:useSelector|useDispatch)\b[^}]*\}\s*from\s*["']react-redux["']/;
    const offenders = walk(join(root, "src"))
      .map((f) => relative(root, f).replace(/\\/g, "/"))
      .filter((f) => /\.(ts|tsx)$/.test(f))
      .filter((f) => !/\.test\.(ts|tsx)$/.test(f))
      .filter((f) => f !== "src/store/hooks.ts")
      .filter((f) => importRe.test(readFileSync(join(root, f), "utf8")));
    expect(offenders).toEqual([]);
  });

  it("legacy switch reducers are removed", () => {
    const remaining = [
      "colorBlind",
      "blurMode",
      "hideResource",
      "monochrome",
      "randomRotate",
    ]
      .map((n) => `src/store/${n}Reducer.ts`)
      .filter((f) => existsSync(join(root, f)));
    expect(remaining).toEqual([]);
  });
});

describe("frontend tsconfig", () => {
  const showConfig = (): {
    compilerOptions: Record<string, unknown>;
  } => {
    const result = spawnSync(
      process.execPath,
      [
        join(root, "node_modules/typescript/bin/tsc"),
        "--showConfig",
        "-p",
        "tsconfig.json",
      ],
      { cwd: root, encoding: "utf8" },
    );
    expect(result.status).toBe(0);
    return JSON.parse(result.stdout) as {
      compilerOptions: Record<string, unknown>;
    };
  };

  it("tsconfig.json enables strict mode without JS escape hatches", () => {
    const { compilerOptions } = showConfig();
    expect(compilerOptions["strict"]).toBe(true);
    expect(compilerOptions["noImplicitAny"]).not.toBe(false);
    expect(compilerOptions["allowJs"]).not.toBe(true);
  });

  it("the frontend compiles with the committed tsconfig", () => {
    const result = spawnSync(
      process.execPath,
      [
        join(root, "node_modules/typescript/bin/tsc"),
        "--noEmit",
        "-p",
        "tsconfig.json",
        "--pretty",
        "false",
      ],
      { cwd: root, encoding: "utf8" },
    );
    expect({ status: result.status, stdout: result.stdout }).toEqual({
      status: 0,
      stdout: "",
    });
  });
});
