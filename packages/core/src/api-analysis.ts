// Analyze for programs and assistants, read only (GLOSSARY: Method, Takeaway, Heads-up, Access Key; spec 0082, ticket #1732).
// A key with metrics:read lists the Methods that fit Metrics it names, runs one, reads what Ziffr already knows about one
// Metric, and lists the Heads-ups. It acts only for the person who made it, through the very functions the Analyze page uses
// (analysis-picker.ts, heads-ups.ts), so every answer is worked out from the Metrics that person sees and nothing else. Metrics
// are named by slug, never by id; one the creator cannot see is "not found", the same as one that does not exist. Saving a
// result as a widget is not here: the widget and recipe parts of the app's answer are left out.
import { assertScope, Forbidden, Refused, type Actor, type KeyActor, creatorOf } from "./actor";
import { visibleToPrograms } from "./access";
import { assertAnalysisAllowed, isPaidAnalysis } from "./analyses-gate";
import { listPicker, readyFor, runPicker, MOST_PICKED, type EntryView } from "./analysis-picker";
import { entryOf } from "./method-picker";
import { myHeadsUps } from "./heads-up-state";
import type { HeadsUp } from "./methods/heads-up";
import type { Span } from "./periods";
import { JUDGEMENT_LINE } from "./takeaways/judgement-line";
import type { Takeaway } from "./takeaways/takeaway";
import { getMetrics } from "./workspace-data";

/** A Metric as an analysis names it: its slug and name. */
export type AnalysisMetric = { slug: string; name: string };

/** One Method of the list, fitted to the Metrics named: what it asks, what it needs and whether it fits them. */
export type ApiMethod = Pick<EntryView, "id" | "name" | "sentence" | "needs" | "fit" | "slots" | "settings"> & {
  /** The Metrics each Slot starts with (slugs) where the Method fits; a Slot a program may fill otherwise. */
  defaults: Record<string, string[]>;
  /** "Business" where the question is included in the Business plan; absent for the four free ones. The list still names all sixteen. */
  plan?: "Business";
  /** Where too little history stops it: how close it is, in words. */
  short?: { words: string; metric: AnalysisMetric };
};

/** The Methods that fit the Metrics named. */
export type ApiMethodList = { metrics: (AnalysisMetric & { period: Span })[]; notice?: string; groups: { want: string; question: string; methods: ApiMethod[] }[] };

/** A Heads-up as a program sees it. */
export type ApiHeadsUp = { key: string; kind: HeadsUp["kind"]; metrics: AnalysisMetric[]; span: Span; through: string; takeaway: Takeaway };

/** The creator of the key: analyses are always theirs, whatever the key. */

const NOT_FOUND = "That Metric was not found.";

/** The Metrics of these slugs that the creator sees, by id and in order; any slug that is not one is "not found", whether it exists or not. */
async function resolve(actor: Actor, slugs: string[]): Promise<{ id: number; slug: string; name: string }[]> {
  const metrics = await getMetrics(actor.workspaceId);
  const seen = await visibleToPrograms(actor.workspaceId, actor.personId, metrics);
  return slugs.map((s) => {
    const m = typeof s === "string" ? metrics.find((x) => x.slug === s) : undefined;
    if (!m || !seen.has(m.id) || m.archived_at) throw new Forbidden(NOT_FOUND);
    return { id: m.id, slug: m.slug, name: m.name };
  });
}

/** The Methods that fit the Metrics named by slug (at most 50), grouped by what a person wants to know. Metrics the creator does not see are "not found". */
export async function listAnalysesWithKey(actor: KeyActor, slugs: unknown): Promise<ApiMethodList> {
  assertScope(actor, "metrics:read");
  if (!Array.isArray(slugs) || slugs.length > MOST_PICKED) throw new Refused(`Name at most ${MOST_PICKED} Metrics.`);
  const creator = creatorOf(actor);
  const named = await resolve(creator, slugs as string[]);
  const list = await listPicker(creator, named.map((m) => m.id));
  const slugOf = new Map(named.map((m) => [m.id, m]));
  const metric = (id: number): AnalysisMetric => ({ slug: slugOf.get(id)?.slug ?? "", name: slugOf.get(id)?.name ?? "" });
  return {
    metrics: list.canvas.map((c) => ({ slug: slugOf.get(c.id)!.slug, name: c.name, period: c.period })),
    ...(list.notice ? { notice: list.notice } : {}),
    groups: list.groups.map((g) => ({
      want: g.want,
      question: g.question,
      methods: g.entries.map((e) => ({
        id: e.id, name: e.name, sentence: e.sentence, needs: e.needs, fit: e.fit, slots: e.slots, settings: e.settings,
        defaults: Object.fromEntries(Object.entries(e.defaults).map(([k, ids]) => [k, ids.map((i) => metric(i).slug)])),
        ...(isPaidAnalysis(e.id) ? { plan: "Business" as const } : {}),
        // The short Metric is one the creator sees (the picker takes it from the canvas), so naming it tells nothing more.
        ...(e.short ? { short: { words: e.short.words, metric: { slug: e.short.metric.slug, name: e.short.metric.name } } } : {}),
      })),
    })),
  };
}

/** What a request to run a Method says: the Method's id, the Metrics (slugs) for each of its Slots and its settings. */
export type AnalysisRequest = { method: string; slots?: Record<string, string[]>; settings?: Record<string, unknown> };

/** The Takeaway of the Method, run on the Metrics named. A Metric the creator does not see is "not found"; a Method that cannot be run on them (too few values, a Slot left empty) is refused in words (422). */
export async function runAnalysisWithKey(actor: KeyActor, request: AnalysisRequest): Promise<{ method: string; takeaway: Takeaway; judgement_line: string }> {
  assertScope(actor, "metrics:read");
  const creator = creatorOf(actor);
  const slots = request.slots ?? {};
  if (typeof slots !== "object" || Array.isArray(slots)) throw new Refused("The Metrics were not sent in a form Ziffr can read.");
  if (!Object.values(slots).every(Array.isArray)) throw new Refused("The Metrics were not sent in a form Ziffr can read.");
  const all = Object.values(slots).flat();
  if (all.length > MOST_PICKED) throw new Refused(`Name at most ${MOST_PICKED} Metrics.`);
  const named = new Map((await resolve(creator, [...new Set(all)])).map((m) => [m.slug, m.id]));
  const ids = Object.fromEntries(Object.entries(slots).map(([k, v]) => [k, v.map((s) => named.get(s)!)]));
  // The gate sees every Metric the question names (all Slots: held, drivers, others): one the creator may not see answers "not
  // available" before any plan sentence, and a paid question outside the plan stops here, before anything is worked out.
  // Gated whenever the id is a picker entry, so an entry in neither list is refused rather than run ungated; an id that is no
  // Method at all is left to the picker, which says it does not know it.
  if (entryOf(request.method)) {
    await assertAnalysisAllowed(creator, request.method, [...new Set(Object.values(ids).flat())]);
  }
  const run = await runPicker(creator, { entry: request.method, slots: ids, settings: request.settings });
  if (!run.ok) throw new Refused(run.message);
  return { method: run.entry, takeaway: run.takeaway, judgement_line: JUDGEMENT_LINE };
}

/** What Ziffr already knows about one Metric the creator sees (its forecast, usual range, reaching its target, when it changed): only the analyses that answered. Not found for a Metric the creator does not see. */
export async function listTakeawaysWithKey(actor: KeyActor, slug: string): Promise<{ metric: AnalysisMetric; takeaways: { method: string; title: string; takeaway: Takeaway }[]; judgement_line: string }> {
  assertScope(actor, "metrics:read");
  const creator = creatorOf(actor);
  const [m] = await resolve(creator, [slug]);
  const cards = await readyFor(creator, m.id);
  return { metric: { slug: m.slug, name: m.name }, takeaways: cards.map((c) => ({ method: c.entry, title: c.title, takeaway: c.takeaway })), judgement_line: JUDGEMENT_LINE };
}

/** The Heads-ups the creator is shown in the app (strongest first, none marked Not useful, none about a Metric they muted, none if they turned Heads-ups off), with the Metrics they are about. */
export async function listHeadsUpsWithKey(actor: KeyActor): Promise<ApiHeadsUp[]> {
  assertScope(actor, "metrics:read");
  // Every Metric of a Heads-up is one the creator sees: the list is made over those alone (heads-ups.ts).
  const { items } = await myHeadsUps(creatorOf(actor), { audience: "beyond" });
  return items.map((h) => ({ key: h.key, kind: h.kind, metrics: h.named.map((n) => ({ slug: n.slug, name: n.name })), span: h.span, through: h.through, takeaway: h.takeaway }));
}
