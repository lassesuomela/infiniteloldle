import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CopyButton from "./CopyButton";

const wait = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });
const press = () => fireEvent.click(screen.getByRole("button"));
const label = () => screen.getByRole("button").textContent;

beforeEach(() => {
  vi.useFakeTimers();
  // jsdom has no clipboard, so the library falls back to a prompt.
  vi.spyOn(window, "prompt").mockReturnValue(null);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("CopyButton", () => {
  it("says aloud that it copied, and goes quiet again", () => {
    render(<CopyButton text="x" className="btn" />);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();

    press();
    expect(screen.getByRole("status")).toHaveTextContent("Copied");

    wait(5000);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("goes back to its label five seconds after copying", () => {
    render(<CopyButton text="abc" label="Copy code" className="btn" />);

    press();
    wait(4999);
    expect(label()).toBe("Copied!");

    wait(1);
    expect(label()).toBe("Copy code");
  });

  it("counts the five seconds from the latest click", () => {
    render(<CopyButton text="abc" className="btn" />);

    press();
    wait(3000);
    press();
    wait(3000);
    expect(label()).toBe("Copied!");

    wait(2000);
    expect(label()).toBe("Copy");
  });
});
