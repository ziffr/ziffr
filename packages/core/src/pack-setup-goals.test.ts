// Goals of a Starter Kit on a plan without them (GLOSSARY: Goals, Rating).
import { describe, expect, it } from "vitest";
import { withoutGoals } from "./pack-setup-goals";

const entry = (pack_key: string, name: string, kind: string) => ({ pack_key, name, kind });
const dashboard = (name: string, slots: string[], widgets: { view: string; metricSlots: number[] }[]) =>
  ({ name, slots: slots.map((s) => ({ label: s, suggests: s })), body: { widgets: widgets.map((w) => ({ ...w, settings: {} })) } });

describe("a Starter Kit's Goals without the plan", () => {
  const kit = {
    entries: new Map([["sales", entry("sales", "Sales", "number")], ["ship", entry("ship", "Ship it", "rating")]]),
    feeds: [{ fills: ["sales", "ship"] }],
    dashboards: new Map([
      ["mixed", dashboard("Mixed", ["ship", "sales"], [{ view: "goal", metricSlots: [0] }, { view: "tile", metricSlots: [1] }])],
      ["goals", dashboard("Only goals", ["ship"], [{ view: "goals-overview", metricSlots: [0] }])],
    ]),
  } as never;

  it("leaves the Goals and their widgets out, says which, and keeps the rest", () => {
    const left = withoutGoals(kit);
    expect([...left.entries.keys()]).toEqual(["sales"]);
    expect(left.feeds[0].fills).toEqual(["sales"]);
    expect([...left.dashboards.keys()]).toEqual(["mixed"]);
    const mixed = left.dashboards.get("mixed")!;
    expect(mixed.slots).toEqual([{ label: "sales", suggests: "sales" }]);
    expect((mixed.body as { widgets: { metricSlots: number[] }[] }).widgets).toMatchObject([{ view: "tile", metricSlots: [0] }]);
    expect(left.goalsLeftOut).toContain("“Ship it”");
    expect(left.goalsLeftOut).toContain("“Only goals”");
  });

  it("changes nothing in a kit without Goals", () => {
    const plain = { entries: new Map([["sales", entry("sales", "Sales", "number")]]) } as never;
    expect(withoutGoals(plain)).toBe(plain);
  });
});
