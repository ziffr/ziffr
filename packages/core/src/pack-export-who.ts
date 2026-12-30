// "Who does what" in Export as Pack (spec 0058; GLOSSARY: Position, Submitter, Stand-in, Approver, Share). The people
// and Groups of this Workspace never go into a Pack: each distinct set of places one of them holds is one line, the
// person types a Position name for it (or leaves it open), and only that name is written.
// Security: names are returned for the screen of the exporting person only. A line's id is a digest of its places, so
// no person's or Group's id goes to the browser; the file holds Position names and places, nothing else.
import { createHash } from "node:crypto";
import { PACK_POSITION_LIMITS } from "@ziffr/pack";
import { PACK_FORMAT_2, type Pack } from "./pack";
import { db } from "./db";
import { openNames } from "./sealed-columns";
import { getGroups } from "./access";
import { plain } from "./theme-file";
import type { LiveStep } from "./pack-export-live";
import type { Metric } from "./types";

/** A Position name as typed, for one line. */
export type ExportPosition = { line: string; name: string };
/** A line of "Who does what": who holds these places (names, for the screen only) and what the places are. */
export type WhoLine = { id: string; holders: string[]; places: string[] };
/** Lines of the picked things, and the Position names of installed Packs they came from, to offer again. */
export type WhoDoesWhat = { lines: WhoLine[]; offered: string[] };

/** What a place is, on the thing it is on: `ref` is the picked thing (“metric:12”, “workflow:-3”), `step` and `n` a place
 * in a Workflow's steps. */
type Place = { kind: "submit" | "standIn" | "viewer" | "editor" | "approve" | "told" | "tick" | "tickStandIn" | "snapshot"; ref: string; step?: number; n?: number; words: string };
const ONE_PERSON: ReadonlySet<Place["kind"]> = new Set(["standIn", "approve", "tick", "tickStandIn"]);
const idOf = (p: Place) => `${p.kind}|${p.ref}|${p.step ?? ""}|${p.n ?? ""}`;

/** The picked things whose places are gathered. */
export type WhoPicked = {
  /** Metrics in the file, by “metric:12”. */
  metrics: ReadonlyMap<string, Metric>;
  /** Live dashboards in the file, by “dashboard:-4”. */
  dashboards: { ref: string; id: number; name: string }[];
  /** Live Workflows in the file, by “workflow:-3”, with their steps. */
  workflows: { ref: string; name: string; ownerId: string; steps: LiveStep[] }[]; neutral?: boolean;
};

type Line = { id: string; holders: string[]; places: Place[] };

/** Gathers who holds which place on the picked things. Submitters and Stand-ins of Metrics the person sees, the steps of
 * a Workflow they read, and Shares only of what they own. */
async function linesOf(ws: string, viewer: string, picked: WhoPicked): Promise<Line[]> {
  const held = new Map<string, Map<string, Place>>();
  const add = (holder: string | null | undefined, p: Place) => {
    if (!holder) return;
    const places = held.get(holder) ?? new Map<string, Place>();
    places.set(idOf(p), p);
    held.set(holder, places);
  };

  const metricRefs = new Map([...picked.metrics].map(([ref, m]) => [m.id, ref]));
  if (metricRefs.size) {
    const { data, error } = await db().from("tokens").select("metric_id, submitter_id, stand_in_id").eq("workspace_id", ws).in("metric_id", [...metricRefs.keys()]).is("stands_in_for", null).order("id");
    if (error) throw error;
    for (const t of data ?? []) {
      const m = picked.metrics.get(metricRefs.get(Number(t.metric_id))!)!;
      // A computed number takes no values, so it has no Submitter in a Pack.
      if (m.formula || m.total) continue;
      const ref = metricRefs.get(m.id)!;
      add(`p:${t.submitter_id}`, { kind: "submit", ref, words: `submits ${m.name}` });
      if (t.stand_in_id) add(`p:${t.stand_in_id}`, { kind: "standIn", ref, words: `stands in for Submitters of ${m.name}` });
    }
  }

  // Shares are offered only for what the person owns.
  const owned = new Map<string, { ref: string; name: string }>();
  for (const [ref, m] of picked.metrics) if (m.owner_id === viewer) owned.set(`metric:${m.id}`, { ref, name: m.name });
  if (picked.dashboards.length) {
    const { data, error } = await db().from("dashboards").select("id").eq("workspace_id", ws).eq("owner_id", viewer).in("id", picked.dashboards.map((d) => d.id));
    if (error) throw error;
    const mine = new Set((data ?? []).map((d) => Number(d.id)));
    for (const d of picked.dashboards) if (mine.has(d.id)) owned.set(`dashboard:${d.id}`, { ref: d.ref, name: `dashboard ${d.name}` });
  }
  if (owned.size) {
    const { data, error } = await db().from("shares").select("*").eq("workspace_id", ws).in("object_id", [...owned.keys()].map((k) => Number(k.split(":")[1]))).order("id");
    if (error) throw error;
    for (const s of (data ?? []) as { object_type: string; object_id: number; user_id: string | null; group_id?: number | null; role: string }[]) {
      const thing = owned.get(`${s.object_type}:${s.object_id}`);
      if (!thing || (s.role !== "viewer" && s.role !== "editor")) continue;
      add(s.group_id ? `g:${s.group_id}` : `p:${s.user_id}`, { kind: s.role, ref: thing.ref, words: `is shared ${thing.name} (${s.role === "editor" ? "Editor" : "Viewer"})` });
    }
  }

  for (const w of picked.workflows) {
    // Who a step tells or gives an item to is the Workflow's owner's business (`withoutSnapshotAudience`,
    // `withoutChecklistWords`): anyone else learns only of an item that is their own.
    const owner = w.ownerId === viewer;
    for (const { at, step } of w.steps) {
      const on = { ref: w.ref, step: at };
      if (step.type === "approve") step.approvers.slice(0, 3).forEach((id, n) => add(`p:${id}`, { kind: "approve", ...on, n, words: `approves ${w.name}` }));
      else if (!owner && !(step.type === "checklist" && step.kind === "tick")) continue;
      else if (step.type === "tell" || step.type === "send_snapshot" || (step.type === "checklist" && step.kind === "info")) {
        const kind = step.type === "send_snapshot" ? "snapshot" as const : "told" as const;
        const words = step.type === "send_snapshot" ? `gets the Snapshot of ${w.name}` : step.type === "tell" ? `is told by ${w.name}` : `is told “${step.text}” (${w.name})`;
        for (const id of step.people) add(`p:${id}`, { kind, ...on, words });
        for (const id of step.groups) add(`g:${id}`, { kind, ...on, words });
      } else if (step.type === "checklist" && step.kind === "tick") {
        add(step.assignee && (owner || step.assignee === viewer) ? `p:${step.assignee}` : null, { kind: "tick", ...on, words: `ticks off “${step.text}” (${w.name})` });
        add(owner && step.standIn ? `p:${step.standIn}` : null, { kind: "tickStandIn", ...on, words: `stands in for “${step.text}” (${w.name})` });
      }
    }
  }
  if (!held.size) return [];

  const personIds = [...held.keys()].filter((k) => k.startsWith("p:")).map((k) => k.slice(2));
  const [profiles, groups] = await Promise.all([
    db().from("profiles").select("id, name").in("id", personIds),
    getGroups(ws),
  ]);
  if (profiles.error) throw profiles.error;
  const names = new Map((await openNames(ws, profiles.data ?? [])).map((p) => [`p:${p.id}`, String(p.name)]));
  for (const g of groups) names.set(`g:${g.id}`, `Group ${g.name}`);

  const lines = new Map<string, Line>();
  for (const [holder, places] of held) {
    const ids = [...places.keys()].sort();
    const id = createHash("sha256").update(ids.join("\n")).digest("hex").slice(0, 16);
    const line = lines.get(id) ?? { id, holders: [], places: ids.map((i) => places.get(i)!) };
    line.holders.push(names.get(holder) ?? "Someone");
    lines.set(id, line);
  }
  return [...lines.values()].map((l) => ({ ...l, holders: l.holders.sort() })).sort((a, b) => a.holders[0].localeCompare(b.holders[0]));
}

/** The lines as the screen shows them. */
export async function whoLines(ws: string, viewer: string, picked: WhoPicked): Promise<WhoLine[]> {
  return (await linesOf(ws, viewer, picked)).map((l) => ({ id: l.id, holders: l.holders, places: [...new Set(l.places.map((p) => p.words))] }));
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 36) || "position";

type StepFile = Record<string, unknown> & { type: string; approvers?: number };

/** Writes the Positions the person named into the Pack: its `positions`, the places of its Metrics, dashboards and
 * Workflows. A line without a name stays open. `keys` gives the Pack key of each picked thing by its reference. */
export async function placePositions(ws: string, viewer: string, pack: Pack, picked: WhoPicked, keys: ReadonlyMap<string, string>, named: readonly ExportPosition[], leftOut: { name: string; why: string }[]): Promise<void> {
  const nameOf = new Map(named.slice(0, 200).flatMap((n) => (typeof n?.line === "string" && typeof n.name === "string" && n.name.trim() ? [[n.line, n.name.trim()] as const] : [])));
  if (!nameOf.size) return;
  const lines = await linesOf(ws, viewer, picked);
  const positions = new Map<string, { key: string; name: string; one: boolean }>();
  const at = new Map<string, Set<string>>();
  for (const line of lines) {
    const typed = nameOf.get(line.id);
    if (!typed) continue;
    const name = plain(typed, PACK_POSITION_LIMITS.name);
    if (name !== typed) throw new Error(`The Position name “${typed.slice(0, PACK_POSITION_LIMITS.name)}” holds something a Starter Kit may not, or is longer than ${PACK_POSITION_LIMITS.name} characters.`);
    // The same name on two lines merges them into one Position.
    let position = positions.get(name.toLowerCase());
    if (!position) {
      // A neutral key for someone who may not be told every name (`seesEveryName` in pack-export.ts).
      const base = picked.neutral ? "position" : slug(name);
      let key = base;
      for (let n = 2; [...positions.values()].some((p) => p.key === key); n++) key = `${base}-${n}`;
      position = { key, name, one: false };
      positions.set(name.toLowerCase(), position);
    }
    for (const p of line.places) {
      position.one ||= ONE_PERSON.has(p.kind);
      const set = at.get(idOf(p)) ?? new Set<string>();
      set.add(position.key);
      at.set(idOf(p), set);
    }
  }
  if (positions.size > PACK_POSITION_LIMITS.positions) throw new Error(`A Starter Kit holds at most ${PACK_POSITION_LIMITS.positions} Positions: give some lines the same name, or leave them open.`);
  if (!positions.size) return;

  const keysAt = (kind: Place["kind"], ref: string, step?: number, n?: number) => [...(at.get(idOf({ kind, ref, step, n, words: "" })) ?? [])].sort();
  const used = new Set<string>();
  const use = <T extends string[] | string>(x: T): T => { for (const k of [x].flat()) used.add(k as string); return x; };
  const refOf = new Map([...keys].map(([ref, key]) => [`${ref.split(":")[0]}|${key}`, ref]));

  for (const x of pack.contents.metrics ?? []) {
    const ref = refOf.get(`metric|${x.key}`);
    if (!ref) continue;
    const submitters = keysAt("submit", ref);
    if (submitters.length) x.submitters = use(submitters);
    const standIn = keysAt("standIn", ref);
    if (standIn.length === 1 && submitters.length && !submitters.includes(standIn[0])) x.standIn = use(standIn[0]);
    else if (standIn.length) leftOut.push({ name: x.metric.name, why: "Its Stand-in stays open: a Starter Kit keeps one Stand-in Position, apart from the Submitters'." });
    const viewers = keysAt("viewer", ref);
    const editors = keysAt("editor", ref);
    if (viewers.length) x.viewers = use(viewers);
    if (editors.length) x.editors = use(editors);
  }
  for (const x of pack.contents.dashboards ?? []) {
    const ref = refOf.get(`dashboard|${x.key}`);
    if (!ref) continue;
    const viewers = keysAt("viewer", ref);
    const editors = keysAt("editor", ref);
    if (viewers.length) x.viewers = use(viewers);
    if (editors.length) x.editors = use(editors);
  }
  for (const x of pack.contents.workflows ?? []) {
    const ref = refOf.get(`workflow|${x.key}`);
    const steps = picked.workflows.find((w) => w.ref === ref)?.steps;
    if (!ref || !steps) continue;
    let changed = false;
    for (const { at: i, step } of steps) {
      const file = x.template.steps[i] as unknown as StepFile | undefined;
      if (!file) continue;
      if (step.type === "approve") {
        const by = Array.from({ length: Number(file.approvers ?? 0) }, (_, n) => keysAt("approve", ref, i, n)[0]);
        if (by.length && by.every(Boolean) && new Set(by).size === by.length) { file.by = use(by); changed = true; }
        else if (by.some(Boolean)) leftOut.push({ name: x.template.name, why: "Its Approvers stay open: name a different Position for each of them, or none." });
      } else if (step.type === "checklist" && step.kind === "tick") {
        const assignee = keysAt("tick", ref, i)[0];
        const standIn = keysAt("tickStandIn", ref, i)[0];
        if (assignee) { file.assignee = use(assignee); changed = true; }
        if (assignee && standIn && standIn !== assignee) file.standIn = use(standIn);
      } else if (step.type === "tell" || step.type === "send_snapshot" || (step.type === "checklist" && step.kind === "info")) {
        const to = keysAt(step.type === "send_snapshot" ? "snapshot" : "told", ref, i).slice(0, PACK_POSITION_LIMITS.people);
        if (to.length) { file.to = use(to); changed = true; }
      }
    }
    if (changed) x.template.format = "ziffr.workflow-template/2";
  }
  const list = [...positions.values()].filter((p) => used.has(p.key)).sort((a, b) => a.key.localeCompare(b.key));
  if (!list.length) return;
  pack.positions = list.map((p) => ({ key: p.key, name: p.name, people: p.one ? "one" : "several" }));
  pack.format = PACK_FORMAT_2;
}

/** The Position names of the installed Packs that the picked things came from (by the record of their Set up), offered
 * again as suggestions. */
export async function offeredPositionNames(ws: string, installIds: readonly number[]): Promise<string[]> {
  if (!installIds.length) return [];
  const { data, error } = await db().from("pack_installs").select("manifest").eq("workspace_id", ws).in("id", [...installIds]);
  if (error) throw error;
  const names = (data ?? []).flatMap((r) => ((r.manifest as { places?: { positions?: { name?: unknown }[] } } | null)?.places?.positions ?? []).flatMap((p) => (typeof p.name === "string" ? [p.name] : [])));
  return [...new Set(names)].sort().slice(0, 40);
}
