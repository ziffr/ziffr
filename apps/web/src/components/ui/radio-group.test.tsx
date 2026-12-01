// @vitest-environment happy-dom
// Enter on a radio choice sends its form, as on a browser's own radio button (spec 0079).
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "./radio-group";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLElement; let root: Root;
async function mount(sent: () => void, off = false) {
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  await act(async () => {
    root.render(
      <form onSubmit={(e) => { e.preventDefault(); sent(); }}>
        <RadioGroup defaultValue="a"><RadioGroupItem value="a" aria-label="A" /><RadioGroupItem value="b" aria-label="B" /></RadioGroup>
        <Button type="button">Cancel</Button>
        <Button type="submit" disabled={off}>Make</Button>
      </form>,
    );
  });
}
const press = (key: string) => act(async () => {
  host.querySelector('[role="radio"][aria-label="B"]')!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

describe("Enter on a radio choice", () => {
  it("sends the form", async () => {
    const sent = vi.fn();
    await mount(sent);
    await press("Enter");
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it("does nothing while the form's submit button is off", async () => {
    const sent = vi.fn();
    await mount(sent, true);
    await press("Enter");
    expect(sent).not.toHaveBeenCalled();
  });

  it("leaves other keys alone", async () => {
    const sent = vi.fn();
    await mount(sent);
    await press("a");
    expect(sent).not.toHaveBeenCalled();
  });
});
