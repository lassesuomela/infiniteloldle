import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import GuessForm from "./GuessForm";

const setup = (flags: { isSolved?: boolean; canReroll?: boolean } = {}) => {
  const handlers = { onGuess: vi.fn(), onNext: vi.fn(), onReroll: vi.fn() };
  render(
    <GuessForm
      options={[{ value: "Ahri", label: "Ahri" }]}
      selectProps={{ placeholder: "Type a name" }}
      isSolved={false}
      canReroll={false}
      {...flags}
      {...handlers}
    />,
  );
  return { user: userEvent.setup(), ...handlers };
};

const selectAhri = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.type(screen.getByRole("combobox"), "Ah");
  await user.click(screen.getByText("Ahri"));
};

describe("GuessForm", () => {
  it("submits the selected option", async () => {
    const { user, onGuess } = setup();
    await selectAhri(user);
    await user.click(screen.getByRole("button", { name: "Guess" }));
    expect(onGuess).toHaveBeenCalledWith("Ahri");
  });

  it("accepts extra classes for the form's spacing", () => {
    render(
      <GuessForm
        className="mb-4"
        options={[]}
        selectProps={{}}
        isSolved={false}
        canReroll={false}
        onGuess={vi.fn()}
        onNext={vi.fn()}
        onReroll={vi.fn()}
      />,
    );
    const form = screen.getByRole("button", { name: "Guess" }).closest("form");
    expect(form).toHaveClass("form-control", "mb-4");
    expect(form).not.toHaveClass("mb-2");
  });

  it("does not submit without a selection", async () => {
    const { user, onGuess } = setup();
    await user.click(screen.getByRole("button", { name: "Guess" }));
    expect(onGuess).not.toHaveBeenCalled();
  });

  it("shows Reroll only when allowed, without submitting the selection", async () => {
    const { user, onReroll, onGuess } = setup({ canReroll: true });
    await selectAhri(user);
    await user.click(screen.getByRole("button", { name: "Reroll" }));
    expect(onReroll).toHaveBeenCalledOnce();
    expect(onGuess).not.toHaveBeenCalled();
  });

  it("has no Reroll button when not allowed", () => {
    setup();
    expect(screen.getByRole("button", { name: "Guess" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reroll" })).toBeNull();
  });

  it("when solved, is disabled and offers only Next, which clears the selection", async () => {
    const { user, onNext, onGuess } = setup({
      isSolved: true,
      canReroll: true,
    });
    expect(screen.getByRole("combobox", { hidden: true })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Guess" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reroll" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(onNext).toHaveBeenCalledOnce();
    expect(onGuess).not.toHaveBeenCalled();
  });

  it("clears the selection on Next", async () => {
    const onGuess = vi.fn();
    const props = {
      options: [{ value: "Ahri", label: "Ahri" }],
      selectProps: { placeholder: "Type a name" },
      canReroll: false,
      onGuess,
      onNext: vi.fn(),
      onReroll: vi.fn(),
    };
    const user = userEvent.setup();
    const { rerender } = render(<GuessForm {...props} isSolved={false} />);
    await selectAhri(user);
    rerender(<GuessForm {...props} isSolved />);
    await user.click(screen.getByRole("button", { name: "Next" }));
    rerender(<GuessForm {...props} isSolved={false} />);

    expect(screen.getByText("Type a name")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Guess" }));
    expect(onGuess).not.toHaveBeenCalled();
  });
  it("has no Next or Reroll button without their handlers", () => {
    const { rerender } = render(
      <GuessForm
        options={[]}
        selectProps={{}}
        isSolved={false}
        canReroll
        onGuess={vi.fn()}
      />,
    );
    expect(screen.queryByRole("button", { name: "Reroll" })).toBeNull();

    rerender(
      <GuessForm options={[]} selectProps={{}} isSolved onGuess={vi.fn()} />,
    );
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
  });
});
