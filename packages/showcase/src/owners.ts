// Who owns a Metric of a Showcase File and who sees what (GLOSSARY: Showcase File, Share, Metric Owner; spec 0098). Pure,
// and the one place the defaults live, so `check`, `explain` and the Runner's compiler cannot disagree.
import type { ShowcaseWorkspace } from "./format.js";

/** The person who owns what a file does not give an owner: the first Owner or Admin of `people`; undefined when there is none. */
export function defaultOwner(ws: Pick<ShowcaseWorkspace, "people">): string | undefined {
  return (ws.people ?? []).find((p) => p.role === "owner" || p.role === "admin")?.id;
}

/** The person who owns a Metric: its `owner`, else the default owner. Undefined means the Workspace's Owner (the Runner's own person). */
export function metricOwner(ws: Pick<ShowcaseWorkspace, "people">, metric: { owner?: string }): string | undefined {
  return metric.owner ?? defaultOwner(ws);
}

/** One Share with its words resolved: of what, with whom, in which role. A Dashboard or Deck is named by its position in the Workspace's list. */
export type ResolvedShare = { of: { kind: "metric"; id: string } | { kind: "dashboard"; index: number } | { kind: "deck"; index: number }; with: { kind: "person" | "group"; id: string }; role: "viewer" | "editor" };

/** Every Share of a Workspace, resolved. Without `shares` in the file: Metrics and Dashboards as viewer with every person but their owner. */
export function resolveShares(ws: ShowcaseWorkspace): ResolvedShare[] {
  const out: ResolvedShare[] = [];
  if (ws.shares) {
    for (const s of ws.shares) {
      const who = s.person !== undefined ? { kind: "person" as const, id: s.person } : s.group !== undefined ? { kind: "group" as const, id: s.group } : undefined;
      const role = s.role ?? "viewer";
      if (!who) continue;
      if (s.metric !== undefined) out.push({ of: { kind: "metric", id: s.metric }, with: who, role });
      else if (s.dashboard !== undefined) {
        const index = (ws.dashboards ?? []).findIndex((d) => d.name === s.dashboard);
        if (index >= 0) out.push({ of: { kind: "dashboard", index }, with: who, role });
      } else if (s.deck !== undefined) {
        const index = (ws.decks ?? []).findIndex((d) => d.name === s.deck);
        if (index >= 0) out.push({ of: { kind: "deck", index }, with: who, role });
      }
    }
    return out;
  }
  const people = ws.people ?? [];
  for (const m of ws.metrics) {
    const owner = metricOwner(ws, m);
    for (const p of people) if (p.id !== owner) out.push({ of: { kind: "metric", id: m.id }, with: { kind: "person", id: p.id }, role: "viewer" });
  }
  (ws.dashboards ?? []).forEach((d, index) => {
    for (const p of people) if (p.id !== d.owner) out.push({ of: { kind: "dashboard", index }, with: { kind: "person", id: p.id }, role: "viewer" });
  });
  return out;
}
