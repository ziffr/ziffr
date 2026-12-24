// The daily caps and the usage of Ask Ziffr (spec 0119, "Caps, kill switch and errors", "Who sees usage"; GLOSSARY: Ask Ziffr, Model Key).
// An Owner or Admin sets the two daily caps and reads questions and tokens of the last 30 days by person and day: counts only, never a
// question's text. Security: nothing here reads the key or the log of questions; both functions check the role first.
// It also holds what a question counts and keeps: the daily counts (`ask_usage_days`), the count taken before the model is called (`countQuestion`)
// and one sealed row per question (`ask_log`, deleted after 30 days). The key and any text of the provider are never written.
import { randomUUID } from "node:crypto";
import { assertCan, Forbidden, type Actor } from "./actor";
import { audit } from "./audit-log";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { assertNotMadeUp } from "./made-up-person";
import { sealRow } from "./sealed-columns";
import { localTime } from "./workspace-clock";
import type { ModelProviderId } from "./model-provider";

/** Which way a question ended; the counts and the log keep it. */
export type AskOutcome = "answered" | "cap_steps" | "cap_tokens" | "cap_time" | "refused" | "no_credit" | "unavailable" | "busy" | "daily_cap";

/** The day it is in the Workspace (its time zone), and the time zone, for the words of a cap (Chat Proposals count on the same day). */
export async function dayOf(workspaceId: string, now: Date): Promise<{ day: string; timeZone: string }> {
  const { data } = await db().from("workspaces").select("time_zone").eq("id", workspaceId).maybeSingle();
  const timeZone = (data?.time_zone as string | undefined) ?? "UTC";
  return { day: localTime(now, timeZone).day, timeZone };
}

/** Counts one question BEFORE the provider is called: one database statement checks the person's and the Workspace's daily caps and adds the question, so two questions at the same moment cannot both take the last place. Says no in plain words; where the count cannot be written the question is not asked. */
export async function countQuestion(actor: Actor, caps: { capPerson: number; capWorkspace: number }, provider: ModelProviderId, now = new Date()): Promise<{ ok: true } | { ok: false; words: string }> {
  const { day, timeZone } = await dayOf(actor.workspaceId, now);
  const { data, error } = await db().rpc("ask_count_question", { p_workspace: actor.workspaceId, p_person: actor.personId, p_day: day, p_provider: provider, p_cap_person: caps.capPerson, p_cap_workspace: caps.capWorkspace });
  // Counting is the safeguard against cost: a count that cannot be written is a question not asked.
  if (error || (data !== "ok" && data !== "person" && data !== "workspace")) return { ok: false, words: "Ask Ziffr cannot answer right now; try again in a minute." };
  if (data === "person") return { ok: false, words: `You have used today's questions (${caps.capPerson}). They reset at midnight (${timeZone}).` };
  if (data === "workspace") return { ok: false, words: `Your Workspace has used today's questions (${caps.capWorkspace}). They reset at midnight (${timeZone}).` };
  return { ok: true };
}

/** What one question leaves behind. `answer` and `question` are sealed in the log; the rest are counts and names. */
export type AskRecord = { provider: ModelProviderId; app: string; question: string; tools: string[]; answer: string; outcome: AskOutcome; inputTokens: number; outputTokens: number; /** When the question arrived: a log row of a question that started before the person's "forget this" is not written. */ startedAt: Date };

/** Adds the tokens of a question to today's counts (the question itself was counted by `countQuestion` before the provider) and writes its sealed log row. Never throws: a failure here must not hide the answer. */
export async function recordAsk(actor: Actor, r: AskRecord, now = new Date()): Promise<void> {
  try {
    const { day } = await dayOf(actor.workspaceId, now);
    const refusal = r.outcome === "busy" || r.outcome === "daily_cap";
    const { error } = await db().rpc("ask_add_tokens", { p_workspace: actor.workspaceId, p_person: actor.personId, p_day: day, p_provider: r.provider, p_input: Math.max(0, Math.trunc(r.inputTokens)), p_output: Math.max(0, Math.trunc(r.outputTokens)), p_refusals: refusal ? 1 : 0 });
    if (error) console.error("recordAsk tokens failed");
    const id = randomUUID();
    const words = JSON.stringify({ app: r.app, question: r.question.slice(0, 300), tools: r.tools.slice(0, 20), answer: r.answer.slice(0, 20_000), outcome: r.outcome });
    const sealed = await sealRow("ask_log", actor.workspaceId, { id, workspace_id: actor.workspaceId, person_id: actor.personId, words });
    // Written under the person's dialog lock, so a "forget this" that ran meanwhile wins (spec 0128).
    await db().rpc("ask_log_push", { p_id: id, p_workspace: actor.workspaceId, p_person: actor.personId, p_words: String(sealed.words), p_started: r.startedAt.toISOString() });
  } catch (e) {
    console.error("recordAsk failed", e instanceof Error ? e.message : "unknown");
  }
}

/** The bounds an Owner or Admin may set: a cap of 0 would be the kill switch under another name, so it starts at 1. */
export const ASK_CAP_BOUNDS = { person: { min: 1, max: 1000 }, workspace: { min: 1, max: 10000 } } as const;

/** One person's day: questions and tokens, no text. `person` is the name now, or null for a person who was erased. */
export type AskUsageDay = { day: string; person: string | null; questions: number; tokens: number; refusals: number; proposals: number; writes: number };

/** The one gate for the Ask Ziffr settings: Owner or Admin, no Access Key, no Showcase, no demo. */
export async function mayManage(actor: Actor): Promise<void> {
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
  if (actor.checkOnly) return;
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
  const { data, error } = await db().from("ask_usage_days").select("person_id, day, questions, input_tokens, output_tokens, refusals, proposals, writes").eq("workspace_id", actor.workspaceId).gte("day", since).order("day", { ascending: false }).limit(5000);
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
  return rows.map((r) => ({ day: String(r.day), person: r.person_id ? names.get(r.person_id as string) ?? "A person who left" : null, questions: Number(r.questions), tokens: Number(r.input_tokens) + Number(r.output_tokens), refusals: Number(r.refusals), proposals: Number(r.proposals), writes: Number(r.writes) }));
}
