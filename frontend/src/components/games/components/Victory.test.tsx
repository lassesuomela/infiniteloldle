import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import Victory from "./Victory";

describe("Victory", () => {
  it("shows the given image, name and title", () => {
    render(
      <Victory
        imageSrc="/old_items/abc.webp"
        imageClassName="itemImg"
        name="Sword"
        title="Sharp"
        tries={3}
      />,
    );
    expect(screen.getByAltText("Sword")).toHaveAttribute(
      "src",
      "/old_items/abc.webp",
    );
    expect(screen.getByAltText("Sword")).toHaveClass("itemImg");
    expect(screen.getByText("Sharp")).toBeInTheDocument();
    expect(screen.getByText("It took 3 tries")).toBeInTheDocument();
  });
});
