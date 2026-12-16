// @vitest-environment happy-dom
// Taking a Takeaway off the Analyze screen (ticket #3173): it drops only the client-side card, Undo brings the same card back in its
// place for a short while, and the focus goes to the next card or to the question button. Nothing saved is touched.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const toastMock = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("sonner", () => ({ toast: Object.assign(toastMock, { error: vi.fn(), success: vi.fn() }) }));
vi.mock("./save-widget", () => ({ keepAsWidget: vi.fn() }));
vi.mock("@/views/analysis-body", () => ({ AnalysisResult: () => <p>words</p> }));
vi.mock("@/views/result", () => ({ ResultCharts: () => null }));
vi.mock("@/components/judgement-line", () => ({ JudgementLine: () => null }));
import { Results, useResults, removeResult, restoreResult, UNDO_MS, type ResultItem } from "./results";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLElement; let root: Root;
afterEach(() => { if (root) act(() => root.unmount()); host?.remove(); toastMock.mockClear(); });

const item = (key: number): ResultItem => ({ key, entry: { id: `m${key}`, generic: "g" } as never, title: `Question ${key}`, about: [], done: { ok: true, takeaway: { chart: [] }, widget: null, recipe: null } as never });
const start = [item(3), item(2), item(1)];
let api: ReturnType<typeof useResults>;
function Harness() {
  api = useResults(start);
  return <div><p data-sentence><button>Show me</button></p><Results items={api.items} writing={{ style: "1,234.5", yearStart: 1 }} onRemove={api.remove} /></div>;
}
async function show() { host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); await act(async () => { root.render(<Harness />); }); }
// The newest card is open; older ones are folded to a line, so the cards are told apart by their question.
const titles = () => Array.from(host.querySelectorAll("ol > li")).map((li) => `Result: ${/Question \d/.exec(li.textContent ?? "")?.[0]}`);
const removers = () => Array.from(host.querySelectorAll<HTMLElement>("[aria-label='Remove this Takeaway']"));

describe("removing a Takeaway", () => {
  it("has a Remove control on each card", async () => {
    await show();
    expect(removers()).toHaveLength(3);
  });
  it("drops only that card and offers an Undo that lasts about 8 seconds", async () => {
    await show();
    await act(async () => { removers()[1].click(); });
    expect(titles()).toEqual(["Result: Question 3", "Result: Question 1"]);
    const [said, options] = toastMock.mock.calls[0];
    expect(said).toBe("Takeaway removed");
    expect(options.duration).toBe(UNDO_MS);
    expect(options.action.label).toBe("Undo");
  });
  it("Undo puts the same card back in the same place", async () => {
    await show();
    await act(async () => { removers()[1].click(); });
    await act(async () => { toastMock.mock.calls[0][1].action.onClick(); });
    expect(titles()).toEqual(["Result: Question 3", "Result: Question 2", "Result: Question 1"]);
  });
  it("moves the focus to the next card, the previous one for the last, and to the question button when none is left", async () => {
    await show();
    const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 5)); });
    await act(async () => { removers()[0].click(); });
    await settle();
    expect(document.activeElement).toBe(removers()[0]);
    expect(/Question \d/.exec(document.activeElement?.closest("li")?.textContent ?? "")?.[0]).toBe("Question 2");
    await act(async () => { removers()[1].click(); });
    await settle();
    expect(/Question \d/.exec(document.activeElement?.closest("li")?.textContent ?? "")?.[0]).toBe("Question 2");
    await act(async () => { removers()[0].click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
    expect(document.activeElement?.closest("[data-sentence]")).not.toBeNull();
  });
});

describe("the list rules", () => {
  it("restore never doubles a card and never keeps more than three", () => {
    const one = item(9);
    expect(restoreResult(start, start[0], 0)).toBe(start);
    expect(restoreResult([item(5), item(4), item(3)], one, 1).map((r) => r.key)).toEqual([5, 9, 4]);
    expect(removeResult(start, 2).map((r) => r.key)).toEqual([3, 1]);
  });
});
