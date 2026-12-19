// @vitest-environment happy-dom
// The "Tell me by" choice of an Alert (GLOSSARY: Alert, Channel): only the ways the person can be reached here, and an
// Alert already stored with a way no longer connected keeps it, marked "not connected". Server actions are replaced.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MyAlert } from "@ziffr/core/alerts";

vi.mock("@/app/alert-actions", () => ({ createAlert: vi.fn(), deleteAlert: vi.fn(), updateAlert: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }), usePathname: () => "/settings/alerts", useSearchParams: () => new URLSearchParams() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
import { AlertRows } from "./alerts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const alert = (delivery: MyAlert["delivery"]): MyAlert => ({ id: 1, metric: { id: 1, slug: "cash", name: "Cash" }, condition: { kind: "below", value: "10" }, delivery, includeUnapproved: false, webhookIds: [], pausedByPerson: false, paused: null, state: "armed", firedAt: null, createdAt: "2026-01-01T00:00:00Z" });
let host: HTMLElement; let root: Root;
afterEach(() => { act(() => root.unmount()); host.remove(); });

/** Opens the editor of the one Alert and returns the texts of the "Tell me by" options. */
function ways(a: MyAlert, deliveries: MyAlert["delivery"][]): string[] {
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  act(() => root.render(<AlertRows alerts={[a]} deliveries={deliveries} />));
  act(() => { (host.querySelector("[aria-label='Edit the Alert']") as HTMLButtonElement).click(); });
  return [...host.querySelectorAll("#alert-delivery option")].map((o) => o.textContent ?? "");
}

describe("Tell me by", () => {
  it("offers my usual way, email and only the chat apps the person is connected to", () => {
    expect(ways(alert("usual"), ["usual", "email", "slack"])).toEqual(["my usual way", "email", "Slack"]);
  });
  it("keeps a stored way that is no longer connected, marked not connected, and says so", () => {
    expect(ways(alert("telegram"), ["usual", "email", "slack"])).toEqual(["my usual way", "email", "Slack", "Telegram (not connected)"]);
    expect(host.textContent).toContain("no longer connected to Telegram");
  });
});
