// @vitest-environment happy-dom
// The Slack row's own button (GLOSSARY: Chat Connection): "Disconnect my Slack account" for whoever is linked, asking
// first, and nothing happens if they say no.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ unlinkSlack: vi.fn(async () => ({})) }));
vi.mock("server-only", () => ({}));
vi.mock("@/app/connector-actions", () => ({ connectSlack: vi.fn(), disconnectSlack: vi.fn(), slackLinkCode: vi.fn(), setSlackHere: vi.fn(), slackRemindersAgain: vi.fn(), unlinkSlack: actions.unlinkSlack }));
vi.mock("@/app/auth-actions", () => ({ switchWorkspace: vi.fn() }));
vi.mock("./channels", () => ({ SetupGuide: () => null }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
import { SlackPanel } from "./slack-panel";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLElement; let root: Root;
afterEach(async () => { await act(async () => root.unmount()); host.remove(); document.body.innerHTML = ""; actions.unlinkSlack.mockClear(); });
const connection = { canManage: false, team: { name: "Acme", connectedAt: "2026-12-01", customizes: true, slashCommand: true }, linkedPeople: 2 } as never;
async function show(link: "code" | "email" | null) {
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  await act(async () => { root.render(<SlackPanel connection={connection} link={link} stopped={false} head={{ connected: true, sentence: "Connected." }} />); });
}
const button = (name: string) => [...document.querySelectorAll<HTMLElement>("button")].find((b) => b.textContent === name);
const click = (el: HTMLElement | undefined) => act(async () => { el!.click(); await new Promise((r) => setTimeout(r, 20)); });

describe("Disconnect my Slack account", () => {
  it("is not offered to someone who is not linked", async () => {
    await show(null);
    expect(button("Link my Slack account")).toBeDefined();
    expect(button("Disconnect my Slack account")).toBeUndefined();
  });
  it("sits next to Link another account, asks first and says the email match will not return", async () => {
    await show("email");
    expect(button("Link another account")).toBeDefined();
    await click(button("Disconnect my Slack account"));
    expect(document.body.textContent).toMatch(/will not look for you on Slack by your email address again until you link an account yourself/);
    expect(actions.unlinkSlack).not.toHaveBeenCalled();
    await click(button("Cancel"));
    expect(actions.unlinkSlack).not.toHaveBeenCalled();
    await click(button("Disconnect my Slack account"));
    await click([...document.querySelectorAll<HTMLElement>("[role=alertdialog] button")].find((b) => b.textContent === "Disconnect my Slack account"));
    expect(actions.unlinkSlack).toHaveBeenCalledTimes(1);
  });
});
