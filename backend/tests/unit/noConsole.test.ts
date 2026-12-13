import fs from "fs";
import path from "path";

const ROOT = path.resolve(__dirname, "../..");
const SKIPPED_DIRS = new Set([
  "node_modules",
  "dist",
  "generated",
  "coverage",
  "cron",
  "tests",
  "images",
  "old_items",
  "prisma",
  "mysql-docker",
  "migrations",
]);

const collect = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return SKIPPED_DIRS.has(entry.name) ? [] : collect(full);
    }
    return entry.name.endsWith(".ts") ? [path.relative(ROOT, full)] : [];
  });

const sources = collect(ROOT).sort();

const CONSOLE_CALL = /\bconsole\.(log|error|warn|info|debug|trace)\s*\(/;

describe("backend sources", () => {
  it("finds the backend sources", () => {
    expect(sources).toEqual(
      expect.arrayContaining([
        "app.ts",
        "server.ts",
        path.join("controllers", "userController.ts"),
      ]),
    );
  });

  it.each(sources)("%s has no console calls", (file) => {
    const content = fs.readFileSync(path.join(ROOT, file), "utf8");
    expect(content).not.toMatch(CONSOLE_CALL);
  });
});
