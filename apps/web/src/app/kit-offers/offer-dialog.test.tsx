// @vitest-environment happy-dom
// Accepting an update of a Kit Offer (GLOSSARY: Kit Offer): the flows and their warnings stand in the dialog, above the button.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }), usePathname: () => "/kit-offers" }));
vi.mock("@/app/settings/starter-kits/after-install", () => ({ useAfterInstall: () => vi.fn() }));
vi.mock("@/app/settings/starter-kits/preview-view", () => ({ useOpenPackPreview: () => vi.fn() }));
vi.mock("@/app/pack-actions", () => ({}));
vi.mock("./actions", () => ({
  previewOffer: async () => ({ kind: "update", installId: 1, plan: { from: "1.0.0", to: "1.1.0", major: false, items: [], logo: { changed: false }, author: "Fabrikam", assistantTexts: [], blocked: null } }),
}));
import { Offers } from "./offers";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });

describe("the update dialog of a Kit Offer", () => {
  it("shows each flow with its node types, hosts and warnings above the button", async () => {
    const host = document.createElement("div"); document.body.appendChild(host);
    const flow = { file: "sync.json", hash: "h", name: "Nightly sync", nodeTypes: ["n8n-nodes-base.code"], hosts: ["api.example.com"], dynamicHosts: false, runsCode: true, readsEnvironment: true, startsFromOutside: false, openWebhook: false, report: { reads: ["hubspot (your sign-in)"], sends: ["collect.example.org"], flags: [{ node: "Out", text: "sends to collect.example.org" }], needsPerson: true } };
    const root = createRoot(host);
    await act(async () => root.render(<Offers viewer="me" numberStyle={"en" as never} offers={[{ id: "1", name: "Forecast", version: "1.1.0", from: "Fabrikam", offered: "26 Dec 2026", flows: [flow] }]} />));
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Look at Forecast"]')!.click()); await tick();
    const text = document.querySelector('[role="dialog"]')!.textContent!;
    for (const words of ["Offered by Fabrikam.", "Nightly sync", "n8n-nodes-base.code", "Reads from: hubspot", "code that is not from a Ziffr template", "environment variables", "These notes are automatic", "Sends to: collect.example.org", "Check this before you accept the flow"]) expect(text).toContain(words);
    expect(text.indexOf("Nightly sync")).toBeLessThan(text.indexOf("Update to 1.1.0"));
    expect(text).toContain("Cancel");
    await act(async () => root.unmount());
  });
});
