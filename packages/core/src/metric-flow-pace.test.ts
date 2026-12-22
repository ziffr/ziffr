// The pace of Where used (GLOSSARY: Where used, Demo Mode; spec 0120): one demo visitor cannot hold the others back.
import { describe, expect, it } from "vitest";
import { admitPaced, type Pace } from "./form-pace";
import { FLOW_PER_MINUTE, flowPaces } from "./metric-flow";
import { DEMO_WORKSPACE_ID } from "./team";

const demo = { workspaceId: DEMO_WORKSPACE_ID, personId: "p1" };
const one = "a".repeat(32);
const two = "b".repeat(32);

const spend = (paces: Map<string, Pace>, visit: string) => {
  const pace = admitPaced(paces, flowPaces(demo, visit), 1000);
  if (pace.ok) pace.done();
  return pace.ok;
};

describe("flowPaces", () => {
  it("gives each demo visit its own pace", () => {
    const paces = new Map<string, Pace>();
    for (let i = 0; i < FLOW_PER_MINUTE; i++) expect(spend(paces, one)).toBe(true);
    expect(spend(paces, one)).toBe(false);
    expect(spend(paces, two)).toBe(true);
  });
  it("keeps one pace per person outside the demo, whatever visit is sent", () => {
    const actor = { workspaceId: "w", personId: "p1" };
    expect(flowPaces(actor, one)).toEqual(flowPaces(actor, two));
    expect(flowPaces(actor, one)).toHaveLength(1);
  });
});
