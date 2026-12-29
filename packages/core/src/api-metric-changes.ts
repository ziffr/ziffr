// Changing many Metrics at once for a program (GLOSSARY: Metric, Access Key; spec 0138, "Elsewhere"): one call takes Metric
// slugs and one kind of change and answers per Metric. Security: each kind needs the scope its single-Metric call needs, and
// the change runs as the key's creator through the same bulk and single operations as in the app, which decide again who
// may. A Metric the creator does not see is answered without a name. Handing over, hiding in lists and Retention are never
// made by a program, a Guest's key changes nothing, and there is no Undo call: send the opposite change.
import { checkWorkflowChoice, targetLoosening } from "./api-metric-workflow";
import { hasRunningTotals } from "./lock-wait";
import { assertRangeOnForPeople } from "./allowed-range-view";
import { ASSISTANT_ARCHIVES_NO_CELL, auditDetailsChanged, SERIES_VALUE_MAX } from "./api-metrics";
import { isAssistants } from "./api-appearance";
import { cellsAmong } from "./hierarchy-access";
import { setMetricWorkflow, WorkflowRefused } from "./workflows";
import type { Metric } from "./types";
import { visibleToPrograms } from "./access";
import { assertScope, can, creatorOf, Forbidden, Refused, type Actor, type KeyActor, type Scope } from "./actor";
import { auditedAsActor } from "./audit-log";
import { db } from "./db";
import { applyChange, METRIC_BULK_MAX, previewChange, type BulkPreviewRow } from "./metric-bulk";
import type { ChangeKindName } from "./metric-bulk-kinds";
import { withVersionNote } from "./versions";
import { getMetrics } from "./workspace-data";

/** The kinds a program may send, each with the scope the same change of one Metric needs. */
export const PROGRAM_CHANGE_SCOPES = {
  tags: "metrics:edit",
  archive: "metrics:write",
  restore: "metrics:write",
  submitters: "metrics:edit",
  access: "shares:write",
  workflow: "metrics:edit",
  period: "metrics:edit",
  numbers: "metrics:edit",
  targets: "metrics:edit",
  allowed: "metrics:edit",
  collecting: "metrics:edit",
} as const satisfies Partial<Record<ChangeKindName, Scope>>;

/** A kind of change a program may send. */
export type ProgramChangeKind = keyof typeof PROGRAM_CHANGE_SCOPES;

/** Why the other kinds of the app's Change menu are never a program's. */
const ONLY_A_PERSON: Record<string, string> = {
  owner: "Handing a Metric over stays with a person: do it in Ziffr.",
  lists: "Hiding a Metric in lists is set in Ziffr only.",
  retention: "A Retention is set in Ziffr only, never by a program.",
};

/** What a program sends: the Metrics by slug, the change, and its fields (see the API reference). */
export type MetricChangesInput = {
  metrics: string[];
  change: ProgramChangeKind;
  /** Only answer what would happen; write nothing. */
  dry_run?: boolean;
  /** Slugs of Metrics with values whose unit, format or direction may change. */
  confirmed?: string[];
} & Partial<Record<FieldName, unknown>>;

/** The fields of the kinds of change, by their names in the API; each kind's own parse checks what they hold. */
type FieldName =
  | "mode" | "names" | "person" | "group" | "role" | "ask_now" | "workflow" | "period" | "unit" | "unit_position" | "format" | "decimals" | "polarity"
  | "aggregation" | "target_min" | "target_max" | "allowed_min" | "allowed_max" | "submission_rule" | "ask_for_note" | "accepts_future_periods";

/** One Metric of the answer. `outcome` "change" means changed (or, in a dry run, would change). */
export type ApiMetricChange = {
  metric: string;
  /** Null when the key's creator does not see it, or it does not exist. */
  name: string | null;
  outcome: "change" | "already" | "cannot";
  reason?: string;
  /** Dry run: this one has values and its slug is not in `confirmed`, so it would not change. */
  needs_confirmation?: boolean;
  note?: string;
};

/** What the call answers. */
export type ApiMetricChanges = { dry_run: boolean; changed: number; already: number; cannot: number; metrics: ApiMetricChange[]; note?: string };

const NOT_YOURS = "Not found, or you may not change it.";

const given = (from: Record<string, unknown>, pairs: [string, string][]): Record<string, unknown> =>
  Object.fromEntries(pairs.filter(([api]) => from[api] !== undefined).map(([api, core]) => [core, from[api]]));
const same = (names: string[]): [string, string][] => names.map((n) => [n, n]);

/** What single-Metric calls never change, so a change to many may not either. */
const NOT_ON_ONE: (keyof MetricChangesInput)[] = ["unit_position", "decimals", "aggregation"];

/** The fields each kind writes into a Metric's description, which the Audit Log names when a key changes them. */
const AUDITED: Partial<Record<ProgramChangeKind, (keyof MetricChangesInput)[]>> = {
  numbers: ["unit", "format", "polarity"],
  period: ["period"],
  collecting: ["submission_rule", "ask_for_note", "accepts_future_periods"],
};

/** The bulk operation's own input for a program's fields. */
function coreInput(kind: ProgramChangeKind, p: Record<string, unknown>, confirmed: number[]): unknown {
  switch (kind) {
    case "tags": return { mode: p.mode, names: p.names };
    case "archive":
    case "restore": return null;
    case "submitters": return { mode: p.mode, person: p.person, askNow: p.ask_now === true, program: true };
    case "access": return { mode: p.mode, person: p.person, group: p.group, role: p.role ?? "viewer" };
    case "workflow": return { workflowId: p.workflow };
    case "period": return { period: p.period };
    case "collecting": return given(p, [["submission_rule", "submissionRule"], ["ask_for_note", "askNote"], ["accepts_future_periods", "acceptsFuture"]]);
    case "numbers": return { patch: given(p, [["unit", "unit"], ["format", "format"], ["polarity", "polarity"]]), confirmed };
    case "targets": return { patch: given(p, [["target_min", "targetMin"], ["target_max", "targetMax"]]), confirmed };
    case "allowed": return { patch: given(p, same(["allowed_min", "allowed_max"]).map(([a]) => [a, a === "allowed_min" ? "allowedMin" : "allowedMax"])), confirmed };
  }
}

function kindFor(change: unknown): ProgramChangeKind {
  if (typeof change === "string" && Object.hasOwn(ONLY_A_PERSON, change)) throw new Refused(ONLY_A_PERSON[change]);
  if (typeof change !== "string" || !Object.hasOwn(PROGRAM_CHANGE_SCOPES, change)) throw new Refused("That change does not exist.");
  return change as ProgramChangeKind;
}

function slugList(value: unknown): string[] {
  const bad = !Array.isArray(value) || value.length === 0 || value.length > METRIC_BULK_MAX || !value.every((x) => typeof x === "string" && x.length > 0 && x.length <= 200);
  if (bad) throw new Refused(`Name between 1 and ${METRIC_BULK_MAX} Metrics by their slugs.`);
  return [...new Set(value as string[])];
}

/** The Metrics behind the slugs that the key's creator sees and programs may read. */
async function idsFor(actor: KeyActor | Actor, slugs: string[]): Promise<Map<string, Metric>> {
  const metrics = await getMetrics(actor.workspaceId);
  const visible = await visibleToPrograms(actor.workspaceId, actor.personId, metrics);
  const wanted = new Set(slugs);
  return new Map(metrics.filter((m) => wanted.has(m.slug) && visible.has(m.id)).map((m) => [m.slug, m]));
}

function workflowRef(value: unknown): number | null {
  if (value !== null && !(Number.isSafeInteger(value) && (value as number) > 0)) throw new Refused("Name one of your own Workflows by its id, or null for none.");
  return value as number | null;
}

/** Writes the checked Workflow Metric by Metric; a refusal on one never stops the others. */
async function assignWorkflow(creator: Actor, plan: BulkPreviewRow[], target: number | null, has: Map<number, number | null>) {
  const skipped: { id: number; name: string | null; reason: string }[] = plan.flatMap((r) => (r.outcome === "cannot" ? [{ id: r.id, name: r.name, reason: r.reason ?? "" }] : []));
  let changed = 0;
  for (const r of plan) {
    if (r.outcome !== "change") continue;
    try {
      await setMetricWorkflow(creator, r.id, target, { from: has.get(r.id) ?? null });
      changed++;
    } catch (e) {
      if (!(e instanceof Refused || e instanceof WorkflowRefused)) throw e;
      skipped.push({ id: r.id, name: r.name, reason: e.message });
    }
  }
  return { changed, already: plan.filter((r) => r.outcome === "already").length, skipped, note: undefined as string | undefined };
}

/** Changes many Metrics the same way for a key, or with `dry_run` says what would happen (the app's "What happens"). */
export async function changeMetricsWithKey(actor: Actor | KeyActor, input: MetricChangesInput, note?: string, opts: { noPeopleSteps?: boolean; assistant?: boolean } = {}): Promise<ApiMetricChanges> {
  const p = (input ?? {}) as unknown as Record<string, unknown>;
  const kind = kindFor(p.change);
  assertScope(actor, PROGRAM_CHANGE_SCOPES[kind]);
  const creator: Actor = creatorOf(actor);
  if (!can(creator, "create")) throw new Forbidden("The key's creator's role may not change Metrics.");
  const unset = kind === "numbers" ? NOT_ON_ONE.filter((f) => p[f] !== undefined) : [];
  if (unset.length) throw new Refused(`${unset.join(", ")}: set in Ziffr only, no call changes this on a Metric that exists.`);
  // The single call's limits, checked before the preview: the bulk operation itself does not.
  const tooLarge = (v: unknown) => typeof v === "number" && !(Math.abs(v) <= SERIES_VALUE_MAX);
  if (kind === "targets" && (tooLarge(p.target_min) || tooLarge(p.target_max))) throw new Refused(`A target must be a number between -${SERIES_VALUE_MAX} and ${SERIES_VALUE_MAX}.`);
  if (kind === "allowed" && (p.allowed_min !== undefined || p.allowed_max !== undefined)) assertRangeOnForPeople();
  const target = kind === "workflow" ? workflowRef(p.workflow) : null;
  const slugs = slugList(p.metrics);
  const found = await idsFor(actor, slugs);
  const confirmed = Array.isArray(p.confirmed) ? p.confirmed.flatMap((s) => (typeof s === "string" && found.has(s) ? [found.get(s)!.id] : [])) : [];
  const changeInput = coreInput(kind, p, confirmed);
  const chosen = slugs.flatMap((s) => (found.has(s) ? [found.get(s)!] : []));
  // A key chooses a Workflow only as on one Metric: its creator's own, and never past an Approve or Tell step.
  const blocked = new Map<number, string>();
  const has = new Map<number, number | null>();
  if (kind === "workflow") {
    for (const m of chosen) {
      try {
        const { from: now } = await checkWorkflowChoice(actor, creator, m, target, opts);
        // Without a Workflow, totals waiting for their Due Date are published at once: not on a yes in chat.
        if (opts.noPeopleSteps && target === null && now !== null && (await hasRunningTotals(m.id))) throw new Refused("It has totals waiting for their Due Date, which would be published without a Workflow. Do it in Ziffr.");
        has.set(m.id, now);
      }
      catch (e) {
        if (!(e instanceof Refused || e instanceof WorkflowRefused || e instanceof Forbidden)) throw e;
        blocked.set(m.id, e.message);
      }
    }
  }
  // As on one Metric: a Target that decides which values are held back is not widened, removed or turned around.
  if (kind === "targets" || kind === "numbers") {
    for (const m of chosen) {
      const was = { min: m.target_min ?? null, max: m.target_max ?? null };
      const end = (v: unknown, old: number | null) => (v === undefined ? old : (v as number | null));
      const bounds = kind === "targets" ? [{ was, next: { min: end(p.target_min, was.min), max: end(p.target_max, was.max) } }] : [];
      const why = await targetLoosening(actor, m, { bounds, polarity: kind === "numbers" ? p.polarity : undefined }, opts);
      if (why) blocked.set(m.id, why);
    }
  }
  // An assistant (a yes in chat, MCP, or a key that is not a program's) leaves Hierarchy cells where they are.
  if (kind === "archive" && (opts.noPeopleSteps || opts.assistant || (actor.key && (await isAssistants(actor as KeyActor, opts))))) {
    for (const id of await cellsAmong(actor.workspaceId, chosen.map((m) => m.id))) blocked.set(id, ASSISTANT_ARCHIVES_NO_CELL);
  }
  const ids = chosen.filter((m) => !blocked.has(m.id)).map((m) => m.id);
  const from = { program: true } as const;
  // "What happens" first: it validates the input, and is the answer of a dry run.
  const plan: BulkPreviewRow[] = ids.length ? await previewChange(creator, kind, ids, changeInput, from) : [];
  const planned = new Map(plan.map((r) => [r.id, r]));
  for (const [id, reason] of blocked) planned.set(id, { id, name: null, outcome: "cannot", reason });
  const dryRun = p.dry_run === true;
  const done = dryRun || !ids.length ? null : await auditedAsActor(actor, async () => {
    const keyName = actor.key ? ((await db().from("access_keys").select("name").eq("id", actor.key.id).maybeSingle()).data?.name as string | undefined) : undefined;
    return withVersionNote(note ?? (keyName ? `Changed through the API (key “${keyName}”)` : "Changed through the API"), async () => {
      // A Workflow is written here, only while the Metric still has the one just checked.
      if (kind === "workflow") return assignWorkflow(creator, plan, target, has);
      const result = await applyChange(creator, kind, ids, changeInput, from);
      const fields = (AUDITED[kind] ?? []).filter((f) => p[f] !== undefined);
      const skippedIds = new Set(result.skipped.map((s) => s.id));
      if (actor.key) for (const r of plan) if (r.outcome === "change" && !skippedIds.has(r.id)) await auditDetailsChanged(creator, chosen.find((m) => m.id === r.id)!, fields);
      return result;
    });
  });
  const skipped = new Map((done?.skipped ?? []).map((s) => [s.id, s.reason]));
  const metrics: ApiMetricChange[] = slugs.map((slug) => {
    const m = found.get(slug);
    const row = m ? planned.get(m.id) : undefined;
    if (!m || !row) return { metric: slug, name: null, outcome: "cannot", reason: NOT_YOURS };
    const base = { metric: slug, name: m.name };
    if (done) {
      const reason = blocked.get(m.id) ?? skipped.get(m.id);
      if (reason !== undefined) return { ...base, outcome: "cannot", reason };
      return { ...base, outcome: row.outcome === "already" ? "already" : "change" };
    }
    return {
      ...base, outcome: row.outcome,
      ...(row.outcome === "cannot" ? { reason: row.reason } : {}),
      ...(row.ask && !confirmed.includes(m.id) ? { needs_confirmation: true } : {}),
      ...(row.note ? { note: row.note } : {}),
    };
  });
  const count = (o: ApiMetricChange["outcome"]) => metrics.filter((x) => x.outcome === o).length;
  return { dry_run: dryRun, changed: done ? done.changed : count("change"), already: done ? done.already : count("already"), cannot: count("cannot"), metrics, ...(done?.note ? { note: done.note } : {}) };
}
