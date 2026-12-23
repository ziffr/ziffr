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
const base: RecordOffer = { metricId: 7, name: "Delivery", rule: "A newer value replaces the older", placeholder: "Value", numberStyle: "1,234.5" as never, periods: [{ start: "2026-12-01", label: "December 2026", has: null }, { start: "2026-11-01", label: "November 2026", has: "3" }], current: "2026-12-01", asked: null };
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
    expect(labels).toEqual(expect.arrayContaining(["Off track", "On track", expect.stringMatching(/^Not applicable/)]));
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

describe("the check-in shows the Scale (spec 0122)", () => {
  const status = [{ label: "Off track", value: 1 }, { label: "At risk", value: 2 }, { label: "On track", value: 3 }, { label: "Done", value: 4 }];
  const submit = () => [...document.querySelectorAll("button")].find((b) => b.textContent === "Check in" && b.getAttribute("type") === "submit")!;
  const radio = (text: string) => [...document.querySelectorAll("label")].find((l) => l.textContent?.includes(text))!.querySelector("[role=radio]") as HTMLElement;

  it("gives a card per Step with its meaning, the direction line, the latest check-in, Not applicable apart, and Save off until one is picked", async () => {
    await mount({ ...base, notes: false, checkIn: { question: "Q?", polarity: "higher", last: { period: "Week 50", value: 2 }, steps: [...status, { label: "Not applicable", value: -1 }] } });
    await open();
    const text = document.body.textContent!;
    expect(text).toContain("← Worse");
    expect(text).toContain("Better →");
    expect(text).toContain("Will miss the goal unless something changes");
    expect(text).toContain("counts as answered, left out of averages");
    expect(document.querySelector("[data-testid=last-check-in]")!.textContent).toBe("Latest check-in, Week 50: At risk");
    expect(document.querySelectorAll("[role=radiogroup]")).toHaveLength(1);
    expect(document.querySelectorAll("[role=radio]")).toHaveLength(5);
    expect(submit().hasAttribute("disabled")).toBe(true);
    await act(async () => { radio("Not applicable").click(); });
    expect(submit().hasAttribute("disabled")).toBe(false);
    expect(document.body.textContent).toContain("counts as answered and is left out of averages");
  });

  it("gives a long Scale a numbered row, its two ends and the picked number spelled out", async () => {
    const ten = Array.from({ length: 10 }, (_, i) => ({ label: String(i + 1), value: i + 1 }));
    await mount({ ...base, notes: false, checkIn: { question: "Q?", polarity: "higher", steps: ten } });
    await open();
    expect(document.body.textContent).toContain("Not at all");
    expect(document.body.textContent).toContain("Completely");
    expect(document.querySelectorAll("[role=radio]")).toHaveLength(10);
    expect(document.body.textContent).not.toContain("Latest check-in");
    expect(document.body.textContent).not.toContain("counts as answered");
    await act(async () => { radio("7").click(); });
    expect(document.querySelector("[role=status]")!.textContent).toBe("7 of 10");
    expect(submit().hasAttribute("disabled")).toBe(false);
  });
});

describe("standing in for several people", () => {
  it("has one button each, and sends the value for the person of the button pressed", async () => {
    await mount({ ...base, forWhom: { token: 11, name: "Sara" }, also: [{ ...base, forWhom: { token: 12, name: "Uma" } }] });
    const buttons = [...document.querySelectorAll("button")];
    expect(buttons.map((b) => b.textContent?.trim())).toEqual(["Record for Sara", "Record for Uma"]);
    await act(async () => { buttons[1].click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
    expect(document.body.textContent).toContain("standing in for Uma");
    const input = document.querySelector('input[name="value"]') as HTMLInputElement;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "9"); input.dispatchEvent(new Event("input", { bubbles: true })); });
    await act(async () => { input.form!.requestSubmit(); await new Promise((r) => setTimeout(r, 5)); });
    expect(actions.recordValue).toHaveBeenCalledWith(7, expect.objectContaining({ value: "9", forToken: 12 }));
  });
});
