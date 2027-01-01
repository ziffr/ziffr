// @vitest-environment happy-dom
// The Analyze page's one column (GLOSSARY: Analyze, Earlier answers; spec 0153): pick a Metric, ask one question, read the answer,
// give what a question needs, add a second Metric, and open an earlier answer. The server actions are stubbed; what is sent to them
// is only entry names, ids and settings.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ run: [] as unknown[], remember: [] as unknown[], questions: [] as number[][], drawn: [] as number[][], strength: null as string | null }));
const question = vi.hoisted(() => (id: string, settings: unknown[] = []) => ({ id, name: id, settings, defaults: { x: [1] } }));
vi.mock("server-only", () => ({}));
vi.mock("@/app/picker-actions", () => ({
  analyzeQuestions: async (picked: number[]) => {
    calls.questions.push(picked);
    const needs = question("needs", [{ id: "value", question: "What value should it reach?", kind: "number", required: true }]);
    return { questions: picked.length > 1 ? [question("correlation")] : [question("usual"), needs], picked: [], short: null };
  },
  analyzeData: async () => ({ series: { 1: [{ value: 388 }] } }),
  analyzeRemember: async (a: unknown) => { calls.remember.push(a); },
  pickerRun: async (request: { entry: string }) => {
    calls.run.push(request);
    return {
      ok: true, entry: request.entry, recipe: null, widget: null, history: "From 42 months of history.",
      takeaway: { kind: "result", sentence: "Churn is usually between 335 and 370.", strengthText: calls.strength, basis: null, refusal: null, sees: null, help: null, notes: [], cautions: [], assumptions: [], track: null, footer: null, chart: [], numbers: [{ label: "Middle", text: "354" }] },
    };
  },
}));
vi.mock("../canvas-actions", () => ({ canvasAdd: async () => {} }));
vi.mock("./save-widget", () => ({ keepAsWidget: async () => {} }));
vi.mock("@/views/widget-body", () => ({ WidgetBody: ({ widget }: { widget: { metric_ids: number[] } }) => { calls.drawn.push(widget.metric_ids); return null; } }));
vi.mock("@/views/templates", () => ({ designTemplate: () => ({ settings: {} }) }));
vi.mock("@/views/result", () => ({ ResultCharts: () => null }));
vi.mock("@/components/takeaway-view", () => ({ HowSure: () => null }));
vi.mock("./standing-entry", () => ({ StandingEntry: () => null }));
vi.mock("./short-help", () => ({ ShortHelp: () => null }));
import { OneQuestion } from "./one-question";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLElement; let root: Root;
const metrics = [{ id: 1, name: "Churn", slug: "churn" }, { id: 2, name: "Revenue", slug: "revenue" }];
const settle = () => act(async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); });
const find = (text: string) => [...document.body.querySelectorAll("button")].find((b) => b.textContent?.includes(text));
const click = async (text: string) => { const b = find(text); expect(b, text).toBeTruthy(); await act(async () => { b!.click(); }); await settle(); };
const heading = () => host.querySelector("h1")?.textContent;

beforeEach(async () => {
  calls.run.length = calls.remember.length = calls.questions.length = calls.drawn.length = 0;
  calls.strength = null;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root.render(<OneQuestion numbers={metrics} start={[]} openMore={false} recent={[]} earlier={[]} recipes={[]} developer={false} writes={false} full writing={{ style: "plain" as never, yearStart: 1 as never }} />);
  });
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

describe("Analyze, one question at a time", () => {
  it("goes from a Metric to its answer and remembers the question, not the result", async () => {
    expect(heading()).toBe("Which Metric are you curious about?");
    await click("Churn");
    expect(heading()).toBe("What do you want to know about Churn?");
    expect(find("What would it take")).toBeFalsy();
    await click("Is this normal?");
    expect(heading()).toBe("Churn is usually between 335 and 370.");
    expect(host.textContent).toContain("From 42 months of history.");
    expect(calls.remember).toEqual([{ question: "usual", metricIds: [1], slots: { x: [1] }, settings: {} }]);
    await click("Show the values");
    expect(document.body.textContent).toContain("354");
  });

  it("shows the strength with why? in place of the history line", async () => {
    calls.strength = "moderate";
    await click("Churn");
    await click("Is this normal?");
    expect(find("why?")?.textContent).toContain("moderate");
    expect(host.textContent).not.toContain("From 42 months of history.");
    await click("why?");
    expect(document.body.textContent).toContain("How sure is this?");
  });

  it("asks first for what a question needs", async () => {
    await click("Churn");
    await click("More questions");
    await click("What would it take to reach a value?");
    expect(heading()).toBe("What value should it reach?");
    expect(host.textContent).toContain("The latest is 388.");
    expect((find("Show me") as HTMLButtonElement).disabled).toBe(true);
    expect(calls.run).toEqual([]);
  });

  it("takes a second Metric and lists the question among Earlier answers", async () => {
    await click("Churn");
    await click("+ Add another Metric");
    await click("Revenue");
    expect(heading()).toBe("What do you want to know about these?");
    expect(calls.questions.at(-1)).toEqual([1, 2]);
    await click("Do they move together?");
    await click("Earlier answers");
    expect(find("Do they move together?")?.textContent).toContain("Churn");
  });
});

describe("a question of this Workspace", () => {
  const recipe = { id: 7, name: "Is it above its average?", body: { description: "Compares with the last three.", analysis: { slots: [{ label: "A" }, { label: "B" }] } } } as never;
  const render = async (own: number | null) => {
    act(() => root.unmount());
    root = createRoot(host);
    await act(async () => {
      root.render(<OneQuestion numbers={metrics} start={[]} openMore={false} own={own} recent={[]} earlier={[]} recipes={[recipe]} developer={false} writes={false} full writing={{ style: "plain" as never, yearStart: 1 as never }} />);
    });
  };

  it("is listed before any Metric is picked, says what it needs, and runs once it has them", async () => {
    await render(null);
    expect(find("Is it above its average?")?.textContent).toContain("Compares with the last three. Needs 2 Metrics.");
    await click("Is it above its average?");
    expect(heading()).toBe("Is it above its average?");
    await click("Churn");
    expect(host.textContent).toContain("1 to go");
    await click("Revenue");
    expect(host.textContent).toContain("Compares with the last three.");
    expect(calls.remember).toEqual([{ question: "recipe:7", metricIds: [1, 2], slots: {}, settings: {} }]);
    // Drawn with its Metrics from the first render: a drawing without them breaks the screen.
    expect(new Set(calls.drawn.map(String))).toEqual(new Set(["1,2"]));
  });

  it("is chosen already when a link names it", async () => {
    await render(7);
    expect(heading()).toBe("Is it above its average?");
  });
});
