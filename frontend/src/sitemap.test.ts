import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { SITE_URL } from "./components/layout/PageMeta";

it("lists every public page in the sitemap", () => {
  const sitemap = readFileSync("public/sitemap.xml", "utf8");
  const pages = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(
    ([, url]) => url,
  );

  expect(pages).toEqual(
    [
      "/",
      "/game/splash",
      "/game/ability",
      "/game/item",
      "/game/item/legacy",
      "/game/versus",
      "/leaderboard",
      "/stats",
      "/about",
      "/legal",
    ].map((path) => SITE_URL + path),
  );
  expect(sitemap).not.toContain("lastmod");
});
