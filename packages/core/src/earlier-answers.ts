// Earlier answers (GLOSSARY: Earlier answers, Analyze; spec 0153): the questions a person asked on the Analyze page, per person and
// Workspace. A row holds the question, the Metric ids and the settings, never a result. Visibility: a row is returned only while the
// person sees EVERY Metric in it (own, or offered to this Workspace and kept by them); otherwise nothing of it is shown, not even that
// it exists. Opening one runs the question again through runPicker, which checks everything anew.
import { Forbidden, type Actor } from "./actor";
import { assertRecipesAllowed } from "./analyses-save";
import { lockedAnalyses } from "./analyses-locked";
import { db } from "./db";
import { entryOf } from "./method-picker";
import { offeredForPicker } from "./offered-canvas";
import { getMetrics } from "./workspace-data";
import { visibleMetricIds } from "./access";

/** How many earlier answers are kept per person and Workspace; the oldest go first. */
export const MOST_ANSWERS = 30;
/** The most Metrics one question names: the Metric to explain and twelve that might move it. */
export const MOST_ASKED = 13;

/** A question asked earlier: never a result. `recipe:<id>` is one of the Workspace's Analysis Recipes. */
export type EarlierAnswer = { question: string; metricIds: number[]; slots: Record<string, number[]>; settings: Record<string, number | string> };
/** An earlier question as listed: with the names of its Metrics, which the person sees now. */
export type EarlierAnswerView = EarlierAnswer & { names: string[] };

const whole = (n: unknown) => Number.isSafeInteger(n) && (n as number) > 0;
const plain = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

// What a browser sent, checked for shape and size. Nothing here says anything about who may see the Metrics.
function read(raw: unknown): EarlierAnswer | null {
  if (!plain(raw)) return null;
  const { question, metricIds, slots, settings } = raw;
  if (typeof question !== "string" || !(entryOf(question) || /^recipe:\d{1,12}$/.test(question))) return null;
  if (!Array.isArray(metricIds) || metricIds.length < 1 || metricIds.length > MOST_ASKED || !metricIds.every(whole)) return null;
  const s = plain(slots) ? Object.entries(slots) : [];
  if (s.length > 6 || !s.every(([k, v]) => k.length <= 20 && Array.isArray(v) && v.length <= MOST_ASKED && v.every(whole))) return null;
  const t = plain(settings) ? Object.entries(settings) : [];
  if (t.length > 6 || !t.every(([k, v]) => k.length <= 20 && (typeof v === "number" ? Number.isFinite(v) : typeof v === "string" && v.length <= 40))) return null;
  // Every Metric of a Slot is one of the question's own.
  if (!s.flatMap(([, v]) => v as number[]).every((i) => (metricIds as number[]).includes(i))) return null;
  return { question, metricIds: [...new Set(metricIds as number[])], slots: Object.fromEntries(s) as EarlierAnswer["slots"], settings: Object.fromEntries(t) as EarlierAnswer["settings"] };
}

// The names of the Metrics among `ids` this person sees now (own, or offered and theirs to read), by id.
async function seenNames(actor: Actor, ids: number[]): Promise<Map<number, string>> {
  const metrics = await getMetrics(actor.workspaceId);
  const seen = await visibleMetricIds(actor.workspaceId, actor.personId, metrics);
  const names = new Map(metrics.filter((m) => seen.has(m.id) && !m.archived_at).map((m) => [m.id, m.name]));
  const others = ids.filter((i) => !names.has(i));
  if (others.length) for (const m of (await offeredForPicker(actor, others)).metrics) names.set(m.id, m.name);
  return names;
}

// Only a person for themselves keeps answers: never an Access Key, nor an Actor made from one (`viaKey`). Guests do: unlike
// `forThemselves` of offered Metrics, Analyze is theirs too for what was shared with them.
const keeps = (actor: Actor) => Boolean(actor.personId) && actor.key === undefined && actor.viaKey === undefined;

/** Keeps a question the person asked. Anything malformed, or naming a Metric they do not see, is not kept and nothing is said. */
export async function rememberAnswer(actor: Actor, raw: unknown): Promise<void> {
  const a = read(raw);
  if (!a || !keeps(actor)) return;
  const names = await seenNames(actor, a.metricIds);
  if (!a.metricIds.every((i) => names.has(i))) return;
  const key = { user_id: actor.personId, workspace_id: actor.workspaceId };
  const { error } = await db().from("analysis_answers").upsert(
    { ...key, question: a.question, metric_ids: a.metricIds, slots: a.slots, settings: a.settings, asked_at: new Date().toISOString() },
    { onConflict: "user_id,workspace_id,question,metric_ids" },
  );
  // The demo Workspace refuses every write; anything else is a fault.
  if (error) throw new Error("The question could not be kept.");
  const { data: old } = await db().from("analysis_answers").select("id").eq("user_id", key.user_id).eq("workspace_id", key.workspace_id).order("asked_at", { ascending: false }).range(MOST_ANSWERS, MOST_ANSWERS + 50);
  if (old?.length) await db().from("analysis_answers").delete().in("id", old.map((o) => o.id));
}

/** The person's earlier questions, newest first; one naming a Metric they no longer see is left out whole, and so is one the plan no
 * longer includes (a locked question, or an Analysis Recipe where the plan has none). */
export async function earlierAnswers(actor: Actor): Promise<EarlierAnswerView[]> {
  if (!keeps(actor)) return [];
  const { data, error } = await db().from("analysis_answers").select("question, metric_ids, slots, settings").eq("user_id", actor.personId).eq("workspace_id", actor.workspaceId).order("asked_at", { ascending: false }).limit(MOST_ANSWERS);
  if (error) throw new Error("The earlier answers could not be read.");
  if (!data?.length) return [];
  const [names, locked, recipes] = await Promise.all([
    seenNames(actor, [...new Set(data.flatMap((r) => r.metric_ids as number[]))]),
    lockedAnalyses(actor),
    assertRecipesAllowed(actor).then(() => true, (e) => { if (e instanceof Forbidden) return false; throw e; }),
  ]);
  return data.flatMap((r) => {
    const a = read({ question: r.question, metricIds: r.metric_ids, slots: r.slots, settings: r.settings });
    return a && !locked.has(a.question) && (recipes || !a.question.startsWith("recipe:")) && a.metricIds.every((i) => names.has(i)) ? [{ ...a, names: a.metricIds.map((i) => names.get(i)!) }] : [];
  });
}
