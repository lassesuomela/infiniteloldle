import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import PageMeta from "./PageMeta";

const content = (selector: string) =>
  [...document.head.querySelectorAll(selector)].map(
    (tag) => tag.getAttribute("content") ?? tag.getAttribute("href"),
  );

describe("PageMeta", () => {
  afterEach(cleanup);

  it("describes the page to search engines and link previews", () => {
    render(
      <PageMeta title="Splash" description="Guess it" path="/game/splash" />,
    );

    expect(document.title).toBe("Splash");
    expect(content('meta[name="description"]')).toEqual(["Guess it"]);
    expect(content('link[rel="canonical"]')).toEqual([
      "https://www.infiniteloldle.com/game/splash",
    ]);
    expect(content('meta[property="og:title"]')).toEqual(["Splash"]);
    expect(content('meta[property="og:description"]')).toEqual(["Guess it"]);
    expect(content('meta[property="og:url"]')).toEqual([
      "https://www.infiniteloldle.com/game/splash",
    ]);
    expect(content('meta[name="robots"]')).toEqual([]);
  });

  it("gives the front page a canonical link that ends in a slash", () => {
    render(<PageMeta title="Home" description="Play" path="/" />);

    expect(content('link[rel="canonical"]')).toEqual([
      "https://www.infiniteloldle.com/",
    ]);
  });

  it("keeps a private page out of search engines", () => {
    render(<PageMeta title="Mine" description="-" path="/stats/me" noIndex />);

    expect(content('meta[name="robots"]')).toEqual(["noindex, nofollow"]);
  });
});
