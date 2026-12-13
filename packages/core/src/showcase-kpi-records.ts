// Proposed against built (GLOSSARY: Showcase KPI Record): what a Showcase's interview proposed as key numbers (the file's
// `proposal`) beside what was built, so later suggestions learn from what people keep. Stored: industry, use type, name, unit,
// direction and the outcome. SECURITY: recorded only for a Partner with the switch on (off by default; the database function
// checks it); a row whose name holds a word of a made-up company or person of the file is left out; the table is the service
// role's only and nothing reads it out to a browser. A rebuild replaces a Showcase's rows; its record's deletion removes them.
import type { ExpandedShowcase } from "@ziffr/showcase";
import { db } from "./db";
import { assertInstallationAdmin, type InstallationActor } from "./installation-admins";
import { metricShape } from "./showcase-compile";
import { isShowcaseRunnerActor } from "./showcase-runner-actor";

type Shape = { name: string; unit: string; polarity: string };

/** One key number of a Showcase: as proposed, as built, and what became of it. */
export type KpiRow = {
  industry: string;
  use_type: string;
  outcome: "kept" | "changed" | "removed" | "added";
  proposed_name: string | null;
  proposed_unit: string | null;
  proposed_direction: string | null;
  built_name: string | null;
  built_unit: string | null;
  built_direction: string | null;
};

const DIRECTION: Record<string, string> = { higher: "up", lower: "down", target: "range" };
// Words of company names that say nothing about who it is, so "Nordwind Sales" does not hide every sales number.
const COMMON = new Set("and the for group holding holdings company companies partners capital ventures fund labs studio agency services solutions systems industries international global gmbh inc ltd llc sales marketing finance operations support people product engineering management team office board data customer revenue cost costs logistics production quality".split(" "));

const words = (s: string): string[] => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** The distinctive words of the file's company, Workspace and people names. */
function nameWords(file: ExpandedShowcase): Set<string> {
  const names = [file.organisation.name, file.meta?.author ?? "", file.meta?.label ?? ""];
  for (const w of file.workspaces) {
    names.push(w.name, ...(w.people ?? []).map((p) => p.name));
    for (const m of w.metrics ?? []) names.push(m.submittedBy ?? "");
  }
  return new Set(names.flatMap(words).filter((x) => x.length >= 3 && !COMMON.has(x)));
}

const same = (a: Shape, b: Shape) => a.name.trim().toLowerCase() === b.name.trim().toLowerCase() && a.unit === b.unit && a.polarity === b.polarity;

/** The rows of a file; none for a file without a `proposal`. A number proposed once and built in several Workspaces counts
 * once: kept if any of them is as proposed. A Metric the person added counts once per name, unit and direction. */
export function kpiRows(file: ExpandedShowcase): KpiRow[] {
  const proposal = file.proposal;
  if (!proposal) return [];
  const screen = nameWords(file);
  const safe = (s: Shape | undefined) => !s || !words(s.name).some((x) => screen.has(x));
  const built = new Map<number, Shape[]>();
  const added = new Map<string, Shape>();
  for (const w of file.workspaces) {
    for (const m of w.metrics ?? []) {
      const shape = metricShape(m);
      if (m.proposed === undefined) added.set(JSON.stringify([shape.name.toLowerCase(), shape.unit, shape.polarity]), shape);
      else built.set(m.proposed, [...(built.get(m.proposed) ?? []), shape]);
    }
  }
  const row = (outcome: KpiRow["outcome"], p: Shape | undefined, b: Shape | undefined): KpiRow => ({
    industry: proposal.industry,
    use_type: proposal.useType,
    outcome,
    proposed_name: p?.name.slice(0, 80) ?? null,
    proposed_unit: p?.unit.slice(0, 20) ?? null,
    proposed_direction: p ? DIRECTION[p.polarity]! : null,
    built_name: b?.name.slice(0, 80) ?? null,
    built_unit: b?.unit.slice(0, 20) ?? null,
    built_direction: b ? DIRECTION[b.polarity]! : null,
  });
  const rows = proposal.kpis.map((p) => {
    const made = built.get(p.n) ?? [];
    const kept = made.find((b) => same(p, b));
    return kept ? row("kept", p, kept) : made[0] ? row("changed", p, made[0]) : row("removed", p, undefined);
  });
  for (const b of added.values()) rows.push(row("added", undefined, b));
  return rows.filter((r, i) => {
    const p = i < proposal.kpis.length ? proposal.kpis[i] : undefined;
    return safe(p) && safe(r.built_name === null ? undefined : { name: r.built_name, unit: "", polarity: "" });
  });
}

/** Replaces the Showcase's records with those of this build. Nothing is written for a Showcase without a record of its own (a
 * command-line build) or whose Partner does not record; old rows go either way. The Runner or an Installation Admin only. */
export async function recordShowcaseKpis(actor: InstallationActor, showcase: string, file: ExpandedShowcase): Promise<void> {
  if (!isShowcaseRunnerActor(actor)) await assertInstallationAdmin(actor);
  const { error } = await db().rpc("record_showcase_kpis", { p_showcase: showcase, p_rows: kpiRows(file) });
  if (error) throw new Error("The proposed key numbers could not be recorded.");
}
