// @vitest-environment happy-dom
// The designs table of Appearance (GLOSSARY: App Look, App Content): rows with their buttons, folding, names as text.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LookList } from "./look-list";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLElement; let root: Root;
const download = vi.fn(); const select = vi.fn(); const pick = vi.fn();
const row = { swatches: ["#000", "#fff"], menu: [] };

beforeEach(async () => {
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  await act(async () => {
    root.render(
      <LookList label="App Content" count="2 of 50" selected="a" busy={false} onSelect={select} actions={<button>Load a look file</button>} mine={{ checked: "a", disabled: false, onPick: pick }}
        groups={[{ heading: "This Workspace", rows: [
          { ...row, key: "a", name: "Mine", teamDefault: true, actions: [{ label: "Download", onClick: download }] },
          { ...row, key: "b", name: "<img src=x>", actions: [] },
        ] }]} />,
    );
  });
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.clearAllMocks(); });

const button = (text: string) => [...host.querySelectorAll("button")].find((b) => b.textContent?.startsWith(text))!;
const click = (el: HTMLElement) => act(async () => { el.click(); });

describe("LookList", () => {
  it("lists each design with its marks and visible buttons, a name only as text", async () => {
    expect(host.querySelector('[aria-current="true"]')!.textContent).toBe("Mine");
    expect(host.textContent).toContain("Shown");
    expect(host.querySelector("img")).toBeNull();
    await click(button("Download"));
    expect(download).toHaveBeenCalled();
    await click(button("<img"));
    expect(select).toHaveBeenCalledWith("b");
  });

  it("picks one's own look with a radio per design", async () => {
    const radio = (name: string) => host.querySelector<HTMLElement>(`[role="radio"][aria-label="Use ${name} for me"]`)!;
    expect(radio("Mine").getAttribute("aria-checked")).toBe("true");
    await click(radio("<img src=x>"));
    expect(pick).toHaveBeenCalledWith("b");
  });

  it("folds, still naming the design shown and keeping its own buttons", async () => {
    await click(button("App Content"));
    expect(host.querySelector("table")).toBeNull();
    expect(host.textContent).toContain("Mine");
    expect(host.textContent).toContain("Team default");
    expect(button("Load a look file")).toBeDefined();
  });
});
