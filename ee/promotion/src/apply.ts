// Promotion (GLOSSARY: Promotion; spec 0136, ticket #3659): applying what a preview showed. All or nothing: everything is
// checked and prepared first, then written in one transaction, which refuses when a row changed meanwhile. A new part
// belongs to the person or a chosen Member and has no Submitters, Approvers or Shares; an existing one changes only in
// the fields of its definition. Values, people and whatever sends stay as they are in each Workspace.
import { randomBytes, randomUUID } from "node:crypto";
import { Refused, type Actor } from "@ziffr/core/actor";
import { afterArchived, archivableMetric } from "@ziffr/core/archived-metrics";
import { TAGS_PER_WORKSPACE } from "@ziffr/core/tag-names";
import { personBlockedIn } from "@ziffr/core/user-block";
import { audit } from "@ziffr/core/audit-log";
import { db } from "@ziffr/core/db";
import { refuseInDemo } from "@ziffr/core/demo";
import { recomputeCalculatedMetric } from "@ziffr/core/calculated-values";
import { shareableBy } from "@ziffr/core/derived-metrics";
import { asFormulaInput, assertFormulaMayStayShared, offeredColumns, resolveOfferedInputs } from "@ziffr/core/derived-offered";
import { assertFeature } from "@ziffr/core/feature-access";
import { checkFormula, type FormulaInput } from "@ziffr/core/formula";
import { refreshMetricLimitsOfWorkspace } from "@ziffr/core/metric-limit-grants";
import { releaseRunningTotals, stopWaiting } from "@ziffr/core/lock-wait";
import { skipPassedAskingDay } from "@ziffr/core/scheduled-runs";
import { assertRetentionFits, defaultRetentionFor } from "@ziffr/core/retention-setting";
import { reserveIds, sealedPatch, sealRow } from "@ziffr/core/sealed-columns";
import { tagIndexes } from "@ziffr/core/tag-rows";
import { assertKeepsTotals } from "@ziffr/core/total-parts";
import { ensureBaseline, recordVersion } from "@ziffr/core/versions";
import { openWorkflowRow, sealedWorkflowConfig } from "@ziffr/core/workflow-rows";
import { cleanConfig, refuseUnseeingApprovers } from "@ziffr/core/workflows";
import { workspaceCipher } from "@ziffr/core/workspace-keys";
import { syncDefaultLimit } from "@ziffr/core/workspace-limits";
import { getMetrics } from "@ziffr/core/workspace-data";
import type { Metric, WorkflowConfig, WorkflowStep } from "@ziffr/core/types";
import { paced } from "./access";
import { assertRanges, RANGE_FIELDS } from "./breaking";
import { byId, idKey, type Part } from "./definitions";
import { hierarchyOps } from "./hierarchies";
import type { PartRef, PromotionKind } from "./kinds";
import { comparison, recordPromoted, type Comparison, type PreviewPart } from "./preview";
import { canonical, REF } from "./refs";
import { dashboardOps } from "./surfaces";
import { held, partKey, write, type Op, type RecordedPart } from "./write";

/** What a person chose on a preview. Parts are named by their ids in the source, archived ones by their ids in the target. */
export type ApplyInput = {
  targetWorkspaceId: string;
  /** The preview's token. */
  token: string;
  parts: PartRef[];
  /** Parts whose changes that can break numbers are confirmed. */
  acceptBreaking?: PartRef[];
  /** Parts "Changed in both" (or changed only here) for which the source's definition is taken. */
  takeSource?: PartRef[];
  /** Who owns a new part, by its id in the source: a Member of the target. The person where none is named. */
  owners?: Record<string, string>;
  /** Totals open to people who do not see every part, whose change their owner confirms. */
  /** Dashboards and Decks for which the person confirmed that who sees them will see more Metrics. */
  confirmReveal?: PartRef[];
  confirmOpen?: PartRef[];
  /** Parts "No longer in the source" to archive. */
  archive?: PartRef[];
};

/** What a Promotion did. */
export type Applied = {
  id: string;
  created: { kind: PromotionKind; targetId: string; name: string }[];
  updated: { kind: PromotionKind; targetId: string; name: string }[];
  archived: { kind: PromotionKind; targetId: string; name: string }[];
  /** What still needs a person. */
  todo: string[];
};

const KINDS: PromotionKind[] = ["metric", "tag", "hierarchy", "workflow", "dashboard"];
const LATER: Partial<Record<PromotionKind, string>> = { deck: "Decks", template: "Templates", theme: "Themes", view_design: "View Designs", analysis: "Saved analyses" };

const PLAIN = ["name", "description", "calculation_note", "unit", "unit_position", "format", "decimals", "period", "polarity", "submission_rule", "aggregation", "in_period_aggregation", "attainment_method", "target_min", "target_max", "allowed_min", "allowed_max", "kind", "scale", "accepts_future", "ask_note", "other_names", "sources"];
const CHANNELS: Record<string, [string, string]> = { slack: ["slack_installations", "Slack"], teams: ["teams_connections", "Teams"], whatsapp: ["whatsapp_connections", "WhatsApp"] };

/** A part that is written: from the source, onto the existing one where there is one. */
export type Writing = { ref: string; shown: PreviewPart; from: Part; onto: Part | undefined; take: Set<string>; id: string; owner: string };

/** What every step of preparing needs. */
export type Plan = {
  actor: Actor;
  target: Actor;
  c: Comparison;
  writing: Writing[];
  ops: Op[];
  todo: string[];
  /** The target's row id of a part, existing or about to be made. */
  idOf: (ref: string) => string | undefined;
  takes: (w: Writing, field: string) => boolean;
  /** References of the Totals whose open rule the person confirmed. */
  confirmedOpen: Set<string>;
  confirmedReveal: Set<string>;
};

const refsIn = (list: unknown, c: Comparison): Set<string> => {
  if (list === undefined || list === null) return new Set();
  if (!Array.isArray(list) || list.length > 5000) throw new Refused("Say which parts you mean.");
  const index = byId(c.source);
  return new Set(list.flatMap((t) => index.get(idKey((t as PartRef | null)?.kind, (t as PartRef | null)?.id))?.[0] ?? []));
};

/** The source parts to write, with the fields each takes; refuses what the preview did not offer. */
function chosenParts(c: Comparison, input: ApplyInput): Omit<Writing, "id" | "owner">[] {
  const accepted = refsIn(input.acceptBreaking, c);
  const fromSource = refsIn(input.takeSource, c);
  const index = byId(c.source);
  const out: Omit<Writing, "id" | "owner">[] = [];
  for (const shown of c.view.parts.filter((p) => p.selected)) {
    const [ref, from] = index.get(idKey(shown.kind, shown.sourceId))!;
    const onto = c.target.parts.get(ref);
    if (shown.status === "same") continue;
    if (shown.status === "refused") throw new Refused(`${shown.name}: ${shown.refusals[0]}`);
    const differs = c.differs.get(ref) ?? [];
    // Deletions do not travel: an entry that is only in the target stays.
    const take = new Set(onto ? differs.filter((d) => (d.defaultTake || fromSource.has(ref)) && (!d.key.includes("/") || d.key in from.fields)).map((d) => d.key) : Object.keys(from.fields));
    if (onto && !take.size) continue;
    if (!KINDS.includes(shown.kind)) throw new Refused(`${LATER[shown.kind]} cannot be promoted yet: untick ${shown.name}.`);
    // What the Metric's page refuses is judged on the fields actually taken.
    const risks = fromSource.has(ref) && shown.takingSource ? shown.takingSource : shown;
    if (risks.refusals.length) throw new Refused(`${shown.name}: ${risks.refusals[0]}`);
    const breaking = risks.breaking.filter((b) => !onto || take.has(b.field));
    if (breaking.length && !accepted.has(ref)) throw new Refused(`${shown.name}: ${breaking[0].sentence} Tick it to confirm.`);
    out.push({ ref, shown, from, onto, take });
  }
  return out;
}

/** The Members of the target who may own a new part. */
async function owners(actor: Actor, target: Actor, asked: unknown): Promise<(sourceId: string) => string> {
  const chosen = (typeof asked === "object" && asked !== null ? asked : {}) as Record<string, unknown>;
  const members = (await db().from("memberships").select("user_id, role").eq("workspace_id", target.workspaceId).throwOnError()).data ?? [];
  const may = new Set(members.filter((m) => m.role !== "guest").map((m) => m.user_id as string));
  for (const person of new Set([actor.personId, ...Object.values(chosen)])) {
    if (typeof person === "string" && may.has(person) && await personBlockedIn(person, target.workspaceId)) may.delete(person);
  }
  return (sourceId) => {
    const owner = chosen[sourceId] ?? actor.personId;
    if (typeof owner !== "string" || !may.has(owner)) throw new Refused("Only a Member of this Workspace can own a new part.");
    return owner;
  };
}

async function tagOps(plan: Plan): Promise<void> {
  const ws = plan.target.workspaceId;
  const cipher = await workspaceCipher(ws);
  const tags = plan.writing.filter((x) => x.shown.kind === "tag");
  if (!tags.length) return;
  const stored = (await db().from("tags").select("id, name_index").eq("workspace_id", ws).throwOnError()).data ?? [];
  let count = stored.length;
  for (const w of tags) {
    const name = String(w.from.fields.name);
    const indexes = tagIndexes(cipher, name);
    const name_index = indexes.current;
    const part = partKey("tag", w.from.lineage);
    const holder = stored.find((t) => String(t.id) !== w.id && indexes.all.includes(t.name_index as string));
    // As adding the word to a Metric does: the Tag that has this name is used. A refusal would tell of one not seen.
    if (holder) {
      if (!w.onto) w.id = String(holder.id);
      continue;
    }
    if (!w.onto) {
      if (++count > TAGS_PER_WORKSPACE) throw new Refused(`This Workspace can have ${TAGS_PER_WORKSPACE} Tags, so nothing was promoted. Merge or delete Tags that are not needed.`);
      const row = await sealRow("tags", ws, { id: w.id, name });
      plan.ops.push({ part, table: "tags", op: "insert", values: { ...row, name_index, lineage_id: w.from.lineage, created_by: plan.actor.personId } });
    } else {
      const was = (await db().from("tags").select("name, name_index").eq("workspace_id", ws).eq("id", w.id).single().throwOnError()).data!;
      plan.ops.push({ part, table: "tags", op: "update", key: { id: w.id }, values: { ...(await sealedPatch("tags", ws, w.id as unknown as number, { name })), name_index }, expect: was });
    }
  }
}

type Step = Record<string, unknown>;
const PEOPLE = ["approvers", "standIns", "people", "groups", "webhooks", "assignee", "standIn", "readGroup", "addedOn", "id"];
const wordsOf = (step: Step) => canonical(Object.fromEntries(Object.entries(step).filter(([k]) => !PEOPLE.includes(k) && k !== "restricted")));

/** The target's step each source step is: the same id, else the same definition, else the only one of its type on both
 * sides. Never by place, which would hand one item's people and reading Group to another. */
function sameSteps(source: Step[], ids: (string | undefined)[], stored: Step[]): (Step | undefined)[] {
  const found: (Step | undefined)[] = source.map((_, i) => (ids[i] ? stored.find((s) => s.id === ids[i]) : undefined));
  const free = (s: Step) => !found.includes(s);
  source.forEach((step, i) => { found[i] ??= stored.find((s) => free(s) && s.type === step.type && (s.type === "checklist" ? s.text === step.text : wordsOf(s) === wordsOf(step))); });
  source.forEach((step, i) => {
    if (found[i] || step.type === "checklist") return;
    const there = stored.filter((s) => s.type === step.type);
    if (there.length === 1 && source.filter((s) => s.type === step.type).length === 1 && free(there[0])) found[i] = there[0];
  });
  return found;
}

/** A Workflow's steps with the people each Workspace names: those of the target's same step stay. An item only a Group
 * may read is written only onto one that has a reading Group here, so its words are never opened to more people. */
function withPeopleOf(name: string, steps: Step[], ids: (string | undefined)[], stored: WorkflowStep[], dashboard: (ref: string) => number, groups: Set<number>): WorkflowStep[] {
  const same = sameSteps(steps, ids, stored as unknown as Step[]);
  return steps.map(({ restricted, ...step }, i) => {
    const was = same[i];
    if (restricted && !(was?.readGroup && groups.has(Number(was.readGroup)))) throw new Refused(`${name} has a Checklist Item that only a Group may read. Make that item here with its Group first, then promote.`);
    const kept = Object.fromEntries(PEOPLE.flatMap((k) => (was && was[k] !== undefined ? [[k, was[k]]] : [])));
    const to = typeof step.dashboardId === "string" ? { dashboardId: dashboard(step.dashboardId) } : {};
    // A new step keeps the source's id, so the next Promotion finds it.
    return { ...step, ...to, ...(ids[i] ? { id: ids[i] } : {}), ...kept } as unknown as WorkflowStep;
  });
}

async function workflowOps(plan: Plan): Promise<void> {
  const groups = new Set(((await db().from("groups").select("id").eq("workspace_id", plan.target.workspaceId).throwOnError()).data ?? []).map((g) => Number(g.id)));
  const ws = plan.target.workspaceId;
  for (const w of plan.writing.filter((x) => x.shown.kind === "workflow")) {
    const id = Number(w.id);
    const raw = w.onto ? (await db().from("workflows").select("id, name, config, updated_at, owner_id").eq("id", id).eq("workspace_id", ws).single().throwOnError()).data! : null;
    const row = raw ? await openWorkflowRow(ws, { ...raw }) : null;
    const stored = (row?.config ?? null) as WorkflowConfig | null;
    const fields = Object.fromEntries(Object.entries(w.from.fields).filter(([k]) => k !== "name" && (!w.onto || w.take.has(k))));
    const { steps, ...rest } = fields as { steps?: Record<string, unknown>[] } & Record<string, unknown>;
    const next = { ...(stored ?? {}), ...rest } as unknown as WorkflowConfig;
    for (const [k, v] of Object.entries(rest)) if (v === null) delete (next as unknown as Record<string, unknown>)[k];
    if (steps) next.steps = withPeopleOf(String(w.from.fields.name), steps, w.from.stepIds ?? [], stored?.steps ?? [], (ref) => Number(plan.idOf(ref) ?? 0), groups);
    next.steps ??= [];
    const config = await cleanConfig(plan.target, next, stored, true, w.onto ? id : null);
    const name = !w.onto || w.take.has("name") ? String(w.from.fields.name).slice(0, 80) : String(row!.name);
    const values = { name, config: await sealedWorkflowConfig(ws, id, config), updated_at: new Date().toISOString() };
    const part = partKey("workflow", w.from.lineage);
    if (!w.onto) {
      plan.ops.push({ part, table: "workflows", op: "insert", values: { ...values, id, lineage_id: w.from.lineage, owner_id: w.owner } });
      if (config.steps.some((s) => s.type === "approve" || s.type === "tell" || s.type === "checklist")) plan.todo.push(`Name the people in the Workflow ${name}: who approves, is told or does a Checklist Item.`);
    } else {
      const metrics = (await db().from("metrics").select("id").eq("workspace_id", ws).eq("workflow_id", id).throwOnError()).data ?? [];
      await refuseUnseeingApprovers(ws, metrics.map((m) => Number(m.id)), config);
      await ensureBaseline("workflow", id, plan.actor.personId);
      plan.ops.push({ part, table: "workflows", op: "update", key: { id }, values, expect: held(raw!, ["updated_at", "owner_id"]) });
    }
  }
}

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** A slug for each new Metric that no Metric of the target has. */
function newSlugs(metrics: Writing[], existing: Metric[]): Map<string, string> {
  const taken = new Set(existing.map((m) => m.slug));
  return new Map(metrics.filter((w) => !w.onto).map((w) => {
    let slug = slugify(String(w.from.fields.name)) || "metric";
    if (slug === "new" || slug === "offered") slug = `${slug}-metric`;
    while (taken.has(slug)) slug = `${slug}-${randomBytes(2).toString("hex")}`;
    taken.add(slug);
    return [w.ref, slug];
  }));
}

/** The target ids of the Hierarchy cells a formula or a Total may read. */
async function cellIds(ws: string): Promise<Map<string, string>> {
  const [cells, items, numbers] = await Promise.all([
    db().from("metrics").select("id, hierarchy_item_id, hierarchy_number_id").eq("workspace_id", ws).eq("hierarchy_cell", true).limit(10000).throwOnError(),
    db().from("hierarchy_items").select("id, lineage_id").eq("workspace_id", ws).limit(10000).throwOnError(),
    db().from("hierarchy_numbers").select("id, lineage_id").eq("workspace_id", ws).limit(10000).throwOnError(),
  ]);
  const item = new Map((items.data ?? []).map((i) => [String(i.id), i.lineage_id]));
  const number = new Map((numbers.data ?? []).map((n) => [String(n.id), n.lineage_id]));
  return new Map((cells.data ?? []).map((m) => [`${REF}cell:${item.get(String(m.hierarchy_item_id))}:${number.get(String(m.hierarchy_number_id))}`, String(m.id)]));
}

type Sources = { kept: string[]; off: string[] };

/** The sources a Metric keeps: a Slack, Teams or WhatsApp source stays off where the target has no such Connection. */
async function sourceRule(ws: string): Promise<(wanted: string[], had: string[]) => Sources> {
  const connected = new Set<string>();
  for (const [source, [table]] of Object.entries(CHANNELS)) {
    if ((await db().from(table).select("workspace_id").eq("workspace_id", ws).limit(1).throwOnError()).data?.length) connected.add(source);
  }
  return (wanted, had) => {
    const off = wanted.filter((s) => s in CHANNELS && !connected.has(s) && !had.includes(s));
    return { kept: wanted.filter((s) => !off.includes(s)), off: off.map((s) => CHANNELS[s][1]) };
  };
}

type TotalPart = { metric: string; first: string; last: string | null };

async function metricOps(plan: Plan): Promise<void> {
  const ws = plan.target.workspaceId;
  const list = plan.writing.filter((x) => x.shown.kind === "metric");
  if (!list.length) return;
  await syncDefaultLimit();
  await refreshMetricLimitsOfWorkspace(ws);
  // The stored rows, read before anything is decided: the loaders leave columns out, and each write holds to these.
  const stored = new Map(((await db().from("metrics").select("*").eq("workspace_id", ws).in("id", list.filter((w) => w.onto).map((w) => Number(w.id))).throwOnError()).data ?? []).map((r) => [String(r.id), r as Record<string, unknown>]));
  const RULES = ["owner_id", "formula", "offered_inputs", "total_targets", "total_opened_at"];
  const all = await getMetrics(ws);
  const slugs = newSlugs(list, all);
  const cells = await cellIds(ws);
  const sources = await sourceRule(ws);
  const planned = new Map(list.filter((w) => !w.onto).map((w) => [w.id, w]));
  const idOf = (ref: string) => plan.idOf(ref) ?? cells.get(ref);
  const slugOf = (ref: string): string => {
    if (ref.startsWith(`${REF}offered:`)) return ref.slice(REF.length);
    const id = idOf(ref);
    const slug = all.find((m) => String(m.id) === id)?.slug ?? (id && planned.has(id) ? slugs.get(planned.get(id)!.ref) : undefined);
    if (!slug) throw new Refused("A formula reads a Metric that is not in this Workspace. Tick it too.");
    return slug;
  };

  /** Every Metric a calculation reads must be one the person and its owner may share. */
  const mayShare = new Map<string, Set<number>>();
  const sharedBy = async (person: string) => mayShare.get(person) ?? mayShare.set(person, await shareableBy(ws, person, all)).get(person)!;
  const assertMayRead = async (ref: string, owner: string) => {
    if (ref.startsWith(`${REF}offered:`)) return;
    const id = idOf(ref);
    const mine = id ? planned.get(id) : undefined;
    const ok = mine ? mine.owner === owner : (await sharedBy(plan.actor.personId)).has(Number(id)) && (await sharedBy(owner)).has(Number(id));
    if (!ok) throw new Refused("A calculated Metric or Total reads only Metrics its owner may share: give them the same owner.");
  };

  for (const w of list) {
    const f = w.from.fields;
    const part = partKey("metric", w.from.lineage);
    const old = w.onto ? all.find((m) => String(m.id) === w.id)! : undefined;
    const raw = stored.get(w.id);
    const owner = old?.owner_id ?? w.owner;
    const name = String(f.name);
    // A Total's formula only names its parts: it is stored as the mark, and its list says what it adds up.
    const total = Boolean(f.total_targets);
    const values: Record<string, unknown> = Object.fromEntries(PLAIN.filter((k) => plan.takes(w, k)).map((k) => [k, f[k] ?? null]));
    if (values.sources) {
      const { kept, off } = sources(values.sources as string[], old?.sources ?? []);
      values.sources = kept;
      for (const channel of off) plan.todo.push(`Connect ${channel} for ${name}: its ${channel} source is off.`);
    }
    if (!w.onto && f.kind === "rating") await assertFeature(plan.target, "goals_ratings");

    if (total) {
      if (!old) Object.assign(values, { formula: "{-}", inputs_checked: true, sources: [] });
    } else if (plan.takes(w, "formula")) {
      const written = f.formula as string | null;
      if (old && Boolean(old.formula) !== Boolean(written)) throw new Refused(`${name}: a Metric does not become calculated, or stop being so, by a Promotion.`);
      if (written) {
        const read = [...written.matchAll(/\{([^{}]+)\}/g)].map((m) => m[1].trim());
        const text = read.reduce((t, ref) => t.replaceAll(`{${ref}}`, `{${slugOf(ref)}}`), written);
        for (const ref of read) await assertMayRead(ref, owner);
        const offered = await resolveOfferedInputs(plan.target, text, old?.id);
        if (old && offered.length) await assertFormulaMayStayShared(ws, old.id, offered);
        const period = String(f.period) as Metric["period"];
        const inputs = read.map((ref) => {
          const id = idOf(ref);
          const mine = id ? planned.get(id) : undefined;
          const found = mine ? { ...(mine.from.fields as object), id: Number(mine.id), slug: slugs.get(mine.ref)!, formula: mine.from.fields.formula } : all.find((m) => String(m.id) === id);
          return found as unknown as FormulaInput | undefined;
        }).filter((x): x is FormulaInput => Boolean(x));
        if (inputs.some((i) => (i as unknown as { kind?: string }).kind === "rating")) throw new Refused(`${name}: a formula does not calculate with a Rating.`);
        const why = checkFormula(text, [...inputs, ...offered.map(asFormulaInput)], { slug: old?.slug ?? slugs.get(w.ref)!, period });
        if (why) throw new Refused(`${name}: ${why}`);
        Object.assign(values, { formula: text, inputs_checked: true });
        // The column is an empty list on every other Metric, which must not set the flag.
        if (offered.length || (raw?.offered_inputs as unknown[] | undefined)?.length) {
          // The entries of earlier Offers stay: they keep the audience of the values already built from them.
          const before = (raw?.offered_inputs ?? []) as { offer?: string }[];
          const columns = offeredColumns(offered);
          Object.assign(values, { uses_offered_inputs: true, offered_inputs: [...before, ...columns.offered_inputs.filter((e) => !before.some((b) => b.offer === e.offer))] });
        }
        if (!old) values.sources = [];
      } else if (old) values.formula = null;
    }

    if (plan.takes(w, "workflow")) {
      const ref = f.workflow as string | null | undefined;
      const workflow = ref ? Number(idOf(ref)) || null : null;
      if (ref && !workflow) throw new Refused(`${name} takes a Workflow that is not in this Workspace. Tick it too.`);
      if (old && (old.owner_id !== plan.actor.personId || old.formula)) throw new Refused(`${name}: only the Metric's owner changes its Workflow.`);
      values.workflow_id = workflow;
    }
    if (plan.takes(w, "total_targets")) values.total_targets = f.total_targets ?? null;

    if (!old) {
      const retention = await defaultRetentionFor(ws, owner, { period: f.period as Metric["period"], aggregation: f.aggregation as Metric["aggregation"], kind: f.kind as string });
      const sealed = await sealRow("metrics", ws, { ...values, id: Number(w.id) });
      plan.ops.push({ part, table: "metrics", op: "insert", values: { ...sealed, id: Number(w.id), lineage_id: w.from.lineage, slug: slugs.get(w.ref)!, owner_id: owner, retention_pending: retention } });
      if (!f.formula && !f.total_parts) plan.todo.push(`Name who submits ${name}.`);
    } else {
      if ("period" in values && values.period !== old.period) {
        const { count } = await db().from("observations").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("metric_id", old.id).throwOnError();
        if (count) throw new Refused(`${name} has values, so its period stays.`);
      }
      if ("period" in values || "aggregation" in values) assertRetentionFits(old, { period: (values.period ?? old.period) as Metric["period"], aggregation: (values.aggregation ?? old.aggregation) as Metric["aggregation"] });
      if (!w.take.has("total_parts")) await assertKeepsTotals(ws, old as unknown as Record<string, unknown>, values);
      if (RANGE_FIELDS.some((k) => k in values)) await assertRanges(ws, { ...old, ...values } as never);
      await ensureBaseline("metric", old.id, plan.actor.personId);
      // As on a Total's own page: once open, only its owner changes it, and confirms that.
      const changesList = w.take.has("total_parts") || w.take.has("total_targets");
      if (changesList && raw!.total_opened_at) {
        if (raw!.owner_id !== plan.actor.personId) throw new Refused(`${w.shown.name} is open to people who do not see every Metric it adds up, so only its owner changes what it adds up.`);
        if (!plan.confirmedOpen.has(w.ref)) throw new Refused(`${w.shown.name} is open: confirm that people who do not see every part will see the change.`);
      }
      const patch = Object.keys(values).length ? await sealedPatch("metrics", ws, old.id, values) : null;
      if (patch) plan.ops.push({ part, table: "metrics", op: "update", key: { id: old.id }, values: patch, expect: held(raw!, [...Object.keys(patch), ...RULES]) });
      // Under the row lock too, also where only its lists change.
      else plan.ops.push({ part, table: "metrics", op: "check", key: { id: old.id }, expect: held(raw!, RULES) });
    }

    if (plan.takes(w, "tags")) {
      const wanted = ((f.tags as string[] | null) ?? []).map((ref) => {
        const id = idOf(ref);
        if (!id) throw new Refused(`${name} carries a Tag that is not in this Workspace. Tick it too.`);
        return id;
      });
      const had = old ? ((await db().from("metric_tags").select("tag_id").eq("workspace_id", ws).eq("metric_id", old.id).throwOnError()).data ?? []).map((r) => String(r.tag_id)) : [];
      for (const tag of wanted.filter((t) => !had.includes(t))) plan.ops.push({ part, table: "metric_tags", op: "insert", values: { metric_id: Number(w.id), tag_id: tag } });
      for (const tag of had.filter((t) => !wanted.includes(t))) plan.ops.push({ part, table: "metric_tags", op: "delete", key: { metric_id: w.id, tag_id: tag }, expect: { tag_id: Number.isNaN(Number(tag)) ? tag : Number(tag) } });
    }
  }

  // Totals' lists after every Metric row, so a Metric made here can be added up.
  for (const w of list.filter((x) => plan.takes(x, "total_parts"))) {
    const part = partKey("metric", w.from.lineage);
    const old = w.onto ? all.find((m) => String(m.id) === w.id) : undefined;
    const owner = old?.owner_id ?? w.owner;
    const wanted = new Map<string, TotalPart>();
    for (const p of (w.from.fields.total_parts as TotalPart[] | null) ?? []) {
      await assertMayRead(p.metric, owner);
      const id = idOf(p.metric);
      if (!id) throw new Refused(`${w.shown.name} adds up a Metric that is not in this Workspace. Tick it too.`);
      wanted.set(id, p);
    }
    const had = old ? ((await db().from("total_parts").select("part_id, first_period, last_period").eq("workspace_id", ws).eq("total_id", old.id).throwOnError()).data ?? []) : [];
    for (const h of had) {
      const next = wanted.get(String(h.part_id));
      const key = { total_id: w.id, part_id: String(h.part_id) };
      const expect = { first_period: h.first_period, last_period: h.last_period };
      if (!next) plan.ops.push({ part, table: "total_parts", op: "delete", key, expect });
      else if (canonical([next.first, next.last]) !== canonical([h.first_period, h.last_period])) plan.ops.push({ part, table: "total_parts", op: "update", key, values: { first_period: next.first, last_period: next.last }, expect });
    }
    for (const [id, p] of wanted) {
      if (!had.some((h) => String(h.part_id) === id)) plan.ops.push({ part, table: "total_parts", op: "insert", values: { total_id: Number(w.id), part_id: Number(id), first_period: p.first, last_period: p.last } });
    }
  }
}

/** Gives each part to be written its id in the target. */
async function withIds(actor: Actor, c: Comparison, parts: Omit<Writing, "id" | "owner">[], ownerOf: (sourceId: string) => string): Promise<Writing[]> {
  const fresh = parts.filter((p) => !p.onto && p.shown.kind === "metric").length;
  const metricIds = fresh ? await reserveIds("metrics", fresh) : [];
  const boards = parts.filter((p) => !p.onto && p.shown.kind === "dashboard").length;
  const dashboardIds = boards ? await reserveIds("dashboards", boards) : [];
  const out: Writing[] = [];
  for (const p of parts) {
    let id = p.onto?.id;
    if (!id && p.shown.kind === "metric") id = String(metricIds.shift());
    else if (!id && p.shown.kind === "dashboard") id = String(dashboardIds.shift());
    else if (!id && p.shown.kind === "workflow") id = String((await db().rpc("promotion_workflow_id").throwOnError()).data);
    out.push({ ...p, id: id ?? randomUUID(), owner: p.onto ? actor.personId : ownerOf(p.shown.sourceId) });
  }
  return out;
}

/** What follows the write and is not part of it: histories, the Audit Log, waiting periods and calculated values. */
async function after(plan: Plan, from: string): Promise<void> {
  const ws = plan.target.workspaceId;
  const message = `Promoted from ${from}`;
  for (const w of plan.writing) {
    const id = Number(w.id);
    if (w.shown.kind === "metric") {
      if (w.onto && w.take.has("workflow")) {
        await stopWaiting([id]);
        if (!w.from.fields.workflow) await releaseRunningTotals([id]);
      }
      await recordVersion("metric", id, plan.actor.personId, { message, always: true });
      await audit(plan.target, { kind: w.onto ? "metric.details_changed" : "metric.created", object: { type: "metric", id, name: w.shown.name }, details: { fields: ["promotion"] } });
      if (w.from.fields.formula && plan.takes(w, "formula")) await recomputeCalculatedMetric(id);
    } else if (w.shown.kind === "dashboard") {
      await recordVersion("dashboard", id, plan.actor.personId, { message });
      if (!w.onto) await audit(plan.target, { kind: "dashboard.created", object: { type: "dashboard", id, name: w.shown.name }, details: {} });
    } else if (w.shown.kind === "workflow") {
      const row = await openWorkflowRow(ws, (await db().from("workflows").select("id, config").eq("id", id).eq("workspace_id", ws).single().throwOnError()).data);
      const asking = (row?.config as WorkflowConfig | undefined)?.asking;
      // A new or changed Asking Schedule never runs for a day that has begun (spec 0035).
      if (asking && (!w.onto || w.take.has("asking"))) await skipPassedAskingDay(ws, id, asking);
      await recordVersion("workflow", id, plan.actor.personId, { message });
    }
  }
}

/** Promotes the chosen parts of the actor's Workspace into the target, all or nothing. */
export async function applyPromotion(actor: Actor, input: ApplyInput): Promise<Applied> {
  refuseInDemo(actor);
  if (!Array.isArray(input?.parts) || typeof input.token !== "string") throw new Refused("Say which parts to promote.");
  return paced(actor, async () => {
    const c = await comparison(actor, { targetWorkspaceId: input.targetWorkspaceId, parts: input.parts });
    if (c.view.token !== input.token) throw new Refused("Something changed in one of the two Workspaces since the preview. Look again.");
    const chosen = chosenParts(c, input);
    const offered = new Set((Array.isArray(input.archive) ? input.archive : []).map((a) => idKey(a?.kind, a?.id)));
    const archive = c.view.noLongerInSource.filter((p) => offered.has(idKey(p.kind, p.targetId)));
    if (archive.length !== offered.size || archive.some((p) => p.kind !== "metric")) throw new Refused("Only a Metric that is no longer in the source can be archived.");
    const archiving: { id: number; name: string; archived_at: string | null }[] = [];
    for (const p of archive) archiving.push(await archivableMetric(c.ends.target, Number(p.targetId)));

    const writing = await withIds(actor, c, chosen, await owners(actor, c.ends.target, input.owners));
    const plan: Plan = {
      actor, target: c.ends.target, c, writing, ops: [], todo: [],
      idOf: (ref) => c.target.parts.get(ref)?.id ?? writing.find((w) => w.ref === ref)?.id,
      confirmedOpen: refsIn(input.confirmOpen, c), confirmedReveal: refsIn(input.confirmReveal, c), takes: (w, field) => (w.onto ? w.take.has(field) : w.from.fields[field] !== undefined),
    };
    if (!writing.length && !archive.length) throw new Refused("There is nothing to promote.");
    // In this order: what a later row points at is there first.
    await tagOps(plan);
    await workflowOps(plan);
    const hierarchies = await hierarchyOps(plan);
    await metricOps(plan);
    await dashboardOps(plan, await cellIds(plan.target.workspaceId));

    // Preparing takes a moment: a change made meanwhile must not be written over.
    if ((await comparison(actor, { targetWorkspaceId: input.targetWorkspaceId, parts: input.parts })).view.token !== input.token) throw new Refused("Something changed in one of the two Workspaces since the preview. Look again.");

    const parts: RecordedPart[] = [
      ...writing.map((w) => ({ kind: w.shown.kind, lineage: w.from.lineage, action: w.onto ? "updated" as const : "created" as const })),
      ...archive.map((p) => ({ kind: p.kind, lineage: [...c.target.parts.values()].find((t) => t.kind === p.kind && t.id === p.targetId)!.lineage, action: "archived" as const })),
    ];
    // Archived in the same write, so a Promotion is all or nothing.
    const archived = archiving.filter((m) => !m.archived_at);
    for (const [i, p] of archive.entries()) {
      if (archiving[i].archived_at) continue;
      plan.ops.push({ part: partKey("metric", parts[writing.length + i].lineage), table: "metrics", op: "update", key: { id: Number(p.targetId) }, values: { archived_at: new Date().toISOString(), archived_by: actor.personId }, expect: { archived_at: null } });
    }
    await stopWaiting(archived.map((m) => m.id));
    const { id } = await write(plan.target.workspaceId, plan.ops, { source: actor.workspaceId, by: actor.personId, parts });

    await recordPromoted(actor, { targetWorkspaceId: input.targetWorkspaceId, parts: writing.map((w) => ({ kind: w.shown.kind, id: w.shown.sourceId })) });
    await after(plan, c.ends.names.source);
    await hierarchies.after();
    for (const m of archived) await afterArchived(c.ends.target, m);
    const details = { parts: parts.length, from: c.ends.names.source, to: c.ends.names.target };
    await audit(c.ends.source, { kind: "promotion.applied", object: { type: "workspace", id: actor.workspaceId, name: c.ends.names.source }, details });
    await audit(c.ends.target, { kind: "promotion.applied", object: { type: "workspace", id: plan.target.workspaceId, name: c.ends.names.target }, details });

    const said = (w: Writing) => ({ kind: w.shown.kind, targetId: w.id, name: w.shown.name });
    return {
      id,
      created: writing.filter((w) => !w.onto).map(said),
      updated: writing.filter((w) => w.onto).map(said),
      archived: archive,
      todo: [...new Set([...plan.todo, ...// A Metric that was there keeps its sources unless they were taken, and then the line to connect one says so.
      writing.flatMap((w) => (w.shown.targetId ? w.shown.warnings.filter((line) => !line.includes(" stays off: ")) : w.shown.warnings))])],
    };
  });
}
