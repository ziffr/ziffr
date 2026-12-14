// Shared set-up of the anonymous view tests (spec 0097 Part B): a fund and n companies of its Organisation, each offering one Metric to the fund.
// Test code only; needs a local Supabase.
import type { Actor } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { setOfferAnonymousStanding } from "@ziffr/core/offers";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { forgetWorkspaceKey } from "@ziffr/core/workspace-keys";

export const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };

export type Company = { w: Awaited<ReturnType<typeof workspace>>; id: string; owner: string; metric: number; offer: string; actor: Actor };
/** A fund and n companies of its Organisation, each offering one Metric to the fund; the switch is still off. */
export async function setup(n: number, cleanups: (() => Promise<void>)[]) {
  const fund = await workspace("Fund"); cleanups.push(async () => { forgetWorkspaceKey(fund.id); await fund.cleanup(); });
  const fundOwner = await fund.person("owner");
  await must(db().from("workspaces").update({ accepts_offers: true }).eq("id", fund.id));
  const orgId = (await must(db().from("workspaces").select("organisation_id").eq("id", fund.id).single()))!.organisation_id;
  const companies: Company[] = [];
  for (let i = 0; i < n; i++) {
    const w = await workspace(`Company ${i}`);
    cleanups.push(async () => { forgetWorkspaceKey(w.id); await w.cleanup(); });
    await must(db().from("workspaces").update({ organisation_id: orgId }).eq("id", w.id));
    const owner = await w.person("owner");
    const metric = await w.metric(owner, { name: `Revenue ${i}`, unit: "EUR" });
    const offer = (await must(db().from("offers").insert({ source_workspace_id: w.id, target_workspace_id: fund.id, metric_id: metric.id, created_by: owner }).select("id").single()))!.id as string;
    companies.push({ w, id: w.id, owner, metric: metric.id, offer, actor: { personId: owner, workspaceId: w.id, role: "owner" } });
  }
  const owner: Actor = fund.actor(fundOwner);
  return { fund, fundOwner, owner, companies, as: (role: Actor["role"]): Actor => ({ ...owner, role }) };
}
export const on = (cs: Company[]) => Promise.all(cs.map((c) => setOfferAnonymousStanding(c.actor, c.offer, true)));
export const request = (cs: Company[], extra: Record<string, unknown> = {}) => ({ companyMetricId: cs[0].metric, peers: cs.map((c) => c.metric), minPeers: 5, ...extra });
export const events = async (ws: string, kind: string) => (await must(db().from("audit_events").select("*").eq("workspace_id", ws).eq("kind", kind))) as Record<string, unknown>[];

