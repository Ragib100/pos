import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import {
  ShortcutProvider,
  useRegisteredShortcuts,
  useShortcut,
  type ShortcutLayer,
} from "./shortcut-provider";

function Bind({
  keys,
  onPress,
  layer,
  enabled,
}: {
  keys: string;
  onPress: () => void;
  layer?: ShortcutLayer;
  enabled?: boolean;
}) {
  useShortcut(keys, onPress, { description: `press ${keys}`, layer, enabled });
  return null;
}

function List() {
  const entries = useRegisteredShortcuts();
  return <output data-testid="list">{entries.map((e) => e.keys).join(",")}</output>;
}

describe("ShortcutProvider", () => {
  it("runs the handler and prevents the browser default", async () => {
    const onPress = vi.fn();
    render(
      <ShortcutProvider>
        <Bind keys="F5" onPress={onPress} />
      </ShortcutProvider>,
    );
    const event = new KeyboardEvent("keydown", { key: "F5", cancelable: true, bubbles: true });
    act(() => {
      window.dispatchEvent(event);
    });
    expect(onPress).toHaveBeenCalledOnce();
    expect(event.defaultPrevented).toBe(true);
  });

  it("keeps function keys working in a text field but not plain keys", async () => {
    const user = userEvent.setup();
    const onF2 = vi.fn();
    const onH = vi.fn();
    render(
      <ShortcutProvider>
        <Bind keys="F2" onPress={onF2} />
        <Bind keys="h" onPress={onH} />
        <input aria-label="scan" />
      </ShortcutProvider>,
    );
    await user.click(screen.getByLabelText("scan"));
    await user.keyboard("h{F2}");
    expect(onH).not.toHaveBeenCalled();
    expect(onF2).toHaveBeenCalledOnce();
    expect(screen.getByLabelText("scan")).toHaveValue("h");
  });

  it("gives an open dialog layer the keyboard", async () => {
    const user = userEvent.setup();
    const page = vi.fn();
    const dialog = vi.fn();
    function Screen() {
      const [open, setOpen] = useState(true);
      return (
        <>
          <Bind keys="Escape" onPress={page} />
          {open ? (
            <Bind
              keys="Escape"
              layer="dialog"
              onPress={() => {
                dialog();
                setOpen(false);
              }}
            />
          ) : null}
        </>
      );
    }
    render(
      <ShortcutProvider>
        <Screen />
      </ShortcutProvider>,
    );
    await user.keyboard("{Escape}");
    expect(dialog).toHaveBeenCalledOnce();
    expect(page).not.toHaveBeenCalled();
    await user.keyboard("{Escape}");
    expect(page).toHaveBeenCalledOnce();
  });

  it("lists registered shortcuts and drops disabled ones", () => {
    const { rerender } = render(
      <ShortcutProvider>
        <Bind keys="F2" onPress={() => {}} />
        <Bind keys="F3" onPress={() => {}} />
        <List />
      </ShortcutProvider>,
    );
    expect(screen.getByTestId("list")).toHaveTextContent("F2,F3");
    rerender(
      <ShortcutProvider>
        <Bind keys="F2" onPress={() => {}} />
        <Bind keys="F3" onPress={() => {}} enabled={false} />
        <List />
      </ShortcutProvider>,
    );
    expect(screen.getByTestId("list")).toHaveTextContent(/^F2$/);
  });
});
