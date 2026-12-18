// The daily caps and the usage of Ask Ziffr (spec 0119, "Caps, kill switch and errors", "Who sees usage"; GLOSSARY: Ask Ziffr, Model Key).
// An Owner or Admin sets the two daily caps and reads questions and tokens of the last 30 days by person and day: counts only, never a
// question's text. Security: nothing here reads the key or the log of questions; both functions check the role first.
import { assertCan, Forbidden, type Actor } from "./actor";
import { audit } from "./audit-log";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { assertNotMadeUp } from "./made-up-person";

/** The bounds an Owner or Admin may set: a cap of 0 would be the kill switch under another name, so it starts at 1. */
export const ASK_CAP_BOUNDS = { person: { min: 1, max: 1000 }, workspace: { min: 1, max: 10000 } } as const;

/** One person's day: questions and tokens, no text. `person` is the name now, or null for a person who was erased. */
export type AskUsageDay = { day: string; person: string | null; questions: number; tokens: number; refusals: number };

async function mayManage(actor: Actor): Promise<void> {
  await assertNotMadeUp(actor, "do that in a Showcase");
  if (actor.viaKey) throw new Forbidden("An Access Key cannot change Ask Ziffr.");
  assertCan(actor, "manage-members");
  refuseInDemo(actor);
}

/** Sets the two daily caps (a person's, and the Workspace's) of Ask Ziffr: Owner or Admin only, whole numbers within bounds, the person's
 * not above the Workspace's. The key and the on/off stay. Throws plain words. */
export async function setAskCaps(actor: Actor, caps: { person: number; workspace: number }): Promise<void> {
  await mayManage(actor);
  const whole = (n: unknown, b: { min: number; max: number }) => typeof n === "number" && Number.isInteger(n) && n >= b.min && n <= b.max;
  const { person: p, workspace: w } = ASK_CAP_BOUNDS;
  if (!whole(caps?.person, p)) throw new Error(`The daily limit for one person is a whole number from ${p.min} to ${p.max}.`);
  if (!whole(caps?.workspace, w)) throw new Error(`The daily limit for the Workspace is a whole number from ${w.min} to ${w.max}.`);
  if (caps.person > caps.workspace) throw new Error("One person's daily limit cannot be higher than the Workspace's.");
  const { data, error } = await db().from("workspace_model_keys").update({ daily_cap_person: caps.person, daily_cap_workspace: caps.workspace }).eq("workspace_id", actor.workspaceId).select("workspace_id");
  if (error) throw new Error("That could not be changed. Try again in a moment.");
  if (!data?.length) throw new Error("There is no key yet. Add one first.");
  await audit(actor, { kind: "ask_ziffr.caps_changed", object: { type: "workspace", id: actor.workspaceId }, details: caps });
}

/** Questions and tokens of the last 30 days by person and day (newest first), for an Owner or Admin only: counts, never a question. */
export async function askUsageLast30Days(actor: Actor, now = new Date()): Promise<AskUsageDay[]> {
  assertCan(actor, "manage-members");
  if (actor.viaKey) throw new Forbidden("An Access Key cannot read Ask Ziffr usage.");
  const since = new Date(now.getTime() - 30 * 86_400_000).toISOString().slice(0, 10);
  const { data, error } = await db().from("ask_usage_days").select("person_id, day, questions, input_tokens, output_tokens, refusals").eq("workspace_id", actor.workspaceId).gte("day", since).order("day", { ascending: false }).limit(5000);
  if (error) throw new Error("The usage could not be read. Try again in a moment.");
  const rows = data ?? [];
  const ids = [...new Set(rows.map((r) => r.person_id as string | null).filter((x): x is string => !!x))];
  // Names only for people who are members now: someone who left reads as "A person who left", as an erased person does not read at all.
  const names = new Map<string, string>();
  if (ids.length) {
    const { data: members, error: e1 } = await db().from("memberships").select("user_id").eq("workspace_id", actor.workspaceId).in("user_id", ids);
    if (e1) throw new Error("The usage could not be read. Try again in a moment.");
    const current = (members ?? []).map((m) => m.user_id as string);
    if (current.length) {
      const { data: people, error: e2 } = await db().from("profiles").select("id, name").in("id", current);
      if (e2) throw new Error("The usage could not be read. Try again in a moment.");
      for (const x of people ?? []) names.set(x.id as string, String(x.name));
    }
  }
  return rows.map((r) => ({ day: String(r.day), person: r.person_id ? names.get(r.person_id as string) ?? "A person who left" : null, questions: Number(r.questions), tokens: Number(r.input_tokens) + Number(r.output_tokens), refusals: Number(r.refusals) }));
}
