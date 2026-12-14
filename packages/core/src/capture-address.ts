// A person's own Quick add address (spec 0077, part 2; GLOSSARY: Quick add address): switching it on, replacing it and
// removing it. What arrives at it is taken in mail-capture.ts.
// Security: each person acts on their own address only, in the Workspace they act in; a program with an Access Key has
// none. The secret is made here, returned once to its person and stored as its hash. It goes into no audit entry, no
// log and no export.
import { randomBytes } from "node:crypto";
import { Forbidden, Refused, type Actor } from "./actor";
import { recordAudit } from "./audit-log";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { addressIn, forwardOn, mailOn } from "./mail";
import { captureEmailAddress, captureSecretHash } from "./mail-capture-read";
import { isPracticeOrShowcase } from "./practice";
import { settingsInEffect } from "./settings-in-effect";
import { DEMO_WORKSPACE_ID } from "./team";
import { trialEnded } from "./trials";
import { quickAddOf } from "./workspace-settings";

/** What a person's settings show about their address. Never the address: it cannot be read again. */
export type CaptureAddressState = {
  /** When the address they have was made, or null when they have none. */
  since: string | null;
  /** Whether one can be made or replaced now. */
  available: boolean;
  /** Why not: "" when it can, or when there is nothing to say (the demo, a Practice Workspace). */
  why: string;
};

/** The base32 letters an address's secret is made of. */
const LETTERS = "abcdefghijklmnopqrstuvwxyz234567";
/** 32 letters, 160 bits: each byte picks one of 32 evenly. */
const newSecret = () => [...randomBytes(32)].map((b) => LETTERS[b & 31]).join("");

/** Refuses anyone but a signed-in member of the Workspace. */
async function assertMember(actor: Actor) {
  if (actor.key || !actor.personId) throw new Forbidden();
  const { data, error } = await db().from("memberships").select("user_id").eq("workspace_id", actor.workspaceId).eq("user_id", actor.personId).maybeSingle();
  if (error) throw new Error("Your membership could not be read.");
  if (!data) throw new Forbidden();
}

const shut = async (workspaceId: string) => workspaceId === DEMO_WORKSPACE_ID || (await isPracticeOrShowcase(workspaceId));
const NOT_HERE = "Sending a value by email is not available in this workspace.";

/** Why this person cannot make an address now, or "". */
async function whyNot(actor: Actor): Promise<string> {
  if (await trialEnded(actor.workspaceId)) return "The trial of this workspace has ended.";
  if (!(await quickAddOf(actor.workspaceId))) return "Sending a value without being asked is switched off in this workspace.";
  // The signed forward only: the address is at its domain, and the Mailbox is not read for it.
  if (!(await forwardOn()) || !(await mailOn())) return "Ziffr is not set up to take email here.";
  if (!(await addressIn(actor.workspaceId, actor.personId))) return "There is no email address on file for you.";
  return "";
}

/** The actor's own address: whether they have one and whether they can make one. */
export async function captureAddressState(actor: Actor): Promise<CaptureAddressState> {
  await assertMember(actor);
  if (await shut(actor.workspaceId)) return { since: null, available: false, why: "" };
  const { data, error } = await db().from("capture_addresses").select("created_at").eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).maybeSingle();
  if (error) throw new Error("Your address could not be read.");
  const why = await whyNot(actor);
  return { since: (data?.created_at as string | undefined) ?? null, available: why === "", why };
}

/** Makes the actor an address, replacing the one they had: the old one stops at once, and what waits for it too. The
 * address is returned this once only. */
export async function createCaptureAddress(actor: Actor): Promise<{ address: string }> {
  refuseInDemo(actor);
  await assertMember(actor);
  if (await isPracticeOrShowcase(actor.workspaceId)) throw new Refused(NOT_HERE);
  const why = await whyNot(actor);
  if (why) throw new Refused(why);
  const domain = String((await settingsInEffect()).ZIFFR_INBOUND_DOMAIN ?? "");
  const secret = newSecret();
  const ended = await db().from("capture_addresses").delete().eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId);
  if (ended.error) throw new Error("Your old address could not be removed.");
  const { error } = await db().from("capture_addresses").insert({ workspace_id: actor.workspaceId, person_id: actor.personId, secret_hash: captureSecretHash(secret) });
  if (error?.code === "23505") throw new Refused("Your address was just made elsewhere. Reload the page.");
  if (error) throw new Error("Your address could not be made.");
  await recordAudit(actor.workspaceId, actor.personId, { kind: "quick_add_address.made" });
  return { address: captureEmailAddress(secret, domain) };
}

/** Removes the actor's address: mail to it records nothing from now on, and what waits for it is gone. Possible also
 * while Quick add is switched off. */
export async function removeCaptureAddress(actor: Actor): Promise<void> {
  refuseInDemo(actor);
  await assertMember(actor);
  if (await isPracticeOrShowcase(actor.workspaceId)) throw new Refused(NOT_HERE);
  const { data, error } = await db().from("capture_addresses").delete().eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).select("id");
  if (error) throw new Error("Your address could not be removed.");
  if (data?.length) await recordAudit(actor.workspaceId, actor.personId, { kind: "quick_add_address.removed" });
}
