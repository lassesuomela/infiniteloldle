import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "./support/fixtures";
import { querySql } from "./support/db";
import { installNetworkGuard } from "./support/network";

const SCRIPT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../scripts/agent/agent-stack.sh",
);

function runPlaceholders(args: string[], env?: NodeJS.ProcessEnv) {
  return spawnSync(SCRIPT, ["placeholders", ...args], {
    encoding: "utf8",
    timeout: 100_000,
    env,
  });
}

function runWithDockerShim(
  root: string,
  inspectOutput: string,
  execRows: string | null,
) {
  const shimDir = fs.mkdtempSync(path.join(os.tmpdir(), "loldle-docker-shim-"));
  try {
    const rowsFile = path.join(shimDir, "rows");
    fs.writeFileSync(rowsFile, execRows ?? "");
    const execBranch =
      execRows === null
        ? 'echo "shim: unexpected query" >&2; exit 97'
        : `cat "${rowsFile}"`;
    fs.writeFileSync(
      path.join(shimDir, "docker"),
      `#!/usr/bin/env bash\ncase "$1" in\n  inspect) echo ${inspectOutput} ;;\n  exec) ${execBranch} ;;\n  *) echo "shim: unexpected docker $*" >&2; exit 99 ;;\nesac\n`,
      { mode: 0o755 },
    );
    return runPlaceholders(["--root", root], {
      ...process.env,
      PATH: `${shimDir}:${process.env["PATH"]}`,
    });
  } finally {
    fs.rmSync(shimDir, { recursive: true, force: true });
  }
}

function withTempRoot<T>(body: (root: string) => Promise<T> | T): Promise<T> {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "loldle-placeholders-"));
  return Promise.resolve()
    .then(() => body(root))
    .finally(() => fs.rmSync(root, { recursive: true, force: true }));
}

function countWebp(dir: string): number {
  return fs.readdirSync(dir).filter((name) => name.endsWith(".webp")).length;
}

function rowCount(table: string): number {
  return Number(querySql(`SELECT COUNT(*) FROM ${table}`)[0]?.[0]);
}

test.describe("agent-stack placeholders", () => {
  test.setTimeout(120_000);

  test("placeholders writes a decodable webp for every image path in the DB", async ({
    browser,
  }) => {
    await withTempRoot(async (root) => {
      const result = runPlaceholders(["--root", root]);
      expect(result.status).toBe(0);

      const expected: Record<string, number> = {
        "backend/images/champions/splash": rowCount("skins"),
        "backend/images/champions/abilities": rowCount("abilities"),
        "backend/old_items": rowCount("old_items"),
        "frontend/public/old_items": rowCount("old_items"),
        "frontend/public/champions": rowCount("champions"),
        "frontend/public/40_40/champions": rowCount("champions"),
        "frontend/public/items": rowCount("items"),
        "backend/items": rowCount("items"),
      };
      const total = Object.values(expected).reduce((a, b) => a + b, 0);
      expect(result.stdout).toContain(
        `agent-stack placeholders: wrote ${total}, kept 0`,
      );
      for (const [dir, count] of Object.entries(expected)) {
        expect(countWebp(path.join(root, dir)), dir).toBe(count);
      }

      const named: [string, ...string[]] = [
        "backend/images/champions/splash/Aatrox_0.webp",
        "backend/images/champions/abilities/Aatrox_Q.webp",
        "backend/old_items/Arcane_Sweeper_(Item).webp",
        "frontend/public/champions/Aatrox.webp",
        "frontend/public/40_40/champions/Aatrox.webp",
        "frontend/public/items/1001.webp",
        "backend/items/1001.webp",
        "frontend/public/old_items/Hextech_GLP-800.webp",
      ];
      for (const file of named) {
        expect(fs.existsSync(path.join(root, file)), file).toBe(true);
      }

      const bytes = fs.readFileSync(path.join(root, named[0]));
      expect(bytes.subarray(0, 4).toString("latin1")).toBe("RIFF");
      expect(bytes.subarray(8, 12).toString("latin1")).toBe("WEBP");

      const context = await browser.newContext();
      try {
        await installNetworkGuard(context);
        const page = await context.newPage();
        const size = await page.evaluate(
          (base64) =>
            new Promise<{ width: number; height: number }>(
              (resolve, reject) => {
                const image = new Image();
                image.onload = () =>
                  resolve({
                    width: image.naturalWidth,
                    height: image.naturalHeight,
                  });
                image.onerror = () =>
                  reject(new Error("image failed to decode"));
                image.src = `data:image/webp;base64,${base64}`;
              },
            ),
          bytes.toString("base64"),
        );
        expect(size.width).toBeGreaterThanOrEqual(16);
        expect(size.height).toBeGreaterThanOrEqual(16);
      } finally {
        await context.close();
      }
    });
  });

  test("placeholders never overwrites an existing file", async () => {
    await withTempRoot((root) => {
      const existing = path.join(
        root,
        "backend/images/champions/splash/Aatrox_0.webp",
      );
      fs.mkdirSync(path.dirname(existing), { recursive: true });
      fs.writeFileSync(existing, "real");

      const result = runPlaceholders(["--root", root]);
      expect(result.status).toBe(0);
      expect(fs.readFileSync(existing, "utf8")).toBe("real");
      expect(result.stdout).toMatch(/kept 1$/m);
      expect(
        fs.existsSync(path.join(root, "frontend/public/champions/Aatrox.webp")),
      ).toBe(true);
    });
  });

  test("placeholders refuses a root that is not a directory", async () => {
    await withTempRoot((root) => {
      const result = runPlaceholders(["--root", path.join(root, "missing")]);
      expect(result.status).toBe(2);
      expect(result.stderr).toContain(
        "agent-stack placeholders: root is not a directory",
      );
      expect(fs.readdirSync(root)).toEqual([]);
    });
  });

  test("placeholders rejects a key that could escape the root and writes nothing", async () => {
    await withTempRoot((root) => {
      const result = runWithDockerShim(
        root,
        "true",
        "frontend/public/champions\tAatrox\nbackend/old_items\t../../escape\n",
      );
      expect(result.status).toBe(1);
      expect(result.stderr).toContain(
        "agent-stack placeholders: invalid key: ../../escape",
      );
      expect(fs.readdirSync(root)).toEqual([]);
    });
  });

  test("placeholders rejects a non-numeric item id and writes nothing", async () => {
    await withTempRoot((root) => {
      const result = runWithDockerShim(
        root,
        "true",
        "frontend/public/champions\tAatrox\nfrontend/public/items\t1001x\n",
      );
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("invalid item id: 1001x");
      expect(fs.readdirSync(root)).toEqual([]);
    });
  });

  test("placeholders rejects a NULL key and writes nothing", async () => {
    await withTempRoot((root) => {
      const result = runWithDockerShim(
        root,
        "true",
        "frontend/public/champions\tAatrox\nfrontend/public/champions\tNULL\n",
      );
      expect(result.status).toBe(1);
      expect(fs.readdirSync(root)).toEqual([]);
    });
  });

  test("placeholders exits 2 and tells you to reset when the DB container is not running", async () => {
    await withTempRoot((root) => {
      const result = runWithDockerShim(root, "false", null);
      expect(result.status).toBe(2);
      expect(result.stderr).toContain("loldle-agent-mysql is not running");
      expect(result.stderr).toContain("agent-stack.sh reset");
      expect(fs.readdirSync(root)).toEqual([]);
    });
  });

  test("placeholders exits 2 with usage when --root has no value", () => {
    const result = runPlaceholders(["--root"]);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("usage: agent-stack.sh placeholders");
  });

  test("placeholders exits 2 with usage on extra arguments", async () => {
    await withTempRoot((root) => {
      const result = runPlaceholders(["--root", root, "extra"]);
      expect(result.status).toBe(2);
      expect(result.stderr).toContain("usage: agent-stack.sh placeholders");
      expect(fs.readdirSync(root)).toEqual([]);
    });
  });
});
