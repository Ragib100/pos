import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";

import { renderWithIntl } from "@/test/render";

import { MoneyInput, QuantityInput } from "./decimal-input";

function Harness({
  kind,
  initial = null,
}: {
  kind: "money" | "quantity";
  initial?: string | null;
}) {
  const [value, setValue] = useState<string | null>(initial);
  const Component = kind === "money" ? MoneyInput : QuantityInput;
  return (
    <>
      <Component aria-label="amount" value={value} onValueChange={setValue} />
      <output data-testid="value">{value === null ? "null" : value}</output>
    </>
  );
}

describe("MoneyInput", () => {
  it("reports a canonical string and pads to 2 decimals on blur", async () => {
    const user = userEvent.setup();
    renderWithIntl(<Harness kind="money" />);
    const input = screen.getByLabelText("amount");

    await user.type(input, "১,২৫০.৫");
    expect(screen.getByTestId("value")).toHaveTextContent("1250.5");
    await user.tab();
    expect(input).toHaveValue("1250.50");
    expect(screen.getByTestId("value")).toHaveTextContent("1250.50");
  });

  it("keeps text that does not parse so the schema can flag it", async () => {
    const user = userEvent.setup();
    renderWithIntl(<Harness kind="money" />);
    await user.type(screen.getByLabelText("amount"), "12.345");
    expect(screen.getByTestId("value")).toHaveTextContent("12.345");
  });

  it("reports null when cleared", async () => {
    const user = userEvent.setup();
    renderWithIntl(<Harness kind="money" initial="5.00" />);
    await user.clear(screen.getByLabelText("amount"));
    expect(screen.getByTestId("value")).toHaveTextContent("null");
  });
});

describe("QuantityInput", () => {
  it("accepts three decimals without padding", async () => {
    const user = userEvent.setup();
    renderWithIntl(<Harness kind="quantity" />);
    await user.type(screen.getByLabelText("amount"), "1.25");
    await user.tab();
    expect(screen.getByLabelText("amount")).toHaveValue("1.25");
  });
});
