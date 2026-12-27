// @vitest-environment happy-dom
// The panel of all looks of Appearance (GLOSSARY: App Look, App Content): one row and menu per design, one's own pick,
// names as text, and the button in the editor's top bar that opens it.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LookList, ShownLook } from "./look-list";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLElement; let root: Root;
const download = vi.fn(); const select = vi.fn(); const pick = vi.fn(); const all = vi.fn();
const row = { swatches: ["#000", "#fff"] };

beforeEach(async () => {
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  await act(async () => {
    root.render(
      <>
        <ShownLook name="Mine" swatches={["#000"]} teamDefault onAll={all} />
        <LookList label="App Looks" count="2 of 20" selected="a" busy={false} onSelect={select} open onOpenChange={() => {}} footer="The dot marks your own look."
          actions={<button>Load a look file</button>} mine={{ checked: "a", disabled: false, onPick: pick }}
          groups={[{ heading: "This Workspace", rows: [
            { ...row, key: "a", name: "Mine", teamDefault: true, menu: [{ label: "Download", onClick: download }] },
            { ...row, key: "b", name: "<img src=x>", menu: [] },
          ] }]} />
      </>,
    );
  });
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.clearAllMocks(); });

const panel = () => document.querySelector<HTMLElement>('[data-slot="sheet-content"]')!;
const button = (text: string) => [...document.querySelectorAll("button")].find((b) => b.textContent?.startsWith(text))!;
const click = (el: HTMLElement) => act(async () => { el.click(); });

describe("LookList", () => {
  it("opens from the top bar, which names the design shown", async () => {
    expect(host.textContent).toContain("Team default");
    await click(button("All looks"));
    expect(all).toHaveBeenCalled();
  });

  it("lists each design once with its mark and menu, a name only as text", async () => {
    expect(panel().querySelector('[aria-current="true"]')!.textContent).toBe("Mine");
    expect(panel().textContent).toContain("2 of 20");
    expect(panel().textContent).toContain("Team default");
    expect(panel().textContent).toContain("The dot marks your own look.");
    expect(panel().querySelector("img")).toBeNull();
    await click(button("<img"));
    expect(select).toHaveBeenCalledWith("b");
    await click(button("More for Mine"));
    await click(document.querySelector<HTMLElement>('[role="menuitem"]')!);
    expect(download).toHaveBeenCalled();
  });

  it("picks one's own look with a radio per design", async () => {
    const radio = (name: string) => panel().querySelector<HTMLElement>(`[role="radio"][aria-label="Use ${name} for me"]`)!;
    expect(radio("Mine").getAttribute("aria-checked")).toBe("true");
    await click(radio("<img src=x>"));
    expect(pick).toHaveBeenCalledWith("b");
  });
});
