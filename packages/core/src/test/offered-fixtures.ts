// Fixtures for the database tests of Offered Metrics (GLOSSARY: Offer, Offered Metric): a source Workspace with one Metric and a
// target of the same Organisation that accepts Offers, with people, an own Metric of the same slug and a Dashboard.
import { randomUUID } from "node:crypto";
import type { Actor } from "../actor";
import { createDashboard } from "../dashboards";
import { db } from "../db";
import { forgetWorkspaceKey } from "../workspace-keys";
import { workspace } from "./db-fixtures";

/** Unwraps a Supabase answer or throws its message. */
export const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };
/** The name of the offered Metric in the fixtures. */
export const SECRET_NAME = "Zebra pipeline";

/** A source Workspace with the Metric "Zebra pipeline" (values 10, 20) and a target of the same Organisation that accepts Offers,
 * with a member who owns a dashboard, an own Metric, and a live Offer. */
export async function offeredSetup(cleanups: (() => Promise<void>)[]) {
  const src = await workspace("Source dept"); cleanups.push(async () => { forgetWorkspaceKey(src.id); await src.cleanup(); });
  const owner = await src.person("owner"); await src.person("owner");
  const metric = await src.metric(owner, { name: SECRET_NAME, unit: "EUR" });
  await src.value(metric.id, "2026-01-01", 10); await src.value(metric.id, "2026-02-01", 20);
  const orgId = (await must(db().from("workspaces").select("organisation_id").eq("id", src.id).single()))!.organisation_id;
  const target = randomUUID();
  await must(db().from("workspaces").insert({ id: target, name: "Company", organisation_id: orgId, accepts_offers: true }));
  const people: string[] = [];
  cleanups.push(async () => { forgetWorkspaceKey(target); await db().from("workspaces").delete().eq("id", target); if (people.length) await db().from("profiles").delete().in("id", people); });
  const person = async (role: Actor["role"]) => {
    const id = `t-${randomUUID()}`; people.push(id);
    await must(db().from("profiles").insert({ id, name: `${role} ${id.slice(2, 6)}`, role: "", color: "#000" }));
    await must(db().from("memberships").insert({ workspace_id: target, user_id: id, role }));
    return id;
  };
  const actor = (id: string, role: Actor["role"] = "member"): Actor => ({ personId: id, workspaceId: target, role });
  const maker = await person("owner");
  const member = await person("member");
  // The target's own Metric carries the SAME slug as the offered one, to prove the two never mix.
  const own = await must(db().from("metrics").insert({ slug: metric.slug, name: "Own twin", owner_id: member, workspace_id: target, unit: "", format: "number", decimals: 0, period: "month", submission_rule: "overwrite", polarity: "higher", sources: ["web_form"] }).select("*").single()) as { id: number; slug: string };
  await must(db().from("observations").insert({ metric_id: own.id, period_start: "2026-01-01", value: 777, source: "api", workspace_id: target }));
  const offer = async (over: Record<string, unknown> = {}) => (await must(db().from("offers").insert({ source_workspace_id: src.id, target_workspace_id: target, metric_id: metric.id, created_by: owner, ...over }).select("*").single())) as { id: string };
  const board = await createDashboard(actor(member), "Board");
  return { src, owner, metric, target, person, actor, maker, member, own, offer, board, mine: actor(member) };
}
export type OfferedSetup = Awaited<ReturnType<typeof offeredSetup>>;
