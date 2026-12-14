// Proposed against built (GLOSSARY: Showcase KPI Record): the comparison and the screen for company and people names.
import { describe, expect, it } from "vitest";
import { checkShowcase } from "@ziffr/showcase";
import { kpiRows } from "./showcase-kpi-records";

const metric = (id: string, name: string, more: object = {}) => ({ id, name, unit: "number", values: [1, 2, 3, 4, 5, 6], owner: "ana", ...more });
const workspace = (slug: string, metrics: object[]) => ({ slug, name: `Nordwind ${slug}`, people: [{ id: "ana", name: "Ana Kowalski", email: `ana@${slug}.invalid`, role: "admin" }], metrics });
const p = (n: number, name: string, polarity = "higher") => ({ n, name, unit: "number", polarity });
const expanded = (proposal: unknown, workspaces: object[]) => {
  const r = checkShowcase({ format: "ziffr.showcase/1", organisation: { name: "Nordwind Group" }, ...(proposal ? { proposal } : {}), workspaces });
  if (!r.ok) throw new Error(JSON.stringify(r.mistakes));
  return r.expanded!;
};

describe("kpiRows", () => {
  it("says kept, changed, removed and added, once each however often the file builds them", () => {
    const rows = kpiRows(expanded(
      { industry: "other", useType: "portfolio", kpis: [p(1, "Signups"), p(2, "Churn", "lower"), p(3, "Visits")] },
      [
        workspace("aa", [metric("s", "Signups", { proposed: 1 }), metric("c", "Lost accounts", { proposed: 2, polarity: "lower" }), metric("x", "Open tickets", { polarity: "lower" })]),
        workspace("bb", [metric("s", "Signups", { proposed: 1 }), metric("x", "Open tickets", { polarity: "lower" })]),
      ],
    ));
    expect(rows.map((r) => [r.outcome, r.proposed_name, r.built_name, r.built_direction])).toEqual([
      ["kept", "Signups", "Signups", "up"],
      ["changed", "Churn", "Lost accounts", "down"],
      ["removed", "Visits", null, null],
      ["added", null, "Open tickets", "down"],
    ]);
    expect(rows[0]).toMatchObject({ industry: "other", use_type: "portfolio", built_unit: "number" });
  });
  it("leaves out a row that names the company or a person, and records nothing without a proposal", () => {
    const made = [workspace("aa", [metric("n", "Nordwind score"), metric("k", "Kowalski hours"), metric("o", "Sales calls")])];
    expect(kpiRows(expanded({ industry: "other", useType: "other", kpis: [p(1, "Ana's visits")] }, made)).map((r) => r.built_name)).toEqual(["Sales calls"]);
    expect(kpiRows(expanded(undefined, made))).toEqual([]);
  });
});
