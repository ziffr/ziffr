// The pace of Where used (GLOSSARY: Where used, Demo Mode; spec 0120): one demo visitor cannot hold the others back.
import { describe, expect, it } from "vitest";
import { admitPaced, type Pace } from "./form-pace";
import { CREATOR_KEYS_PER_MINUTE, FLOW_PER_MINUTE, flowPaces, keyPaces } from "./metric-flow";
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

describe("keyPaces", () => {
  it("holds all of one creator's keys under one ceiling, and leaves their page alone", () => {
    const paces = new Map<string, Pace>();
    const ask = (limits: ReturnType<typeof keyPaces>) => {
      const pace = admitPaced(paces, limits, 1000);
      if (pace.ok) pace.done();
      return pace.ok;
    };
    const actor = { workspaceId: "w", personId: "p1" };
    for (let i = 0; i < CREATOR_KEYS_PER_MINUTE; i++) expect(ask(keyPaces({ ...actor, key: { id: `k${i}` } }))).toBe(true);
    expect(ask(keyPaces({ ...actor, key: { id: "another" } }))).toBe(false);
    expect(ask(flowPaces(actor))).toBe(true);
  });
});
