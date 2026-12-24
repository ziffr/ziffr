// What Ask Ziffr remembers of a conversation, and the two Workspace settings that tune it (spec 0128; GLOSSARY: Chat Memory, Ask Ziffr,
// Model Key). A turn is a person's question and Ziffr's final answer, sealed with the Workspace Key, the last 10 per person, chat app and
// Workspace, for the time an Owner or Admin chose. Security: every read and write names the Workspace, the person and the app of the
// Actor, so a person never reads another person's memory and nothing crosses a Workspace or an app; the table has no browser grant.
// Nothing here holds a tool result or a Metric value beyond the words of the answer; Audit Log lines carry counts and choices, never text.
import { randomUUID } from "node:crypto";
import { type Actor } from "./actor";
import { visibleMetricIds } from "./access";
import { mayManage } from "./ask-usage";
import { audit } from "./audit-log";
import { db } from "./db";
import { plainWords } from "./feedback-bridge";
import { listable } from "./hidden-filter";
import { openRows, sealRow } from "./sealed-columns";
import { DEMO_WORKSPACE_ID } from "./team";
import { getMetrics } from "./workspace-data";

/** The chat apps a conversation lives in. */
export const ASK_DIALOG_APPS = ["slack", "telegram", "teams", "whatsapp"] as const;
/** One chat app. */
export type AskDialogApp = (typeof ASK_DIALOG_APPS)[number];
/** How long a Workspace's Ask Ziffr remembers a conversation (Off, 1 hour, 24 hours, 7 days). */
export type AskMemory = "off" | "1h" | "24h" | "7d";
/** The Memory choices, in the order the settings screen offers them. */
export const ASK_MEMORY_CHOICES: readonly AskMemory[] = ["off", "1h", "24h", "7d"];
/** The Model quality choices. */
export const ASK_QUALITY_CHOICES = ["fast", "better"] as const;
/** How many turns are kept for one person in one app. */
export const ASK_DIALOG_TURNS = 10;
const HOURS: Record<Exclude<AskMemory, "off">, number> = { "1h": 1, "24h": 24, "7d": 168 };
const QUESTION_CHARS = 300;
const ANSWER_CHARS = 4000;
const MAX_METRIC_IDS = 100;
const FORGET_LOG_HOURS = 24;

/** One remembered turn, as the loop gets it: the question, the answer as sent, and the ids of the Metrics read in that turn (ids only). */
export type DialogTurn = { at: string; question: string; answer: string; metricIds: string[] };
/** What a turn to remember holds. */
export type DialogTurnInput = { question: string; answer: string; metricIds: readonly string[]; /** When the person's question arrived: a turn that started before their "forget this" is not kept. */ startedAt: Date };

/** Whether a list is Metric ids that are safe to store and check: strings of at most 64 characters, at most MAX_METRIC_IDS of them. */
const validIds = (v: unknown): v is string[] => Array.isArray(v) && v.length <= MAX_METRIC_IDS && v.every((x) => typeof x === "string" && x.length > 0 && x.length <= 64);
const ANSWER_READ_CHARS = 600;
/** Remembered words made plain for the model: control and invisible characters removed, `{{` broken so no figure marker can be typed. */
const neutraliseHistory = (text: string, max: number): string => [...plainWords(text, 1_000_000).replace(/\{(?=\{)/g, "{ ")].slice(0, max).join("");
const isApp = (v: unknown): v is AskDialogApp => typeof v === "string" && (ASK_DIALOG_APPS as readonly string[]).includes(v);
const isMemory = (v: unknown): v is AskMemory => typeof v === "string" && (ASK_MEMORY_CHOICES as readonly string[]).includes(v);

/** The Memory in effect for a Workspace: "off" where there is no key, or no Owner or Admin has saved the Memory setting since the new
 * notice (spec 0128, Privacy), so a Workspace never stores text about people under a notice nobody read. Errors read as off. */
export async function memoryInEffect(workspaceId: string): Promise<{ memory: AskMemory; quality: "fast" | "better" }> {
  const off = { memory: "off" as const, quality: "fast" as const };
  if (workspaceId === DEMO_WORKSPACE_ID) return off;
  const { data, error } = await db().from("workspace_model_keys").select("ask_memory, ask_quality, ask_memory_ack_at, enabled").eq("workspace_id", workspaceId).maybeSingle();
  if (error || !data || !data.enabled || !data.ask_memory_ack_at || !isMemory(data.ask_memory)) return off;
  return { memory: data.ask_memory, quality: data.ask_quality === "better" ? "better" : "fast" };
}

/** What a Workspace's Ask Ziffr remembers for (the setting) and which model quality it picked; null for anyone but an Owner or Admin. */
export type AskDialogSettings = { memory: AskMemory; quality: "fast" | "better"; acknowledged: boolean; acknowledgedAt: string | null };

/** The Memory and Model quality settings, for the Owner or Admin who sets them. Never the key. Null where there is no key yet. */
export async function askDialogSettings(actor: Actor): Promise<AskDialogSettings | null> {
  await mayManage(actor);
  const { data, error } = await db().from("workspace_model_keys").select("ask_memory, ask_quality, ask_memory_ack_at").eq("workspace_id", actor.workspaceId).maybeSingle();
  if (error) throw new Error("The settings could not be read. Try again in a moment.");
  if (!data) return null;
  return { memory: isMemory(data.ask_memory) ? data.ask_memory : "off", quality: data.ask_quality === "better" ? "better" : "fast", acknowledged: !!data.ask_memory_ack_at, acknowledgedAt: (data.ask_memory_ack_at as string | null) ?? null };
}

/** Sets how long Ask Ziffr remembers a conversation: Owner or Admin only. Saving it is also the acknowledgement of the notice (once; a
 * later save keeps the first). A shorter time or Off is applied at once at read; "Off" also deletes every remembered turn of the
 * Workspace now, a shorter time at the next sweep. Audit Log: the choice, no text. Throws plain words. */
export async function setAskMemory(actor: Actor, memory: AskMemory): Promise<void> {
  await mayManage(actor);
  if (!isMemory(memory)) throw new Error("Choose Off, 1 hour, 24 hours or 7 days.");
  if (actor.checkOnly) return;
  const { data: set, error } = await db().rpc("ask_dialog_set_memory", { p_workspace: actor.workspaceId, p_memory: memory, p_person: actor.personId });
  // One transaction: for Off the setting and the deletion of every remembered turn happen together, or the call fails and the audit line is not written.
  if (error) throw new Error(memory === "off" ? "Memory could not be switched off, and nothing was deleted. Ask Ziffr still remembers conversations. Try again in a moment." : "The change could not be confirmed. Check the Memory setting and try again.");
  if (set !== true) throw new Error("There is no key yet. Add one first.");
  await audit(actor, { kind: "ask_ziffr.memory_set", object: { type: "workspace", id: actor.workspaceId }, details: { memory } });
}

/** Sets the Model quality ("fast" is Haiku, "better" is Sonnet): Owner or Admin only. The model id comes from a constant in model-provider.ts. */
export async function setAskQuality(actor: Actor, quality: "fast" | "better"): Promise<void> {
  await mayManage(actor);
  if (!(ASK_QUALITY_CHOICES as readonly unknown[]).includes(quality)) throw new Error("Choose Fast and cheap or Better.");
  if (actor.checkOnly) return;
  const { data, error } = await db().from("workspace_model_keys").update({ ask_quality: quality }).eq("workspace_id", actor.workspaceId).select("workspace_id");
  if (error) throw new Error("That could not be changed. Try again in a moment.");
  if (!data?.length) throw new Error("There is no key yet. Add one first.");
  await audit(actor, { kind: "ask_ziffr.quality_set", object: { type: "workspace", id: actor.workspaceId }, details: { quality } });
}

/** The Model quality in effect for the asker's Workspace, for the loop to pick its model constant (never an id from the database). */
export async function askQualityInEffect(actor: Actor): Promise<"fast" | "better"> {
  try {
    const { data } = await db().from("workspace_model_keys").select("ask_quality").eq("workspace_id", actor.workspaceId).maybeSingle();
    return data?.ask_quality === "better" ? "better" : "fast";
  } catch {
    return "fast";
  }
}

/** The acting person's remembered turns in one chat app, oldest first, at most 10, none older than the Workspace's current time (so
 * shortening it takes effect at once, before the sweep). Their own rows only, in this Workspace and this app. Empty where Memory is Off,
 * not acknowledged, or the turns cannot be opened. Visibility of the Metrics a turn read is checked by the caller at read time. */
export async function readDialog(actor: Actor, app: AskDialogApp, now = new Date()): Promise<DialogTurn[]> {
  if (!isApp(app)) return [];
  const { memory } = await memoryInEffect(actor.workspaceId);
  if (memory === "off") return [];
  const since = new Date(now.getTime() - HOURS[memory] * 3_600_000).toISOString();
  const { data, error } = await db().from("ask_dialog_turns").select("id, created_at, words")
    .eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).eq("app", app)
    .gte("created_at", since).gt("delete_after", now.toISOString())
    .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(ASK_DIALOG_TURNS);
  if (error || !data?.length) return [];
  const turns: DialogTurn[] = [];
  for (const r of (await openRows("ask_dialog_turns", actor.workspaceId, data)).reverse()) {
    try {
      const w = JSON.parse(String(r.words)) as Record<string, unknown>;
      if (typeof w.question !== "string" || typeof w.answer !== "string") continue;
      const ids = w.metricIds;
      // A turn whose ids are missing or malformed is left out whole, never repaired: its visibility could not be checked.
      if (!validIds(ids)) continue;
      // The sealed words name their person and app: a row moved to another person or app is never read as theirs.
      if (w.person !== actor.personId || w.app !== app) continue;
      // Every word of history passes here on its way to the model, so it is made plain here: no control or invisible characters, no
      // `{{` (the figure markers are Ziffr's alone), the answer cut to 600 characters.
      turns.push({ at: String(r.created_at), question: neutraliseHistory(w.question, QUESTION_CHARS), answer: neutraliseHistory(w.answer, ANSWER_READ_CHARS), metricIds: ids });
    } catch { /* a row that cannot be opened is left out, not guessed at */ }
  }
  return turns;
}

/** Remembers one turn of the acting person in one chat app, if the Workspace's Memory is on, and keeps only the newest 10. Never throws:
 * a turn that could not be kept is only a missing follow-up. Answers whether it was kept. The question is cut to 300 characters. */
export async function pushDialogTurn(actor: Actor, app: AskDialogApp, turn: DialogTurnInput, now = new Date()): Promise<boolean> {
  try {
    if (!isApp(app) || typeof turn?.question !== "string" || typeof turn.answer !== "string") return false;
    const { memory } = await memoryInEffect(actor.workspaceId);
    if (memory === "off") return false;
    // Refused, not trimmed: a turn whose Metric ids cannot all be kept could not be checked for visibility when read.
    const ids = Array.isArray(turn.metricIds) ? [...new Set(turn.metricIds)] : null;
    if (!validIds(ids)) return false;
    const words = JSON.stringify({ person: actor.personId, app, question: turn.question.slice(0, QUESTION_CHARS), answer: turn.answer.slice(0, ANSWER_CHARS), metricIds: ids });
    const id = randomUUID();
    const sealed = await sealRow("ask_dialog_turns", actor.workspaceId, { id, workspace_id: actor.workspaceId, person_id: actor.personId, app, words });
    const { data, error } = await db().rpc("ask_dialog_push", { p_id: id, p_workspace: actor.workspaceId, p_person: actor.personId, p_app: app, p_words: String(sealed.words), p_delete_after: new Date(now.getTime() + HOURS[memory] * 3_600_000).toISOString(), p_started: turn.startedAt instanceof Date ? turn.startedAt.toISOString() : null });
    return !error && data === true;
  } catch {
    return false;
  }
}

/** "Forget this": deletes the acting person's turns in this app and Workspace, and their Ask Ziffr log rows of the last 24 hours (every
 * app), whatever the Memory setting. Only their own; the usage counts stay; older log rows follow their 30 days. Answers how many of each
 * went. The Audit Log line holds the counts only. Throws plain words when it could not be done, so "forgotten" is never said falsely. */
export async function forgetDialog(actor: Actor, app: AskDialogApp, now = new Date()): Promise<{ turns: number; log: number }> {
  if (!isApp(app)) throw new Error("That is not a chat app Ask Ziffr knows.");
  const fail = "That could not be forgotten. Try again in a moment.";
  // One SQL function under the person's lock: it deletes, and notes the time so an answer still being written is refused afterwards.
  const { data, error } = await db().rpc("ask_dialog_forget", { p_workspace: actor.workspaceId, p_person: actor.personId, p_app: app, p_log_since: new Date(now.getTime() - FORGET_LOG_HOURS * 3_600_000).toISOString() });
  if (error || !data) throw new Error(fail);
  const counts = { turns: Number((data as { turns?: number }).turns ?? 0), log: Number((data as { log?: number }).log ?? 0) };
  await audit(actor, { kind: "ask_ziffr.memory_forgotten", object: { type: "workspace", id: actor.workspaceId }, details: { app, ...counts } });
  return counts;
}

/** The Metrics the asker may read right now, as ids: seen as the Ask Ziffr reads see them (the same sight as a key), not archived, not hidden from lists. */
export async function visibleDialogMetricIds(actor: Actor): Promise<Set<string>> {
  const metrics = await getMetrics(actor.workspaceId);
  const seen = await visibleMetricIds(actor.workspaceId, actor.personId, metrics);
  return new Set(listable(metrics.filter((m) => seen.has(m.id) && !m.archived_at)).map((m) => String(m.id)));
}

/** The ids of the Metrics a turn is about, or null where they cannot all be told (then nothing is stored). Every slug a tool read and every id a rule
 * used must exist and be visible to the asker now; a name standing in the question or answer adds its Metric where the asker sees it (whole words only). */
async function dialogMetricIds(actor: Actor, text: string, slugs: readonly string[], ids: readonly number[]): Promise<string[] | null> {
  const metrics = await getMetrics(actor.workspaceId);
  const seen = await visibleMetricIds(actor.workspaceId, actor.personId, metrics);
  const found = new Set<number>();
  for (const slug of slugs) {
    // Resolved among all Metrics of the Workspace: one that is gone or not visible now makes the whole turn unstorable.
    const m = metrics.find((x) => x.slug === slug);
    if (!m || !seen.has(m.id)) return null;
    found.add(m.id);
  }
  for (const id of ids) {
    if (!metrics.some((x) => x.id === id) || !seen.has(id)) return null;
    found.add(id);
  }
  const said = text.toLowerCase();
  for (const m of metrics) {
    const n = m.name.trim().toLowerCase();
    if (n && seen.has(m.id) && inside2(said, n, 0)) found.add(m.id);
  }
  return [...found].map(String);
}

/** Whether `n` stands as a whole word in `said` at or after `from`. */
function inside2(said: string, n: string, from: number): boolean {
  const letter = /[\p{L}\p{Nd}]/u;
  for (let at = said.indexOf(n, from); at >= 0; at = said.indexOf(n, at + 1)) {
    if (!letter.test(said.charAt(at - 1)) && !letter.test(said.charAt(at + n.length))) return true;
  }
  return false;
}

/** The acting person's remembered turns for the loop, with the Metrics they may no longer see taken out: every turn whose stored Metric ids
 * are not all visible now is dropped whole (not repaired), the others stay (spec 0128, loop rule 2). Throws where visibility cannot be told,
 * so the caller answers the question alone and says so. */
export async function readVisibleDialog(actor: Actor, app: AskDialogApp, now = new Date()): Promise<DialogTurn[]> {
  const turns = await readDialog(actor, app, now);
  if (!turns.some((t) => t.metricIds.length)) return turns;
  const seen = await visibleDialogMetricIds(actor);
  return turns.filter((t) => t.metricIds.every((id) => seen.has(id)));
}

/** Remembers a finished turn (the question and the text the person was sent) where Memory is on, with the ids of the Metrics it is about. Never
 * throws: a turn that could not be kept is only a missing follow-up. Used by the model loop and for turns a rule answered. */
export async function rememberTurn(actor: Actor, app: string, turn: { question: string; answer: string; slugs?: readonly string[]; metricIds?: readonly number[]; startedAt: Date }): Promise<boolean> {
  try {
    if (!isApp(app) || (await memoryInEffect(actor.workspaceId)).memory === "off") return false;
    const metricIds = await dialogMetricIds(actor, `${turn.question}\n${turn.answer}`, turn.slugs ?? [], turn.metricIds ?? []);
    if (!metricIds) return false;
    return await pushDialogTurn(actor, app, { question: turn.question, answer: turn.answer, metricIds, startedAt: turn.startedAt });
  } catch {
    return false;
  }
}
