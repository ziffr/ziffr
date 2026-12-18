// What Ask Ziffr with a Model Key counts and keeps (spec 0119, "Caps, kill switch and errors", "Privacy"; GLOSSARY: Ask Ziffr, Model
// Key): the daily counts per person and Workspace (counts only, in `ask_usage_days`), the check a question passes before the model
// is called (`mayAsk`), and one sealed row per question (`ask_log`, deleted after 30 days). Security: neither the key nor any text of
// the provider's is ever written; the log holds the question and the answer, sealed with the Workspace Key.
import { randomUUID } from "node:crypto";
import type { Actor } from "./actor";
import { db } from "./db";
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
