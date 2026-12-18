// The daily caps and the usage of Ask Ziffr (spec 0119, "Caps, kill switch and errors", "Who sees usage"; GLOSSARY: Ask Ziffr, Model Key).
// An Owner or Admin sets the two daily caps and reads questions and tokens of the last 30 days by person and day: counts only, never a
// question's text. Security: nothing here reads the key or the log of questions; both functions check the role first.
// What Ask Ziffr with a Model Key counts and keeps (spec 0119, "Caps, kill switch and errors", "Privacy"; GLOSSARY: Ask Ziffr, Model
// Key): the daily counts per person and Workspace (counts only, in `ask_usage_days`), the check a question passes before the model
// is called (`mayAsk`), and one sealed row per question (`ask_log`, deleted after 30 days). Security: neither the key nor any text of
// the provider's is ever written; the log holds the question and the answer, sealed with the Workspace Key.
// The daily caps and the usage of Ask Ziffr (spec 0119, "Caps, kill switch and errors", "Who sees usage"; GLOSSARY: Ask Ziffr, Model Key).
// An Owner or Admin sets the two daily caps and reads questions and tokens of the last 30 days by person and day: counts only, never a
// question's text. Security: nothing here reads the key or the log of questions; both functions check the role first.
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

/** The day it is in the Workspace (its time zone), and the time zone, for the words of a cap. */
async function dayOf(workspaceId: string, now: Date): Promise<{ day: string; timeZone: string }> {
  const { data } = await db().from("workspaces").select("time_zone").eq("id", workspaceId).maybeSingle();
  const timeZone = (data?.time_zone as string | undefined) ?? "UTC";
  return { day: localTime(now, timeZone).day, timeZone };
}

/** The seam the model loop calls before every question: whether the asker, and the Workspace, may still ask today. Says no in plain words. */
export async function mayAsk(actor: Actor, caps: { capPerson: number; capWorkspace: number }, now = new Date()): Promise<{ ok: true } | { ok: false; words: string }> {
  const { day, timeZone } = await dayOf(actor.workspaceId, now);
  const { data, error } = await db().from("ask_usage_days").select("person_id, questions").eq("workspace_id", actor.workspaceId).eq("day", day);
  // Counting is a safeguard against cost: where it cannot be read, the question is not asked.
  if (error) return { ok: false, words: "Ask Ziffr cannot answer right now; try again in a minute." };
  const mine = (data ?? []).filter((r) => r.person_id === actor.personId).reduce((n, r) => n + Number(r.questions), 0);
  const all = (data ?? []).reduce((n, r) => n + Number(r.questions), 0);
  if (mine >= caps.capPerson) return { ok: false, words: `You have used today's questions (${caps.capPerson}). They reset at midnight (${timeZone}).` };
  if (all >= caps.capWorkspace) return { ok: false, words: `Your Workspace has used today's questions (${caps.capWorkspace}). They reset at midnight (${timeZone}).` };
  return { ok: true };
}

/** What one question leaves behind. `answer` and `question` are sealed in the log; the rest are counts and names. */
export type AskRecord = { provider: ModelProviderId; app: string; question: string; tools: string[]; answer: string; outcome: AskOutcome; inputTokens: number; outputTokens: number };

/** Adds one question to today's counts (a question turned away before the provider counts as a refusal) and writes its sealed log row. Never throws: a failure here must not hide the answer. */
export async function recordAsk(actor: Actor, r: AskRecord, now = new Date()): Promise<void> {
  try {
    const { day } = await dayOf(actor.workspaceId, now);
    // Every question that reached the provider counts, whatever its end (a late failure used the question and its tokens); only a question turned away before that is a refusal.
    const refusal = r.outcome === "busy" || r.outcome === "daily_cap";
    const add = { questions: refusal ? 0 : 1, refusals: refusal ? 1 : 0, input_tokens: r.inputTokens, output_tokens: r.outputTokens };
    for (let attempt = 0; attempt < 2; attempt++) {
      const { data: row } = await db().from("ask_usage_days").select("id, questions, refusals, input_tokens, output_tokens").eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).eq("day", day).eq("provider", r.provider).maybeSingle();
      if (row) {
        const { error } = await db().from("ask_usage_days").update({ questions: Number(row.questions) + add.questions, refusals: Number(row.refusals) + add.refusals, input_tokens: Number(row.input_tokens) + add.input_tokens, output_tokens: Number(row.output_tokens) + add.output_tokens }).eq("id", row.id);
        if (!error) break;
      } else {
        const { error } = await db().from("ask_usage_days").insert({ workspace_id: actor.workspaceId, person_id: actor.personId, day, provider: r.provider, ...add });
        if (!error) break; // a concurrent insert fails on the unique index: the second round updates it
      }
    }
    const id = randomUUID();
    const words = JSON.stringify({ app: r.app, question: r.question.slice(0, 300), tools: r.tools.slice(0, 20), answer: r.answer.slice(0, 20_000), outcome: r.outcome });
    await db().from("ask_log").insert(await sealRow("ask_log", actor.workspaceId, { id, workspace_id: actor.workspaceId, person_id: actor.personId, words }));
  } catch (e) {
    console.error("recordAsk failed", e instanceof Error ? e.message : "unknown");
  }
}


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
  const names = new Map<string, string>();
  if (ids.length) {
    const { data: people, error: e2 } = await db().from("profiles").select("id, name").in("id", ids);
    if (e2) throw new Error("The usage could not be read. Try again in a moment.");
    for (const x of people ?? []) names.set(x.id as string, String(x.name));
  }
  return rows.map((r) => ({ day: String(r.day), person: r.person_id ? names.get(r.person_id as string) ?? null : null, questions: Number(r.questions), tokens: Number(r.input_tokens) + Number(r.output_tokens), refusals: Number(r.refusals) }));
}
