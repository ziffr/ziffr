// Changing many Metrics at once for a program (GLOSSARY: Metric, Access Key; spec 0138, "Elsewhere"): one call takes Metric
// slugs and one kind of change and answers per Metric. Security: each kind needs the scope its single-Metric call needs, and
// the change runs as the key's creator through the same bulk and single operations as in the app, which decide again who
// may. A Metric the creator does not see is answered without a name. Handing over, hiding in lists and Retention are never
// made by a program, a Guest's key changes nothing, and there is no Undo call: send the opposite change.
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
  mode?: "add" | "remove";
  names?: string[];
  person?: string;
  group?: number;
  role?: "viewer" | "editor";
  ask_now?: boolean;
  workflow?: number | null;
  period?: string;
  unit?: string;
  unit_position?: string;
  format?: string;
  decimals?: number;
  polarity?: string;
  aggregation?: string;
  target_min?: number | null;
  target_max?: number | null;
  allowed_min?: number | null;
  allowed_max?: number | null;
  submission_rule?: string;
  ask_for_note?: string;
  accepts_future_periods?: boolean;
};

/** One Metric of the answer. `outcome` "change" means changed (or, in a dry run, would change). */
export type ApiMetricChange = {
  metric: string;
  /** Null when the key's creator does not see it, or it does not exist. */
  name: string | null;
  outcome: "change" | "already" | "cannot";
  reason?: string;
  /** Dry run: this one has values, so it changes only when its slug is in `confirmed`. */
  needs_confirmation?: boolean;
  note?: string;
};

/** What the call answers. */
export type ApiMetricChanges = { dry_run: boolean; changed: number; already: number; cannot: number; metrics: ApiMetricChange[]; note?: string };

const NOT_YOURS = "Not found, or you may not change it.";

const given = (from: Record<string, unknown>, pairs: [string, string][]): Record<string, unknown> =>
  Object.fromEntries(pairs.filter(([api]) => from[api] !== undefined).map(([api, core]) => [core, from[api]]));
const same = (names: string[]): [string, string][] => names.map((n) => [n, n]);

/** The bulk operation's own input for a program's fields. */
function coreInput(kind: ProgramChangeKind, p: Record<string, unknown>, confirmed: number[]): unknown {
  switch (kind) {
    case "tags": return { mode: p.mode, names: p.names };
    case "archive":
    case "restore": return null;
    case "submitters": return { mode: p.mode, person: p.person, askNow: p.ask_now === true };
    case "access": return { mode: p.mode, person: p.person, group: p.group, role: p.role ?? "viewer" };
    case "workflow": return { workflowId: p.workflow };
    case "period": return { period: p.period };
    case "collecting": return given(p, [["submission_rule", "submissionRule"], ["ask_for_note", "askNote"], ["accepts_future_periods", "acceptsFuture"]]);
    case "numbers": return { patch: given(p, [["unit", "unit"], ["unit_position", "unitPosition"], ["format", "format"], ["decimals", "decimals"], ["polarity", "polarity"], ["aggregation", "aggregation"]]), confirmed };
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
async function idsFor(actor: KeyActor | Actor, slugs: string[]): Promise<Map<string, { id: number; name: string }>> {
  const metrics = await getMetrics(actor.workspaceId);
  const visible = await visibleToPrograms(actor.workspaceId, actor.personId, metrics);
  const wanted = new Set(slugs);
  return new Map(metrics.filter((m) => wanted.has(m.slug) && visible.has(m.id)).map((m) => [m.slug, { id: m.id, name: m.name }]));
}

/** Changes many Metrics the same way for a key, or with `dry_run` says what would happen (the app's "What happens"). */
export async function changeMetricsWithKey(actor: Actor | KeyActor, input: MetricChangesInput): Promise<ApiMetricChanges> {
  const p = (input ?? {}) as unknown as Record<string, unknown>;
  const kind = kindFor(p.change);
  assertScope(actor, PROGRAM_CHANGE_SCOPES[kind]);
  const creator: Actor = creatorOf(actor);
  if (!can(creator, "create")) throw new Forbidden("The key's creator's role may not change Metrics.");
  const slugs = slugList(p.metrics);
  const found = await idsFor(actor, slugs);
  const confirmed = Array.isArray(p.confirmed) ? p.confirmed.flatMap((s) => (typeof s === "string" && found.has(s) ? [found.get(s)!.id] : [])) : [];
  const changeInput = coreInput(kind, p, confirmed);
  const ids = slugs.flatMap((s) => (found.has(s) ? [found.get(s)!.id] : []));
  const from = { program: true } as const;
  // "What happens" first: it validates the input, and is the answer of a dry run.
  const plan: BulkPreviewRow[] = ids.length ? await previewChange(creator, kind, ids, changeInput, from) : [];
  const planned = new Map(plan.map((r) => [r.id, r]));
  const dryRun = p.dry_run === true;
  const done = dryRun || !ids.length ? null : await auditedAsActor(actor, async () => {
    const keyName = actor.key ? ((await db().from("access_keys").select("name").eq("id", actor.key.id).maybeSingle()).data?.name as string | undefined) : undefined;
    return withVersionNote(keyName ? `Changed through the API (key “${keyName}”)` : "Changed through the API", () => applyChange(creator, kind, ids, changeInput, from));
  });
  const skipped = new Map((done?.skipped ?? []).map((s) => [s.id, s.reason]));
  const metrics: ApiMetricChange[] = slugs.map((slug) => {
    const m = found.get(slug);
    const row = m ? planned.get(m.id) : undefined;
    if (!m || !row) return { metric: slug, name: null, outcome: "cannot", reason: NOT_YOURS };
    const base = { metric: slug, name: m.name };
    if (done) {
      const reason = skipped.get(m.id);
      if (reason !== undefined) return { ...base, outcome: "cannot", reason };
      return { ...base, outcome: row.outcome === "already" ? "already" : "change" };
    }
    return {
      ...base, outcome: row.outcome,
      ...(row.outcome === "cannot" ? { reason: row.reason } : {}),
      ...(row.ask ? { needs_confirmation: true } : {}),
      ...(row.note ? { note: row.note } : {}),
    };
  });
  const count = (o: ApiMetricChange["outcome"]) => metrics.filter((x) => x.outcome === o).length;
  return { dry_run: dryRun, changed: done ? done.changed : count("change"), already: done ? done.already : count("already"), cannot: count("cannot"), metrics, ...(done?.note ? { note: done.note } : {}) };
}
