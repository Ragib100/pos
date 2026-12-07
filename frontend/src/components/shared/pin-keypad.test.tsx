import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { renderWithIntl } from "@/test/render";

import { PinKeypad } from "./pin-keypad";

function Harness({ onSubmit }: { onSubmit: (pin: string) => void }) {
  const [pin, setPin] = useState("");
  return <PinKeypad value={pin} onChange={setPin} onSubmit={onSubmit} />;
}

describe("PinKeypad", () => {
  it("collects taps and submits once the minimum length is reached", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    renderWithIntl(<Harness onSubmit={onSubmit} />);

    const unlock = screen.getByRole("button", { name: "Unlock" });
    for (const digit of ["1", "2", "3"])
      await user.click(screen.getByRole("button", { name: digit }));
    expect(unlock).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "4" }));
    expect(screen.getByRole("status")).toHaveAccessibleName("4 digits entered");
    await user.click(unlock);
    expect(onSubmit).toHaveBeenCalledWith("1234");
  });

  it("works from the keyboard, including Bangla digits, Backspace and Enter", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    renderWithIntl(<Harness onSubmit={onSubmit} />);

    screen.getByRole("group", { name: "PIN" }).focus();
    await user.keyboard("৫৬78{Backspace}9{Enter}");
    expect(onSubmit).toHaveBeenCalledWith("5679");
  });

  it("stops at six digits and never shows the PIN", async () => {
    const user = userEvent.setup();
    renderWithIntl(<Harness onSubmit={vi.fn()} />);
    screen.getByRole("group", { name: "PIN" }).focus();
    await user.keyboard("12345678");
    expect(screen.getByRole("status")).toHaveAccessibleName("6 digits entered");
    expect(screen.queryByText("123456")).not.toBeInTheDocument();
  });

  it("shows Bangla digits on the keys in Bangla", () => {
    renderWithIntl(<Harness onSubmit={vi.fn()} />, { locale: "bn" });
    expect(screen.getByRole("button", { name: "৭" })).toBeInTheDocument();
  });
});
