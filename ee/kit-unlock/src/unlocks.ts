// The Unlock Number of an installed partner solution and the Unlock Code entered for it (GLOSSARY: Unlock Number, Unlock
// Code). Actor first; only the Owner or an Admin of the Workspace, never an Access Key, and only for a kit installed there.
// The Workspaces of one installed Kit Solution share one number, so a code entered in one unlocks all of them.
// The answer holds the number, whether a code holds and its last day: never the code itself.
import { randomInt } from "node:crypto";
import { Refused, type Actor } from "@ziffr/core/actor";
import { audit } from "@ziffr/core/audit-log";
import { db } from "@ziffr/core/db";
import { openKit } from "@ziffr/core/kit-lock";
import { assertManages } from "@ziffr/core/packs";
import { workspaceToday } from "@ziffr/core/workspace-clock";
import { checkUnlockCode, type CodeCheck } from "./unlock-code";
import { UNLOCK_KEYS } from "./unlock-keys";

/** An installed solution's unlock state: its number, whether a code holds today, and the code's last day (null: none). */
export type UnlockState = { number: string; unlocked: boolean; endsOn: string | null };

const ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
const group = () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
const newNumber = () => `ZF-${group()}-${group()}-${group()}-${group()}`;

const WHY: Record<Exclude<CodeCheck, { ok: true }>["reason"], string> = {
  shape: "That is not an unlock code. Copy it whole, as you received it.",
  unknown_key: "This Ziffr cannot check that code. Update Ziffr and enter it again.",
  signature: "That unlock code is not genuine. Copy it whole, as you received it.",
  other_number: "That unlock code is for a different unlock number.",
  other_kit: "That unlock code is for a different kit.",
};

/** The kit's row for the Actor's Workspace, its number made the first time. Refused unless the kit is installed there,
 * or its terms came with an import. */
async function installed(actor: Actor, kitId: unknown) {
  assertManages(actor);
  const found = typeof kitId === "string" && kitId.length <= 100
    ? (await db().from("pack_installs").select("pack_id").eq("workspace_id", actor.workspaceId).eq("pack_id", kitId).limit(1).throwOnError()).data?.[0]
      ?? (await db().from("kit_terms").select("pack_id").eq("workspace_id", actor.workspaceId).eq("pack_id", kitId).limit(1).throwOnError()).data?.[0]
    : undefined;
  if (!found) throw new Refused("That kit is not installed in this Workspace.");
  const kit = found.pack_id as string;
  const id = (await db().rpc("kit_unlock_for", { p_workspace: actor.workspaceId, p_kit: kit, p_number: newNumber() }).throwOnError()).data as string;
  const row = (await db().from("kit_unlocks").select("number, code").eq("id", id).single().throwOnError()).data!;
  return { id, kit, number: row.number as string, code: row.code as string | null };
}

// The stored code is checked again on every read, so a code changed by hand unlocks nothing. A copied pair does: whoever can
// write the database can put another Installation's number and its code in a new row. The database only refuses updates of a
// row's number and kit, which is no defence against its owner.
function state(number: string, kit: string, code: string | null, today: string): UnlockState {
  const checked = code === null ? null : checkUnlockCode(code, { number, kitId: kit }, UNLOCK_KEYS);
  if (!checked?.ok) return { number, unlocked: false, endsOn: null };
  return { number, unlocked: checked.endsOn === null || today <= checked.endsOn, endsOn: checked.endsOn };
}

/** Lifts the lock of each kit of a Workspace whose stored Unlock Code verifies today, as after an import, which carries
 * the code and never the unlocked state. Takes no code from the caller, so it asks for no Actor. */
export async function reopenKits(workspaceId: string): Promise<void> {
  const rows = (await db().from("kit_unlock_workspaces").select("kit_id, kit_unlocks(number, code)").eq("workspace_id", workspaceId).throwOnError()).data ?? [];
  const today = await workspaceToday(workspaceId);
  for (const r of rows) {
    const { number, code } = r.kit_unlocks as unknown as { number: string; code: string | null };
    const now = state(number, r.kit_id as string, code, today);
    if (now.unlocked) await openKit([workspaceId], r.kit_id as string, now.endsOn ?? "infinity");
  }
}

/** The Unlock Number of an installed kit, and whether it is unlocked. */
export async function kitUnlock(actor: Actor, kitId: unknown): Promise<UnlockState> {
  const { number, kit, code } = await installed(actor, kitId);
  const now = state(number, kit, code, await workspaceToday(actor.workspaceId));
  // A Workspace that moved here holds the code and still the lock: the check that passes lifts it.
  if (now.unlocked) await openKit([actor.workspaceId], kit, now.endsOn ?? "infinity");
  return now;
}

/** Enters an Unlock Code, checked with no connection anywhere. A refused code changes nothing; a good one replaces the last. */
export async function enterUnlockCode(actor: Actor, kitId: unknown, typed: unknown): Promise<UnlockState> {
  const { id, number, kit } = await installed(actor, kitId);
  const checked = checkUnlockCode(typed, { number, kitId: kit }, UNLOCK_KEYS);
  if (!checked.ok) throw new Refused(WHY[checked.reason]);
  const today = await workspaceToday(actor.workspaceId);
  if (checked.endsOn !== null && checked.endsOn < today) throw new Refused("That unlock code has ended. Ask the partner for a new one.");
  await db().from("kit_unlocks").update({ code: checked.code, code_entered_at: new Date().toISOString() }).eq("id", id).throwOnError();
  // The lock is lifted to the code's last day in every Workspace that shares the number (one lock per solution).
  const shared = (await db().from("kit_unlock_workspaces").select("workspace_id").eq("unlock_id", id).throwOnError()).data ?? [];
  await openKit(shared.map((w) => w.workspace_id as string), kit, checked.endsOn ?? "infinity");
  await audit(actor, { kind: "kit_offer.unlocked", object: { type: "pack", id, name: kit }, details: { pack: kit } });
  return state(number, kit, checked.code, today);
}
