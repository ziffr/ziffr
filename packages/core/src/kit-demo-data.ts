// Demo Data (GLOSSARY: Demo Data, Made-up Value; spec 0005 of Partner Kits, T5): where it may go, whether a Workspace
// holds it, and removing it. Filling is the paid part (ee/partner-kits); removing never needs a plan.
// SECURITY: Demo Data never goes into a Workspace with real values: only a Nordwind or Showcase Workspace, or an ordinary
// one whose values are all made up (or none). Only an Owner signed in as a person fills or removes it.
import { dropWaiting, queueCalculationsOfTargets } from "./held-sending-settings";
import { holdOf } from "./held-sending";
import { Forbidden, type Actor } from "./actor";
import { audit } from "./audit-log";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { assertNotMadeUp } from "./made-up-person";
import { isPracticeOrShowcase } from "./practice";
import { settingsChanged, workspaceSettingsOf } from "./workspace-row";

/** Refuses anyone but an Owner signed in as a person, and the public demo. */
export async function assertDemoDataOwner(actor: Actor): Promise<void> {
  refuseInDemo(actor);
  if (actor.key || actor.role !== "owner") throw new Forbidden("Only an Owner fills or removes demo data.");
  await assertNotMadeUp(actor, "change demo data");
}

/** Whether Demo Data may be filled into the actor's Workspace as it stands. */
export async function mayHoldDemoData(actor: Actor): Promise<boolean> {
  if (await isPracticeOrShowcase(actor.workspaceId)) return true;
  const { count, error } = await db().from("observations").select("id", { count: "exact", head: true }).eq("workspace_id", actor.workspaceId).eq("made_up", false);
  if (error) throw new Error("The values could not be read.");
  if (count) return false;
  // A Condensed Value stands for real ones that are gone.
  const condensed = await db().from("condensed_values").select("metric_id", { count: "exact", head: true }).eq("workspace_id", actor.workspaceId);
  if (condensed.error) throw new Error("The values could not be read.");
  return !condensed.count;
}

/** Whether the actor's Workspace holds Demo Data: every member may know. */
export async function holdsDemoData(actor: Actor): Promise<boolean> {
  return Boolean((await workspaceSettingsOf(actor.workspaceId))?.kit_demo_data_at);
}

/** Records that the Workspace was filled, or that the Demo Data is gone. For the fill and the removal only. */
export async function markDemoData(workspaceId: string, filled: boolean): Promise<void> {
  const { error } = await db().from("workspaces").update({ kit_demo_data_at: filled ? new Date().toISOString() : null }).eq("id", workspaceId);
  settingsChanged();
  if (error) throw new Error("The Workspace could not be marked.");
}

/** Removes every made-up value, target and comment of the actor's Workspace. What a person changed or replied to stays. */
export async function removeDemoData(actor: Actor): Promise<{ values: number; targets: number; comments: number }> {
  await assertDemoDataOwner(actor);
  const drop = async (table: "observations" | "series_values" | "actions") => {
    const { count, error } = await db().from(table).delete({ count: "exact" }).eq("workspace_id", actor.workspaceId).eq("made_up", true);
    if (error) throw new Error("The demo data could not be removed.");
    return count ?? 0;
  };
  const comments = await drop("actions");
  const targets = await drop("series_values");
  const values = await drop("observations");
  if (values || targets || comments) await audit(actor, { kind: "workspace.demo_data_removed", object: { type: "workspace", id: actor.workspaceId }, details: { values, targets, comments } });
  // As when a hold ends: nothing queued about made-up numbers is sent afterwards. If this fails, the mark stays.
  const held = (await holdOf(actor.workspaceId)).set;
  if (!held) await dropWaiting(actor.workspaceId);
  await markDemoData(actor.workspaceId, false);
  if (!held) await queueCalculationsOfTargets(actor.workspaceId);
  return { values, targets, comments };
}
