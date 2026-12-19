import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useGuessImage } from "./useGuessImage";

describe("useGuessImage", () => {
  it("loads the image and reloads it for a new round", async () => {
    const fetchImage = vi
      .fn<() => Promise<string | null>>()
      .mockResolvedValueOnce("first")
      .mockResolvedValueOnce("second");
    const { result, rerender } = renderHook(
      (round: number) => useGuessImage(fetchImage, round),
      { initialProps: 0 },
    );
    await act(async () => {});
    expect(result.current).toBe("first");

    await act(async () => rerender(1));
    expect(result.current).toBe("second");
  });

  it("keeps the current image when the server returns none", async () => {
    const fetchImage = vi
      .fn<() => Promise<string | null>>()
      .mockResolvedValueOnce("first")
      .mockResolvedValueOnce(null);
    const { result, rerender } = renderHook(
      (round: number) => useGuessImage(fetchImage, round),
      { initialProps: 0 },
    );
    await act(async () => {});
    await act(async () => rerender(1));

    expect(fetchImage).toHaveBeenCalledTimes(2);
    expect(result.current).toBe("first");
  });
});
