import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import ResultTile from "./ResultTile";

const props = {
  id: "championImg-Ahri",
  imageSrc: "/champions/Ahri.webp",
  alt: "Ahri",
  tooltip: "Ahri",
  isCorrect: true,
  isColorBlindMode: false,
};

describe("ResultTile", () => {
  it("renders the image with its tooltip anchor id", () => {
    render(<ResultTile {...props} />);
    const img = screen.getByAltText("Ahri");
    expect(img).toHaveAttribute("src", "/champions/Ahri.webp");
    expect(img).toHaveAttribute("id", "championImg-Ahri");
    expect(img).toHaveClass("championData");
  });

  it.each([
    [true, false, "correct"],
    [false, false, "incorrect"],
    [true, true, "cb-correct"],
    [false, true, "cb-incorrect"],
  ])(
    "correct=%s colorBlind=%s has class %s",
    (isCorrect, isColorBlindMode, expected) => {
      render(
        <ResultTile
          {...props}
          isCorrect={isCorrect}
          isColorBlindMode={isColorBlindMode}
        />,
      );
      expect(screen.getByAltText("Ahri").parentElement).toHaveClass(expected);
    },
  );
  it("shows the caption under the image", () => {
    render(<ResultTile {...props} caption="Nine-Tailed Fox" />);
    expect(screen.getByText("Nine-Tailed Fox")).toBeInTheDocument();
  });
});
