// @vitest-environment happy-dom
// Record a value from a Metric's page (GLOSSARY: Check-in, Rating, Step): a Number Metric gets the number form under "Record a value"; a Rating gets "Check in"
// with its Steps and sends the chosen Step through the check-in action; a lapsed plan says so in the form instead of hiding the button.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ recordValue: vi.fn(async () => ({ ok: true, detail: "ok" })), recordCheckIn: vi.fn(async () => ({ ok: true, detail: "Recorded." })) }));
vi.mock("@/app/series-actions", () => actions);
vi.mock("./undo-value-button", () => ({ UndoValue: () => null }));
vi.mock("@/components/asked-note", () => ({ AskedNote: () => null }));
import { RecordValue, type RecordOffer } from "./record-value";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
const base: RecordOffer = { metricId: 7, name: "Delivery", rule: "A newer value replaces the older", placeholder: "Value", numberStyle: "1,234.5" as never, periods: [{ start: "2026-12-01", label: "December 2026", has: null }, { start: "2026-11-01", label: "November 2026", has: "3" }], asked: null };
async function mount(offer: RecordOffer) {
  const host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  await act(async () => { root.render(<RecordValue offer={offer} />); });
}
afterEach(() => { act(() => root.unmount()); document.body.replaceChildren(); vi.clearAllMocks(); });
const trigger = () => document.querySelector("button")!;
const open = async () => { await act(async () => { trigger().click(); }); await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };

describe("the button on a Metric's page", () => {
  it("says Record a value for a Number Metric and asks for a number", async () => {
    await mount(base);
    expect(trigger().textContent).toContain("Record a value");
    await open();
    expect(document.querySelector('input[name="value"]')).not.toBeNull();
  });

  it("says Check in for a Rating, offers its Steps, and sends the Step chosen", async () => {
    await mount({ ...base, notes: false, checkIn: { question: "How is this going, and what changed?", steps: [{ label: "Off track", value: 1 }, { label: "On track", value: 2 }, { label: "Not applicable", value: -1 }] } });
    expect(trigger().textContent).toContain("Check in");
    await open();
    const labels = [...document.querySelectorAll("label")].map((l) => l.textContent?.trim());
    expect(labels).toEqual(expect.arrayContaining(["Off track", "On track", "Not applicable"]));
    expect(document.querySelector('input[name="value"]')).toBeNull();
    const submit = [...document.querySelectorAll("button")].find((b) => b.textContent === "Check in" && b.getAttribute("type") === "submit")!;
    expect(submit.hasAttribute("disabled")).toBe(true);
    const step = [...document.querySelectorAll("label")].find((l) => l.textContent?.trim() === "On track")!;
    await act(async () => { (step.querySelector("[role=radio], input, button") as HTMLElement).click(); });
    await act(async () => { submit.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
    expect(actions.recordCheckIn).toHaveBeenCalledWith(7, { step: 2, period: "2026-12-01" });
  });

  it("says why no check-in is taken when the plan has lapsed, and shows no Steps", async () => {
    await mount({ ...base, checkIn: { unavailable: "Your plan no longer includes Ratings, so no new check-in is taken. What is recorded stays." } });
    await open();
    expect(document.body.textContent).toContain("no longer includes Ratings");
    expect(document.querySelector('input[name="value"]')).toBeNull();
    expect(actions.recordCheckIn).not.toHaveBeenCalled();
  });
});
