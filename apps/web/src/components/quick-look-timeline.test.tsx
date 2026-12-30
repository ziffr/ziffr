// @vitest-environment happy-dom
// The Timeline in a quick look (GLOSSARY: Quick look): open things first, the filter, "Show earlier", and adding or
// marking done through the existing actions, offered only where the core says so.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { QuickLookMetric } from "@ziffr/core/quick-look";
import type { QuickLookTimeline as Timeline } from "@ziffr/core/quick-look-timeline";
import { QuickLookTimeline } from "./quick-look-timeline";

const read = vi.fn(); const markTaskDone = vi.fn(); const assignInPlace = vi.fn(); const writeNote = vi.fn(); const readThread = vi.fn(); const setActionStatus = vi.fn();
vi.mock("@/app/quick-look-actions", () => ({ quickLookTimeline: (...a: unknown[]) => read(...a) }));
vi.mock("@/app/canvas-actions", () => ({ readThread: (...a: unknown[]) => readThread(...a), markTaskDone: (...a: unknown[]) => markTaskDone(...a), assignInPlace: (...a: unknown[]) => assignInPlace(...a) }));
vi.mock("@/app/actions", () => ({ replyToAction: vi.fn(), setActionStatus: (...a: unknown[]) => setActionStatus(...a) }));
vi.mock("@/app/value-note-actions", () => ({ writeNote: (...a: unknown[]) => writeNote(...a) }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const metric = { name: "Visits", slug: "visits", period: "month", decimals: 0, unit: "", unit_position: "after", polarity: "higher", kind: "number" } as unknown as QuickLookMetric;
const at = "2026-11-03T10:00:00Z";
const row = { type: "action" as const, status: "open" as const, breakdownLabel: null, assigneeName: "Ben", dueDate: null, periodLabel: "Jan 2025", at, mayMarkDone: false, mayClose: false, mayReopen: false };
const page = (over: Partial<Timeline> = {}): Timeline => ({
  metricId: 7, earlier: "2026-10-01", unvalued: null, people: [{ id: "ben", name: "Ben", me: false }],
  open: [{ ...row, id: 1, kind: "task", question: "Look into it", mayMarkDone: true }],
  periods: [
    { period: "2026-11-01", label: "Nov 2026", value: 12, mayWriteNote: true, entries: [{ type: "note", at, note: { id: 3, words: "Trade fair.", author: "Sara", correctedBy: null, at, addedLater: false, writtenWhenItShowed: null } }] },
    { period: "2026-10-01", label: "Oct 2026", value: 9, mayWriteNote: false, entries: [{ ...row, id: 2, kind: "question", status: "answered", question: "Why so low?" }] },
  ],
  ...over,
});
const button = (words: string) => [...document.querySelectorAll<HTMLElement>("button, [role=menuitem]")].find((b) => b.textContent!.trim() === words);
const press = (words: string) => act(async () => button(words)!.click());
let root: ReturnType<typeof createRoot>; let el: HTMLElement;
const show = async () => { el = document.body.appendChild(document.createElement("div")); root = createRoot(el); await act(async () => root.render(<QuickLookTimeline metric={metric} numberStyle={"en" as never} />)); };

beforeEach(() => { for (const f of [read, markTaskDone, assignInPlace, writeNote, readThread, setActionStatus]) f.mockReset(); read.mockResolvedValue(page()); });
afterEach(async () => { await act(async () => root.unmount()); document.body.innerHTML = ""; });

describe("the Timeline of a quick look", () => {
  it("lists what is open first, then the periods, and filters by kind", async () => {
    await show();
    const all = el.textContent!;
    expect(all.indexOf("Look into it")).toBeLessThan(all.indexOf("Nov 2026"));
    expect(all).toContain("Trade fair.");
    await press("Notes");
    expect(el.textContent).toContain("Trade fair.");
    expect(el.textContent).not.toContain("Look into it");
    expect(el.textContent).not.toContain("Oct 2026");
    await press("Questions");
    expect(el.textContent).toContain("Why so low?");
    expect(el.textContent).not.toContain("Nov 2026");
  });

  it("adds the earlier periods under the ones shown", async () => {
    await show();
    read.mockImplementation(async (_slug: string, before: string | null) => (before ? page({ open: [], people: [], earlier: null, periods: [{ period: "2026-09-01", label: "Sep 2026", value: 4, mayWriteNote: false, entries: [] }] }) : page()));
    await press("Show earlier");
    expect(read).toHaveBeenLastCalledWith("visits", "2026-10-01");
    expect(el.textContent).toContain("Nov 2026");
    expect(el.textContent).toContain("Sep 2026");
    expect(button("Show earlier")).toBeUndefined();
  });

  it("marks a task done with the words in the reply box and reads the Timeline again", async () => {
    readThread.mockResolvedValue({ status: "open", kind: "task", mayReply: true, createdAt: at, asker: "Sara", assignee: "Ben", messages: [] });
    await show();
    await act(async () => [...el.querySelectorAll("button")].find((b) => b.textContent!.includes("Look into it"))!.click());
    await press("Mark done");
    expect(markTaskDone).toHaveBeenCalledWith(1, null, expect.any(FormData));
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("offers a note only on a period the person may write on, and saves it there", async () => {
    await show();
    await press("Add");
    await press("Note");
    const options = [...el.querySelectorAll("option")].map((o) => o.value);
    expect(options).toEqual(["2026-11-01"]);
    const field = el.querySelector("textarea")!;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field, "Ill."); field.dispatchEvent(new Event("input", { bubbles: true })); });
    await act(async () => el.querySelector("form")!.requestSubmit());
    expect(writeNote).toHaveBeenCalledWith(7, "2026-11-01", "Ill.");
  });

  it("keeps the form and says why when a question is refused", async () => {
    assignInPlace.mockResolvedValue({ error: "Ben cannot see this Metric." });
    await show();
    await press("Add");
    await press("Question");
    await act(async () => el.querySelector("form")!.requestSubmit());
    expect(assignInPlace).toHaveBeenCalledWith({ metricId: 7, period: "2026-11-01", assigneeId: "ben", kind: "question", text: "What happened with Visits in Nov 2026?", due: null });
    expect(el.querySelector("[role=alert]")!.textContent).toBe("Ben cannot see this Metric.");
  });

  it("has no Add for someone who may add nothing", async () => {
    read.mockResolvedValue(page({ people: [], periods: page().periods.map((p) => ({ ...p, mayWriteNote: false })) }));
    await show();
    expect(button("Add")).toBeUndefined();
  });
});
