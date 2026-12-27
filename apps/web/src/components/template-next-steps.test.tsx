// @vitest-environment happy-dom
// The Next steps panel after a template download (spec 0130, decision 5; GLOSSARY: Automation Template, Feed Check): the steps with the
// person's own values, a button to Check my setup on a fixed path with the Feed's id, none when the id is not a Feed id, and no Feed Key.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/app/feed-template-actions", () => ({ emailTemplateSteps: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const { TemplateNextSteps } = await import("./template-next-steps");

const ID = "feed-0b9a6d3e-1c2f-4a5b-8c7d-9e0f1a2b3c4d";
const next = {
  steps: [
    { text: "Make a Feed Key for \u201cBilling\u201d.", link: "feeds" as const },
    { text: "Open the credential `Ziffr Feed Key: Billing` and paste your Feed Key." },
    { text: `Press **Check my setup** or open https://ziffr.example/connectors/coming-in/feeds?check=${ID}.`, link: "check" as const },
  ],
  tried: "Not yet tried against a real account. It is tested against recorded answers only.",
  watch: ["In Ziffr, **Check my setup** lists every Metric as ready; the Feed's last call shows `changed`."],
};
let host: HTMLElement; let root: Root;
beforeEach(() => { host = document.createElement("div"); document.body.append(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });
const links = () => [...host.querySelectorAll("a")].map((a) => ({ text: a.textContent, href: a.getAttribute("href") }));

describe("TemplateNextSteps", () => {
  it("shows the steps, the last one with a link to this Feed's check, and the watch line", () => {
    act(() => root.render(<TemplateNextSteps next={next} mail={{ tool: "n8n", template: "zoho-forecast", metrics: [1], feedId: ID }} />));
    expect(host.querySelectorAll("ol li")).toHaveLength(3);
    expect(host.querySelector("code")?.textContent).toBe("Ziffr Feed Key: Billing");
    expect(links()).toContainEqual({ text: "Open Check my setup", href: `/connectors/coming-in/feeds?check=${ID}` });
    expect(links()).toContainEqual({ text: "Make a Feed Key", href: `/connectors/coming-in/feeds?feed=${ID}` });
    expect(host.textContent).toContain("lists every Metric as ready");
    expect(host.textContent).toContain("Not yet tried against a real account.");
    expect(host.textContent).toContain("Email me these steps");
    expect(host.innerHTML).not.toMatch(/zk_/);
  });

  it("gives no check link for an id that is not a Feed id, and no link at all from text in the steps", () => {
    act(() => root.render(<TemplateNextSteps next={next} mail={{ tool: "n8n", template: "zoho-forecast", metrics: [1], feedId: "x&next=https://evil.example" }} />));
    expect(links().map((l) => l.href)).toEqual(["/connectors/coming-in/feeds"]);
    expect(host.innerHTML).not.toContain('href="https://');
  });
});
