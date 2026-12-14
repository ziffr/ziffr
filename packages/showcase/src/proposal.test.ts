// The interview's proposal in a Showcase File (GLOSSARY: Showcase File): strict, bounded and tied to the Metrics by number.
import { describe, expect, it } from "vitest";
import { checkShowcase } from "./check.js";

const kpi = { n: 1, name: "Revenue", unit: "currency", polarity: "higher" };
const file = (proposal: unknown, proposed?: number) => ({
  format: "ziffr.showcase/1",
  organisation: { name: "Proposal Test" },
  proposal,
  workspaces: [{ slug: "one", name: "One", people: [{ id: "ana", name: "Ana Test", email: "ana@one.invalid", role: "admin" }], metrics: [{ id: "rev", name: "Revenue", values: [1, 2, 3, 4, 5, 6], owner: "ana", ...(proposed === undefined ? {} : { proposed }) }] }],
});
const said = (f: unknown) => { const r = checkShowcase(f); return r.ok ? "" : r.mistakes.map((m) => `${m.path}: ${m.message}`).join("\n"); };
const proposal = (kpis: unknown[]) => ({ industry: "other", useType: "project", kpis });

describe("proposal", () => {
  it("is accepted with Metrics that carry its numbers, and kept in the expanded file", () => {
    const r = checkShowcase(file(proposal([kpi]), 1));
    expect(r.ok).toBe(true);
    expect(r.expanded?.proposal?.kpis).toHaveLength(1);
    expect(r.expanded?.workspaces[0]!.metrics![0]!.proposed).toBe(1);
  });
  it("refuses a number it does not hold, a number twice, unknown fields and too many entries", () => {
    expect(said(file(proposal([kpi]), 2))).toMatch(/reference number 2/);
    expect(said(file(undefined, 1))).toMatch(/reference number 1/);
    expect(said(file(proposal([kpi, kpi]), 1))).toMatch(/Two proposed numbers/);
    expect(said(file(proposal([{ ...kpi, company: "x" }]), 1))).not.toBe("");
    expect(said(file(proposal(Array.from({ length: 201 }, (_, i) => ({ ...kpi, n: i + 1 })))))).not.toBe("");
  });
});
