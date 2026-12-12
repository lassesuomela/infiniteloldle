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

let tscErrors: { file: string; line: string }[] = [];

beforeAll(() => {
  const result = spawnSync(
    process.execPath,
    [
      join(root, "node_modules/typescript/bin/tsc"),
      "--noEmit",
      "-p",
      "tsconfig.json",
      "--strict",
      "--noImplicitAny",
      "--pretty",
      "false",
    ],
    { cwd: root, encoding: "utf8" },
  );
  tscErrors = result.stdout.split("\n").flatMap((line) => {
    const match = ERROR_LINE.exec(line);
    return match === null
      ? []
      : [{ file: (match[1] ?? "").replace(/\\/g, "/"), line }];
  });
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
