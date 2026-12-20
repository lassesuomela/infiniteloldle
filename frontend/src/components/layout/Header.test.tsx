import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { MemoryRouter, useLocation } from "react-router-dom";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import store from "../../store/store";
import Header from "./Header";

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

const iconLinks = [
  { name: "About", path: "/about", tooltip: "about-tooltip" },
  { name: "Legal", path: "/legal", tooltip: "legal-tooltip" },
  { name: "My stats", path: "/stats/me", tooltip: "stats-tooltip" },
  { name: "Global statistics", path: "/stats", tooltip: "data-tooltip" },
];

function CurrentPath() {
  return <output>{useLocation().pathname}</output>;
}

const renderHeader = () =>
  render(
    <Provider store={store}>
      <MemoryRouter>
        <Header />
        <CurrentPath />
      </MemoryRouter>
    </Provider>,
  );

describe("Header", () => {
  beforeAll(() => {
    vi.stubGlobal("ResizeObserver", ResizeObserverStub);
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(cleanup);

  it("never puts a link or button inside another one", () => {
    const { container } = renderHeader();

    expect(
      container.querySelectorAll("a a, a button, button a, button button"),
    ).toHaveLength(0);
    expect(container.querySelectorAll("button li")).toHaveLength(0);
  });

  it("only has list items as direct children of its lists", () => {
    const { container } = renderHeader();

    const tags = Array.from(
      container.querySelectorAll("ul > *"),
      (child) => child.tagName,
    );
    expect(new Set(tags)).toEqual(new Set(["LI"]));
    for (const tooltip of ["modifications-tooltip", "settings-tooltip"]) {
      const button = container.querySelector(`[data-tooltip-id="${tooltip}"]`);
      expect(button?.parentElement?.tagName).toBe("LI");
    }
  });

  it.each(iconLinks)(
    "renders $name as a single link with a tooltip",
    ({ name, path, tooltip }) => {
      renderHeader();

      const link = screen.getByRole("link", { name });
      expect(link).toHaveAttribute("href", path);
      expect(link).toHaveAttribute("data-tooltip-id", tooltip);
      expect(link).toHaveAttribute("data-tooltip-content", name);
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    },
  );

  it.each(iconLinks)("opens $path from the $name link", async (icon) => {
    const user = userEvent.setup();
    renderHeader();

    await user.click(screen.getByRole("link", { name: icon.name }));

    expect(screen.getByRole("status")).toHaveTextContent(icon.path);
  });

  it("links to versus", () => {
    renderHeader();
    expect(screen.getByRole("link", { name: "Versus" })).toHaveAttribute(
      "href",
      "/game/versus",
    );
  });

  it("stops the Tab key once on each control", async () => {
    const user = userEvent.setup();
    renderHeader();
    const expected = [
      "Infinite LoLdle",
      "Toggle navigation",
      "Champions",
      "Splash",
      "Ability",
      "Item",
      "Legacy item",
      "Versus",
      "Leaderboard",
      "About",
      "Legal",
      "My stats",
      "Global statistics",
      "Modifications",
      "settings",
    ];

    const visited: (string | null | undefined)[] = [];
    for (let i = 0; i < expected.length; i++) {
      // oxlint-disable-next-line no-await-in-loop -- each Tab depends on the last
      await user.tab();
      const focused = document.activeElement;
      visited.push(
        focused?.getAttribute("aria-label") ?? focused?.textContent?.trim(),
      );
    }

    expect(visited).toEqual(expected);
  });
});
