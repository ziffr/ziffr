// The priced Starter Kits in a Workspace Export (GLOSSARY: Kit Trial, Locked Kit, Workspace Export; spec 0006), so that a
// Workspace that moves keeps its trial and its lock. Security: the export lists only records already in the file (so ones
// the Owner sees) and is the Owner's alone, which is why it may carry the Unlock Code. The import reads an untrusted
// file: it takes no word of it that a kit is unlocked (the signed code is checked again, by the paid code that knows the
// keys) and no trial longer than it could be. A file whose kit records were removed imports without a lock, as its
// numbers are its own.
import type { KitRecord } from "@ziffr/pack/workspace-export";
import { db } from "./db";
import { workspaceToday } from "./workspace-clock";

/** The longest trial a file alone can give: the default of a Starter Kit, as nothing proves what the file says. */
const MOST_DAYS = 30;
const later = (day: string, days: number) => new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);
const earlier = (a: string, b: string) => (a < b ? a : b);

const PARTS = [["metric", "metrics"], ["dashboard", "dashboards"], ["deck", "decks"], ["workflow", "workflows"]] as const;
type Labels = Record<(typeof PARTS)[number][1], unknown>;

/** The `kit` records of a Workspace: each priced kit with the labels of what it made that is in the file. */
export async function kitRecords(workspaceId: string, labels: { metrics: Map<number, string>; dashboard: Map<number, string>; deck: Map<number, string>; workflow: Map<number, string> }): Promise<KitRecord[]> {
  const { data: terms } = await db().from("kit_terms").select("pack_id, name, price_text, price_description, links, trial_last_day").eq("workspace_id", workspaceId).order("pack_id").throwOnError();
  if (!terms?.length) return [];
  const made: { kind: string; object_id: number; pack_id: string }[] = [];
  for (let from = 0; ; from += 1000) {
    const { data } = await db().from("kit_objects").select("kind, object_id, pack_id").eq("workspace_id", workspaceId).order("kind").order("object_id").range(from, from + 999).throwOnError();
    made.push(...((data ?? []) as typeof made));
    if ((data?.length ?? 0) < 1000) break;
  }
  const { data: numbers } = await db().from("kit_unlock_workspaces").select("kit_id, kit_unlocks(number, code)").eq("workspace_id", workspaceId).throwOnError();
  const unlockOf = new Map((numbers ?? []).map((n) => [n.kit_id as string, n.kit_unlocks as unknown as { number: string; code: string | null }]));
  const by = { metric: labels.metrics, dashboard: labels.dashboard, deck: labels.deck, workflow: labels.workflow };
  return terms.map((t) => {
    const links = (t.links as NonNullable<KitRecord["links"]>).filter((l) => /^https?:\/\//.test(l.url));
    const record: KitRecord = { kind: "kit", pack: t.pack_id as string, name: t.name as string, price: t.price_text as string, ...(t.price_description ? { priceDescription: t.price_description as string } : {}), ...(links.length ? { links } : {}), trialLastDay: t.trial_last_day as string };
    const unlock = unlockOf.get(t.pack_id as string);
    if (unlock) Object.assign(record, { unlockNumber: unlock.number, ...(unlock.code ? { unlockCode: unlock.code } : {}) });
    for (const [kind, field] of PARTS) {
      const found = made.filter((o) => o.pack_id === t.pack_id && o.kind === kind).flatMap((o) => by[kind].get(Number(o.object_id)) ?? []);
      if (found.length) record[field] = found;
    }
    return record;
  });
}

/** Puts the file's kit terms onto the Workspace an import made, over what it made. Run after everything is written.
 * Safe to run again, as a resumed import does. Every kit comes out on its trial: nothing here lifts a lock. An
 * Organisation that had a kit's trial before keeps its earlier last day. */
export async function restoreKits(workspaceId: string, kits: KitRecord[], ids: Labels): Promise<void> {
  if (!kits.length) return;
  const { data: place } = await db().from("workspaces").select("organisation_id").eq("id", workspaceId).single().throwOnError();
  const org = place?.organisation_id as string | null;
  const today = await workspaceToday(workspaceId);
  for (const k of kits) {
    let trialLast = earlier(k.trialLastDay, later(today, MOST_DAYS));
    if (org) {
      await db().from("kit_trials").upsert({ organisation_id: org, pack_id: k.pack, trial_last_day: trialLast }, { onConflict: "organisation_id,pack_id", ignoreDuplicates: true }).throwOnError();
      const { data } = await db().from("kit_trials").select("trial_last_day").eq("organisation_id", org).eq("pack_id", k.pack).single().throwOnError();
      trialLast = earlier(trialLast, data!.trial_last_day as string);
    }
    await db().from("kit_terms").upsert({ workspace_id: workspaceId, pack_id: k.pack, name: k.name, price_text: k.price, price_description: k.priceDescription ?? "", links: k.links ?? [], trial_last_day: trialLast, open_until: trialLast, unlocked: false }, { onConflict: "workspace_id,pack_id" }).throwOnError();
    await keepNumber(workspaceId, k);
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

/** Keeps the file's Unlock Number and Code for the Workspace, so the code can be checked again. A number this Ziffr
 * already holds is shared only by a file that has the very code stored with it: a number alone buys nothing. */
async function keepNumber(workspaceId: string, k: KitRecord): Promise<void> {
  if (!k.unlockNumber) return;
  const { data: held } = await db().from("kit_unlocks").select("id, kit_id, code").eq("number", k.unlockNumber).maybeSingle().throwOnError();
  if (held) {
    if (held.kit_id !== k.pack || !held.code || held.code !== k.unlockCode) return;
    await db().from("kit_unlock_workspaces").upsert({ workspace_id: workspaceId, kit_id: k.pack, unlock_id: held.id }, { onConflict: "workspace_id,kit_id", ignoreDuplicates: true }).throwOnError();
    return;
  }
  const id = (await db().rpc("kit_unlock_for", { p_workspace: workspaceId, p_kit: k.pack, p_number: k.unlockNumber }).throwOnError()).data as string;
  if (k.unlockCode) await db().from("kit_unlocks").update({ code: k.unlockCode }).eq("id", id).is("code", null).throwOnError();
}
