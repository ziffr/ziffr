// @vitest-environment happy-dom
// "Archive and delete" on a Metric's Settings card (GLOSSARY: Archived Metric): each button shows only where the ⋯ menu offers it.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./archive-metric", () => ({ useBringBack: () => vi.fn() }));
import { SettingsDanger, OPEN_METRIC_DIALOG } from "./settings-danger";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLElement; let root: Root;
async function mount(archive: { allowed: boolean; archived: boolean }, canDelete: boolean) {
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  await act(async () => { root.render(<SettingsDanger metricId={1} name="Orders" archive={archive} canDelete={canDelete} />); });
}
afterEach(() => { act(() => root.unmount()); document.body.replaceChildren(); });

describe("Archive and delete", () => {
  it("shows nothing without a permission", async () => {
    await mount({ allowed: false, archived: false }, false);
    expect(host.textContent).toBe("");
  });
  it("offers Archive and Delete to who may, and asks the toolbar to open the dialog", async () => {
    await mount({ allowed: true, archived: false }, true);
    expect(host.textContent).toContain("Archive and delete");
    const seen: string[] = [];
    window.addEventListener(OPEN_METRIC_DIALOG, (e) => seen.push((e as CustomEvent<string>).detail));
    const buttons = [...host.querySelectorAll("button")];
    expect(buttons.map((b) => b.textContent)).toEqual(["Archive this Metric…", "Delete this Metric…"]);
    await act(async () => { buttons.forEach((b) => b.click()); });
    expect(seen).toEqual(["archive", "delete"]);
  });
  it("offers Bring back for an archived Metric and no Delete without the right", async () => {
    await mount({ allowed: true, archived: true }, false);
    expect([...host.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Bring this Metric back"]);
  });
});
