import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "./support/fixtures";
import {
  clueThresholds,
  guess,
  storedHistory,
  wrongNames,
} from "./support/play";
import { currentTargetName } from "./support/targets";

type TestServer = { url: string; close: () => Promise<void> };
type RawReply = { status: number; contentType: string; body: string };

const NOT_FOUND: RawReply = {
  status: 404,
  contentType: "application/json",
  body: JSON.stringify({ status: "error", error: "not found" }),
};

async function serveRaw(
  replies: Record<string, RawReply>,
): Promise<TestServer> {
  const server = createServer((req, res) => {
    const reply = replies[req.url ?? ""] ?? NOT_FOUND;
    res.writeHead(reply.status, { "Content-Type": reply.contentType });
    res.end(reply.body);
  });
  const { promise: listening, resolve } = Promise.withResolvers<number>();
  server.listen(0, "127.0.0.1", () => {
    resolve((server.address() as AddressInfo).port);
  });
  const port = await listening;
  return {
    url: `http://127.0.0.1:${port}/api`,
    close: () => {
      const { promise: closed, resolve: done } = Promise.withResolvers<void>();
      server.close(() => done());
      server.closeAllConnections();
      return closed;
    },
  };
}

function serveJson(bodies: Record<string, unknown>): Promise<TestServer> {
  return serveRaw(
    Object.fromEntries(
      Object.entries(bodies).map(([path, body]) => [
        path,
        {
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(body),
        },
      ]),
    ),
  );
}

function configBody(championSplash: unknown): unknown {
  return {
    status: "success",
    config: {
      clue: {
        champion: {
          abilityClueThreshold: 2,
          splashClueThreshold: championSplash,
        },
        splash: { abilityClueThreshold: 4 },
        ability: { splashClueThreshold: 5 },
      },
    },
  };
}

test.describe("wrongNames against the live API", () => {
  test("excludes the answer case-insensitively and returns exactly count names", async ({
    request,
    e2eEnv,
  }) => {
    const body: unknown = await (
      await request.get(`${e2eEnv.apiUrl}/champions`)
    ).json();
    expect(body).toMatchObject({ status: "success" });
    const champions = (
      body as { champions: { value: unknown; image: unknown }[] }
    ).champions;
    const firstName = champions.find(
      (entry) => typeof entry.value === "string" && entry.image !== null,
    )?.value;
    expect(typeof firstName).toBe("string");
    const answer = String(firstName);

    const names = await wrongNames(
      request,
      e2eEnv.apiUrl,
      "/champions",
      answer.toUpperCase(),
      5,
    );

    expect(names).toHaveLength(5);
    expect(names).not.toContain(answer);
    expect(names.map((name) => name.toLowerCase())).not.toContain(
      answer.toLowerCase(),
    );
  });

  test("rejects when fewer than count names are available", async ({
    request,
    e2eEnv,
  }) => {
    await expect(
      wrongNames(
        request,
        e2eEnv.apiUrl,
        "/champions",
        "nobody",
        Number.MAX_SAFE_INTEGER,
      ),
    ).rejects.toThrow(/names other than the answer/);
  });
});

test.describe("wrongNames list filtering", () => {
  test("drops entries the select cannot show and keeps duplicates once", async ({
    request,
  }) => {
    const api = await serveJson({
      "/api/champions": {
        status: "success",
        champions: [
          { value: "Ahri", image: "ahri.webp" },
          { value: "NoIcon", image: null },
          { value: 42, image: "number.webp" },
          { label: "NoValue", image: "novalue.webp" },
          { value: "Ahri", image: "ahri.webp" },
          { value: "Zed", image: "zed.webp" },
        ],
      },
    });
    try {
      expect(
        await wrongNames(request, api.url, "/champions", "nobody", 2),
      ).toEqual(["Ahri", "Zed"]);
      await expect(
        wrongNames(request, api.url, "/champions", "nobody", 3),
      ).rejects.toThrow(/has 2 names other than the answer, but 3 are needed/);
    } finally {
      await api.close();
    }
  });

  test("reads the items key for item lists", async ({ request }) => {
    const api = await serveJson({
      "/api/items": {
        status: "success",
        items: [
          { value: "Infinity Edge", image: "ie.webp" },
          { value: "Rabadon's Deathcap", image: "dcap.webp" },
        ],
      },
    });
    try {
      expect(
        await wrongNames(request, api.url, "/items", "infinity edge", 1),
      ).toEqual(["Rabadon's Deathcap"]);
    } finally {
      await api.close();
    }
  });

  test("throws on an error body even when it carries a list", async ({
    request,
  }) => {
    const api = await serveJson({
      "/api/champions": {
        status: "error",
        error: "x",
        champions: [{ value: "Ahri", image: "ahri.webp" }],
      },
    });
    try {
      await expect(
        wrongNames(request, api.url, "/champions", "nobody", 1),
      ).rejects.toThrow(/unexpected body/);
    } finally {
      await api.close();
    }
  });
});

test.describe("clueThresholds body validation", () => {
  test("returns every threshold from a well-formed body", async ({
    request,
  }) => {
    const api = await serveJson({ "/api/config": configBody(3) });
    try {
      expect(await clueThresholds(request, api.url)).toEqual({
        champion: { abilityClueThreshold: 2, splashClueThreshold: 3 },
        splash: { abilityClueThreshold: 4 },
        ability: { splashClueThreshold: 5 },
      });
    } finally {
      await api.close();
    }
  });

  for (const [label, value] of [
    ["missing", undefined],
    ["not an integer", 5.5],
    ["a string", "3"],
  ] as const) {
    test(`throws when clue.champion.splashClueThreshold is ${label}`, async ({
      request,
    }) => {
      const api = await serveJson({ "/api/config": configBody(value) });
      try {
        await expect(clueThresholds(request, api.url)).rejects.toThrow(
          /no integer clue\.champion\.splashClueThreshold/,
        );
      } finally {
        await api.close();
      }
    });
  }

  test("throws when status is not success", async ({ request }) => {
    const api = await serveJson({
      "/api/config": {
        ...(configBody(3) as Record<string, unknown>),
        status: "error",
      },
    });
    try {
      await expect(clueThresholds(request, api.url)).rejects.toThrow(
        /unexpected body/,
      );
    } finally {
      await api.close();
    }
  });
});

test.describe("storedHistory", () => {
  test("returns [] for a key the app never wrote", async ({ player }) => {
    const { page } = player;
    expect(
      await page.evaluate(() => localStorage.getItem("itemGuessHistory")),
    ).toBeNull();
    expect(await storedHistory(page, "itemGuessHistory")).toEqual([]);
  });

  test("throws when the stored value is not an array", async ({ player }) => {
    const { page } = player;
    await page.evaluate(() => localStorage.setItem("e2eNotAnArray", "{}"));
    await expect(storedHistory(page, "e2eNotAnArray")).rejects.toThrow(
      /is not an array/,
    );
  });
});

test.describe("guess body validation", () => {
  test("throws when POST /guess answers without correctGuess and guessCount", async ({
    player,
    request,
    e2eEnv,
  }) => {
    const { page, token } = player;
    const [name] = await wrongNames(
      request,
      e2eEnv.apiUrl,
      "/champions",
      currentTargetName(token, "champion"),
      1,
    );
    expect(name).toBeDefined();
    await page.route(`${e2eEnv.apiUrl}/guess`, async (route) => {
      if (route.request().method() !== "POST") {
        await route.fallback();
        return;
      }
      await route.fulfill({ json: { status: "error", error: "x" } });
    });

    await expect(guess(page, String(name), "/guess")).rejects.toThrow(
      /unexpected body/,
    );
  });
});

test.describe("currentTargetName", () => {
  test("throws for a well-formed token with no user row", () => {
    expect(() => currentTargetName(`${"A".repeat(62)}==`, "champion")).toThrow(
      /no user row/,
    );
  });
});

test.describe("non-2xx and non-JSON responses", () => {
  test("wrongNames names the HTTP status and URL of a 404", async ({
    request,
  }) => {
    const api = await serveJson({});
    try {
      await expect(
        wrongNames(request, api.url, "/champions", "nobody", 1),
      ).rejects.toThrow(
        /GET \/api\/champions returned HTTP 404 \(http:\/\/127\.0\.0\.1:\d+\/api\/champions\)/,
      );
    } finally {
      await api.close();
    }
  });

  test("clueThresholds names the HTTP status of a 404", async ({ request }) => {
    const api = await serveJson({});
    try {
      await expect(clueThresholds(request, api.url)).rejects.toThrow(
        /GET \/api\/config returned HTTP 404 \(http:\/\/127\.0\.0\.1:\d+\/api\/config\)/,
      );
    } finally {
      await api.close();
    }
  });

  test("clueThresholds reports a 200 HTML body as an unexpected body", async ({
    request,
  }) => {
    const api = await serveRaw({
      "/api/config": {
        status: 200,
        contentType: "text/html",
        body: "<html>oops</html>",
      },
    });
    try {
      await expect(clueThresholds(request, api.url)).rejects.toThrow(
        /unexpected body: "<html>oops<\/html>"/,
      );
    } finally {
      await api.close();
    }
  });

  test("storedHistory reports a non-JSON value as not an array", async ({
    player,
  }) => {
    const { page } = player;
    await page.evaluate(() => localStorage.setItem("e2eNotJson", "not json"));
    await expect(storedHistory(page, "e2eNotJson")).rejects.toThrow(
      /is not an array: not json/,
    );
  });

  test("guess reports a non-JSON 502 body as an unexpected body", async ({
    player,
    request,
    e2eEnv,
  }) => {
    const { page, token } = player;
    const [name] = await wrongNames(
      request,
      e2eEnv.apiUrl,
      "/champions",
      currentTargetName(token, "champion"),
      1,
    );
    expect(name).toBeDefined();
    await page.route(`${e2eEnv.apiUrl}/guess`, async (route) => {
      if (route.request().method() !== "POST") {
        await route.fallback();
        return;
      }
      await route.fulfill({
        status: 502,
        contentType: "text/plain",
        body: "Bad Gateway",
      });
    });

    await expect(guess(page, String(name), "/guess")).rejects.toThrow(
      /unexpected body: "Bad Gateway"/,
    );
  });
});
