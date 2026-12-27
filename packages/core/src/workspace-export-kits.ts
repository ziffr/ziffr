// The priced Starter Kits in a Workspace Export (GLOSSARY: Kit Trial, Locked Kit, Workspace Export; spec 0006), so that a
// Workspace that moves keeps its trial and its lock. Security: the export lists only records already in the file (so ones
// the Owner sees); the import reads an untrusted file, already checked against the format, and can only add a lock to
// what that import made itself. A file whose kit records were removed imports without a lock, as its numbers are its own.
import type { KitRecord } from "@ziffr/pack/workspace-export";
import { db } from "./db";

const PARTS = [["metric", "metrics"], ["dashboard", "dashboards"], ["deck", "decks"], ["workflow", "workflows"]] as const;
type Labels = Record<(typeof PARTS)[number][1], unknown>;

/** The `kit` records of a Workspace: each priced kit with the labels of what it made that is in the file. */
export async function kitRecords(workspaceId: string, labels: { metrics: Map<number, string>; dashboard: Map<number, string>; deck: Map<number, string>; workflow: Map<number, string> }): Promise<KitRecord[]> {
  const { data: terms } = await db().from("kit_terms").select("pack_id, name, price_text, price_description, links, trial_last_day, open_until, unlocked").eq("workspace_id", workspaceId).order("pack_id").throwOnError();
  if (!terms?.length) return [];
  const made: { kind: string; object_id: number; pack_id: string }[] = [];
  for (let from = 0; ; from += 1000) {
    const { data } = await db().from("kit_objects").select("kind, object_id, pack_id").eq("workspace_id", workspaceId).order("kind").order("object_id").range(from, from + 999).throwOnError();
    made.push(...((data ?? []) as typeof made));
    if ((data?.length ?? 0) < 1000) break;
  }
  const by = { metric: labels.metrics, dashboard: labels.dashboard, deck: labels.deck, workflow: labels.workflow };
  return terms.map((t) => {
    const links = (t.links as NonNullable<KitRecord["links"]>).filter((l) => /^https?:\/\//.test(l.url));
    const record: KitRecord = { kind: "kit", pack: t.pack_id as string, name: t.name as string, price: t.price_text as string, ...(t.price_description ? { priceDescription: t.price_description as string } : {}), ...(links.length ? { links } : {}), trialLastDay: t.trial_last_day as string, openUntil: t.open_until as string, ...(t.unlocked ? { unlocked: true } : {}) };
    for (const [kind, field] of PARTS) {
      const found = made.filter((o) => o.pack_id === t.pack_id && o.kind === kind).flatMap((o) => by[kind].get(Number(o.object_id)) ?? []);
      if (found.length) record[field] = found;
    }
    return record;
  });
}

/** Puts the file's kit terms onto the Workspace an import made, over what it made. Run after everything is written.
 * Safe to run again, as a resumed import does. An Organisation that had a kit's trial before keeps its earlier last day. */
export async function restoreKits(workspaceId: string, kits: KitRecord[], ids: Labels): Promise<void> {
  if (!kits.length) return;
  const { data: place } = await db().from("workspaces").select("organisation_id").eq("id", workspaceId).single().throwOnError();
  const org = place?.organisation_id as string | null;
  for (const k of kits) {
    let trialLast = k.trialLastDay;
    if (org) {
      await db().from("kit_trials").upsert({ organisation_id: org, pack_id: k.pack, trial_last_day: trialLast }, { onConflict: "organisation_id,pack_id", ignoreDuplicates: true }).throwOnError();
      const { data } = await db().from("kit_trials").select("trial_last_day").eq("organisation_id", org).eq("pack_id", k.pack).single().throwOnError();
      if ((data!.trial_last_day as string) < trialLast) trialLast = data!.trial_last_day as string;
    }
    await db().from("kit_terms").upsert({ workspace_id: workspaceId, pack_id: k.pack, name: k.name, price_text: k.price, price_description: k.priceDescription ?? "", links: k.links ?? [], trial_last_day: trialLast, open_until: k.unlocked ? k.openUntil : trialLast, unlocked: Boolean(k.unlocked) }, { onConflict: "workspace_id,pack_id" }).throwOnError();
    for (const [kind, field] of PARTS) {
      const map = ids[field] as Map<string, number>;
      // What a narrowed import left out is skipped.
      const made = (k[field] ?? []).flatMap((label) => map.get(label) ?? []);
      if (!made.length) continue;
      const { data } = await db().from(field).select("id, lineage_id").eq("workspace_id", workspaceId).in("id", made).throwOnError();
      const rows = (data ?? []).map((r) => ({ kind, object_id: r.id as number, workspace_id: workspaceId, pack_id: k.pack, lineage_id: r.lineage_id as string }));
      if (rows.length) await db().from("kit_objects").upsert(rows, { onConflict: "kind,object_id", ignoreDuplicates: true }).throwOnError();
    }
  }
}
