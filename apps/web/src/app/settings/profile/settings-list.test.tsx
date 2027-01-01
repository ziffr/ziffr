// @vitest-environment happy-dom
// Your settings (spec 0152): the list's rows, and a panel that follows the address's #hash.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/auth-actions", () => ({ signOut: async () => {} }));
import { SettingsList, type SettingsRow } from "./settings-list";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const rows: SettingsRow[] = [
  { id: "name", label: "Name and colour", value: "Ada", panel: { content: <p>the name form</p> } },
  { id: "sign-in", label: "Sign-in address", value: "ada@example.com" },
];
const remove: SettingsRow = { id: "delete-account", label: "Delete my account", panel: { title: "Delete your account", content: <p>the plan</p> } };
let host: HTMLElement; let root: Root;
async function show(hash: string, r: SettingsRow | null = remove, demo = false) {
  window.history.replaceState(null, "", `/settings/profile${hash}`);
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => root.render(<SettingsList groups={[{ title: "About you", rows }, { title: "Your data", rows: [] }]} remove={r} demo={demo} />));
}
const dialog = () => document.querySelector('[role="dialog"]');
const click = (el: Element) => act(async () => (el as HTMLElement).click());
afterEach(async () => { await act(async () => root.unmount()); document.body.innerHTML = ""; });

describe("SettingsList", () => {
  it("shows each row's value, leaves out an empty group and gives a read-only row no button", async () => {
    await show("");
    expect(host.textContent).toContain("ada@example.com");
    expect(host.textContent).not.toContain("Your data");
    expect(host.querySelector("#row-sign-in")).toBeNull();
    expect(dialog()).toBeNull();
  });

  it("opens a row's panel under its #hash and drops the hash on Escape", async () => {
    await show("");
    await click(host.querySelector("#row-name")!);
    expect(window.location.hash).toBe("#name");
    expect(dialog()?.textContent).toContain("the name form");
    await act(async () => { document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    await act(() => new Promise((done) => setTimeout(done, 50)));
    expect(window.location.hash).toBe("");
  });

  it("opens the panel a link names, and closing it stays on the page", async () => {
    await show("#delete-account");
    expect(dialog()?.textContent).toContain("Delete your account");
    await click([...dialog()!.querySelectorAll("button")].find((b) => b.textContent === "Close")!);
    expect(window.location.pathname + window.location.hash).toBe("/settings/profile");
    expect(dialog()).toBeNull();
  });

  it("follows Back", async () => {
    await show("#name");
    await act(async () => { window.history.replaceState(null, "", "/settings/profile"); window.dispatchEvent(new PopStateEvent("popstate")); });
    expect(dialog()).toBeNull();
  });

  it("opens nothing for a matter the person does not have", async () => {
    await show("#delete-account", null);
    expect(dialog()).toBeNull();
    expect(host.textContent).not.toContain("Delete my account");
  });

  it("offers leaving the demo instead of signing out", async () => {
    await show("", null, true);
    expect(host.querySelector('a[href="/demo/leave"]')?.textContent).toContain("Leave the demo");
  });
});
