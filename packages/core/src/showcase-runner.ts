// The Showcase Runner (GLOSSARY: Showcase, Showcase File; spec 0098): builds the Organisation and Workspaces of a Showcase File
// into an Installation, changes only what changed, and takes exactly them away again. For an Installation Admin only, and only
// where the Installation setting ZIFFR_SHOWCASES is on.
// One build path: each Workspace is compiled to the records of a Workspace Export (showcase-compile.ts) and written by the same
// import the Practice Workspace uses; made-up people have `.invalid` addresses and cannot sign in. The Runner writes no SQL of
// its own and never sets ziffr.demo_seed.
// SECURITY: who may is checked on every call (assertInstallationAdmin). Deleting is the one database step
// delete_showcase_workspace / delete_showcase_organisation, each keyed on the Showcase's id: a Workspace or an Organisation
// without that mark cannot be reached by it, whatever its name, and the demo and Practice Workspaces never carry one.
import { handOverContent } from "./content-handover";
import { offeredKey } from "./offered-overlay";
import { createHash, randomUUID } from "node:crypto";
import type { WorkspaceExportRecord } from "@ziffr/pack/workspace-export";
import { OFFERS_OFF_MESSAGE, formulaOfferedRefs, type ExpandedShowcase } from "@ziffr/showcase";
import { Forbidden, Refused, type Actor } from "./actor";
import { offersAreOn, setAcceptsOffers } from "./accepts-offers";
import { visibilityOfMany } from "./access";
import { share, shareWithGroup } from "./sharing";
import { placeWidget, removeWidget, saveLayout } from "./dashboards";
import { db } from "./db";
import { assertInstallationAdmin, recordInstallationEvent, type InstallationActor } from "./installation-admins";
import { makeOffer, setOfferAllowCalculations } from "./offers";
import { createDerivedMetric } from "./derived-metrics";
import { recomputeCalculatedMetric } from "./calculated-values";
import { madeUpAddress } from "./practice-copy";
import { PRACTICE_STALE_MS } from "./practice-workspace";
import { compileWorkspace, type CompileContext, type CompiledWorkspace } from "./showcase-compile";
import { recordShowcaseKpis } from "./showcase-kpi-records";
import { isShowcaseRunnerActor } from "./showcase-runner-actor";
import { ShowcaseRefused, showcasesAreOn } from "./showcase-switch";
import { verifyLive } from "./showcase-verify";
import { verifyLines, type VerifyReport } from "./showcase-verify-compare";
import { getMetrics } from "./workspace-data";
import { createPlace, writeInto, type Written, type WrittenPerson } from "./workspace-import";
import { applyImportPlan } from "./workspace-import-people";
import { forgetWorkspaceKey } from "./workspace-keys";
import { writeValueNote } from "./value-notes";
import { AlertRefused, createAlert } from "./alerts";
import { writeShowcaseHistory } from "./showcase-history";
import { saveWorkflow, setAway, setMetricWorkflow, setStandIn } from "./workflows";
import type { AlertCondition } from "./alert-rules";
import type { AlertDelivery } from "./alerts";
import type { WorkflowConfig, WorkflowStep } from "./types";
import { createFeed, addFeedToMetric } from "./feeds";
import { bundledPacks, installIncludedPack } from "./included-packs";
import { addStandardTheme, saveTheme, setDefaultTheme } from "./workspace-themes";

/** The Showcase's id: letters, digits and hyphens, as the database mark allows. */
const SHOWCASE_ID = /^[a-z][a-z0-9-]{0,39}$/;
/** Bumped when the way the Runner builds changes, so an older Workspace is built again (the doctor prints it). */
export const RUNNER_VERSION = 8;

/** What one run did to one Workspace of the file. */
export type ShowcaseWorkspaceReport = { slug: string; id: string; action: "built" | "rebuilt" | "unchanged";
  /** How many allowed ranges of the file the build left out (a Total takes none; a range the Metric's own Targets lie outside of is not kept). */
  rangesLeftOut?: number };
/** What `apply` did, and what the file asks for that is not built yet. */
export type ApplyReport = { showcase: string; organisationId: string; workspaces: ShowcaseWorkspaceReport[]; offers: number; todo: string[]; verified?: VerifyReport };

/** Refuses an id that is not one a Showcase's mark allows. */
function assertShowcaseId(showcase: unknown): void {
  if (typeof showcase !== "string" || !SHOWCASE_ID.test(showcase)) throw new ShowcaseRefused("A Showcase's id is lower-case letters, digits and hyphens, starting with a letter, at most 40 long.");
}

/** Who may run, and that the Installation has Showcases on, and that the id is one the mark allows. */
async function allowed(actor: InstallationActor, showcase: string): Promise<void> {
  // The service's own Runner person (showcase-runner-actor.ts) is an object only the job code can make; no one signs in as it.
  if (!isShowcaseRunnerActor(actor)) await assertInstallationAdmin(actor);
  if (!(await showcasesAreOn())) throw new ShowcaseRefused("Showcases are switched off on this Installation (ZIFFR_SHOWCASES).");
  assertShowcaseId(showcase);
}

/** Reads the live Showcase back and compares it with the file, item by item (spec 0098, Showcase verify); changes nothing.
 * `ctx.now` is the day it was built. Installation Admins only, and only where Showcases are on, as `apply` is. */
export async function verifyShowcase(actor: InstallationActor, showcase: string, file: ExpandedShowcase, ctx: CompileContext): Promise<VerifyReport> {
  await allowed(actor, showcase);
  return verifyLive(showcase, file, ctx);
}

/** The Showcase's Organisation id, or null. */
async function organisationOf(showcase: string): Promise<string | null> {
  const { data, error } = await db().from("organisations").select("id").eq("showcase_id", showcase).maybeSingle();
  if (error) throw new Error("The Showcase's Organisation could not be read.");
  return (data?.id as string | undefined) ?? null;
}

/** The Showcase's Organisation, made once: one per Showcase, so an Offer never crosses from one Showcase to another. */
async function ensureOrganisation(showcase: string, name: string): Promise<string> {
  const had = await organisationOf(showcase);
  if (had) return had;
  const { data, error } = await db().from("organisations").insert({ name: name.slice(0, 120), showcase_id: showcase }).select("id").single();
  if (error || !data) {
    // Two runs at once: the other one's Organisation stands.
    const again = await organisationOf(showcase);
    if (again) return again;
    throw new Error("The Showcase's Organisation could not be made.");
  }
  return data.id as string;
}

/** Hash of everything a Workspace is built from, so an unchanged Workspace is left as it is. */
export function digestOf(c: CompiledWorkspace, acceptsOffers: boolean, offers: unknown, sources: unknown = []): string {
  return createHash("sha256").update(JSON.stringify({ v: RUNNER_VERSION, k: [c.calculated, sources], h: { ...c.header, exportedAt: undefined }, r: c.records.map((r) => (r.kind === "value" ? { ...r, recordedAt: undefined } : r)), m: c.stable.recorded, t: c.theme, p: c.people, s: c.shares, n: c.metrics.map((m) => m.notes), w: [c.workflows, c.metricWorkflows, c.standIns, c.alerts, c.stable.history], d: [c.decks, c.packs, c.feeds, c.dashboards], a: acceptsOffers, o: offers ?? [] })).digest("hex");
}

/** The Showcase's Workspaces as stored: slug to id and digest. */
async function storedWorkspaces(showcase: string): Promise<Map<string, { id: string; digest: string | null; ready: boolean; importingAt: string | null }>> {
  const { data, error } = await db().from("workspaces").select("id, showcase_slug, showcase_digest, importing_at").eq("showcase_id", showcase);
  if (error) throw new Error("The Showcase's Workspaces could not be read.");
  return new Map((data ?? []).map((w) => [w.showcase_slug as string, { id: w.id as string, digest: (w.showcase_digest as string | null) ?? null, ready: w.importing_at === null, importingAt: (w.importing_at as string | null) ?? null }]));
}

/** The records, numbered as the import counts lines. */
async function* numbered(records: WorkspaceExportRecord[]): AsyncGenerator<{ record: WorkspaceExportRecord; line: number }> {
  let line = 1;
  for (const record of records) yield { record, line: ++line };
}

/** Makes the people of the file made-up people of the Workspace: their own address under `.invalid`, no sign-in, their
 * Groups. The Runner's own person is the Workspace's Owner, so a file's Owner is an Admin here. */
async function keepMadeUp(actor: Actor, showcase: string, slug: string, people: WrittenPerson[], groupOf: (label: string) => number, byLabel: Map<string, CompiledWorkspace["people"][number]>, profileOf: Map<string, string>): Promise<void> {
  for (const p of people) {
    const was = byLabel.get(p.label);
    const id = randomUUID();
    // The file's check demands `.invalid`; this is the second look, since the database refuses nothing else for a made-up person.
    // The Showcase's id goes in front of `.invalid`: addresses are unique, and two Showcases built from the same file hold the same
    // made-up people. Stable for the same Showcase, so a run again makes the same address.
    const email = was && /\.invalid$/i.test(was.email) ? was.email.replace(/\.invalid$/i, `.${showcase}.invalid`) : madeUpAddress(p.plan.name, id);
    const { error } = await db().from("profiles").insert({ id, name: p.plan.name, role: "", color: "#6B7280", email, made_up_in: actor.workspaceId });
    if (error) throw new ShowcaseRefused(error.code === "23505"
      ? `${slug}: ${p.plan.name} could not be added: the address ${email.replace(/\.[a-z0-9-]+\.invalid$/i, ".invalid")} is already used by another made-up person of this Showcase. Give each person one address in one Workspace, such as name.workspace@example.invalid.`
      : `${slug}: ${p.plan.name} could not be added as a made-up person.`);
    const { error: joined } = await db().from("memberships").insert({ workspace_id: actor.workspaceId, user_id: id, role: p.role });
    if (joined) throw new ShowcaseRefused(`${slug}: ${p.plan.name} could not be added to the Workspace.`);
    profileOf.set(p.label, id);
    await applyImportPlan(actor.workspaceId, id, p.role, { ...p.plan, groups: p.groups.map(groupOf) });
  }
}

/** Makes the Shares of a Workspace through the core's own Share operations, each as the owner of what is shared (the import
 * has handed a Metric to its Owner by now; a dashboard stays with the Workspace's Owner, as the core has no hand-over for one).
 * A Share the core refuses stops the build: a Showcase that shows nobody their numbers is not one. */
async function makeShares(runner: Actor, c: CompiledWorkspace, written: Written, profileOf: Map<string, string>): Promise<void> {
  const roleOf = new Map(c.people.map((p) => [p.id, p.role === "owner" ? "admin" : p.role] as const));
  const ownerOfMetric = new Map(c.records.flatMap((r) => (r.kind === "metric" && r.owner !== undefined ? [[r.id, r.owner] as const] : [])));
  const actorFor = (label: string | undefined): Actor => {
    const id = label === undefined ? undefined : profileOf.get(label);
    return id === undefined ? runner : { personId: id, workspaceId: runner.workspaceId, role: roleOf.get(label!) ?? "member" };
  };
  for (const s of c.shares) {
    const type = s.of.kind;
    const id = s.of.kind === "metric" ? written.metrics.get(s.of.id) : s.of.kind === "deck" ? written.decks.get(`deck-${s.of.index}`) : written.dashboards.get(`dashboard-${s.of.index}`);
    if (id === undefined) throw new ShowcaseRefused(`${c.slug}: a Share names ${s.of.kind === "metric" ? `the Metric “${s.of.id}”` : s.of.kind === "deck" ? "a deck" : "a dashboard"} that was not built.`);
    const by = actorFor(s.of.kind === "metric" ? ownerOfMetric.get(s.of.id) : s.of.kind === "deck" ? c.decks[s.of.index]?.owner ?? undefined : undefined);
    if (s.with.kind === "person") {
      const to = profileOf.get(s.with.id);
      if (!to) throw new ShowcaseRefused(`${c.slug}: a Share names the person “${s.with.id}”, who was not built.`);
      await share(by, type, id, to, s.role);
    } else {
      const group = written.groups.get(s.with.id);
      if (group === undefined) throw new ShowcaseRefused(`${c.slug}: a Share names the Group “${s.with.id}”, which was not built.`);
      await shareWithGroup(by, type, id, group, s.role);
    }
  }
}

/** Packs of Ziffr's own and simulated Feeds (widening C), through the core's own operations as the Workspace's Owner. A Pack is
 * installed only if it comes with Ziffr and is free (a paid Pack, or any licence but CC-BY or MIT, stops the build). A Feed is
 * made as an Owner makes one and made the Submitter of its Metrics; it has no Feed Key and nothing can post to it. */
async function makePacksAndFeeds(owner: Actor, c: CompiledWorkspace, written: Written): Promise<void> {
  for (const id of c.packs) {
    const bundled = bundledPacks().get(id);
    if (!bundled) throw new ShowcaseRefused(`${c.slug}: “${id}” is not a Pack that comes with Ziffr, and a file installs no other.`);
    if (bundled.pack.license !== "CC-BY-4.0" && bundled.pack.license !== "MIT") throw new ShowcaseRefused(`${c.slug}: the Pack “${id}” is not free; a file never installs a paid Pack.`);
    await installIncludedPack(owner, id, { assistantTexts: true });
  }
  for (const f of c.feeds) {
    const made = await createFeed(owner, f.name);
    for (const m of f.metrics) {
      const metricId = written.metrics.get(m);
      if (metricId === undefined) throw new ShowcaseRefused(`${c.slug}: the Feed “${f.name}” names the Metric “${m}”, which was not built.`);
      // Who submits is the Metric's owner's to change: acted as that made-up person (the Runner's own person when it owns it).
      const ownerId = (await getMetrics(owner.workspaceId)).find((x) => x.id === metricId)?.owner_id;
      const by = ownerId === owner.personId ? owner : ownerId ? await actorOwning(owner.workspaceId, ownerId) : null;
      if (!by) throw new ShowcaseRefused(`${c.slug}: the Metric “${m}” of the Feed “${f.name}” is owned by someone a Showcase does not act as.`);
      await addFeedToMetric(by, metricId, made.id);
    }
  }
}

/** An Alert the core refused, in the file's own words: who, which Metric, and the way out. A Metric the person cannot see is answered
 * "not found" by the core (it never says a Metric exists), so here it is told as what the file did. Anything else is passed on. */
export function alertRefusal(slug: string, n: number, a: { metric: string; by: string | null }, e: unknown): unknown {
  if (e instanceof ShowcaseRefused) return e;
  const who = a.by === null ? "The Metric's owner" : `“${a.by.slice(0, 80)}”`;
  if (e instanceof Forbidden) return new ShowcaseRefused(`${slug}: Alert ${n}: ${who} cannot see the Metric “${a.metric.slice(0, 80)}”. Name as \`by\` its owner, a submitter or a person it is shared with, or share the Metric with ${a.by === null ? "them" : `“${a.by.slice(0, 80)}”`}.`);
  if (e instanceof AlertRefused) return new ShowcaseRefused(`${slug}: Alert ${n} on “${a.metric.slice(0, 80)}”: ${e.message}`);
  return e;
}

/** Workflows, Stand-ins, Alerts and history (widening B). Each goes through the core's own operation as the person who owns the
 * thing: a Metric's Owner attaches its Workflow and names its Stand-in. Values were imported before a Workflow is attached, so no
 * Approval starts; the Asking Schedule is stored as intent and the daily job skips a Showcase Workspace; history is written as
 * records by the one history operation, which refuses outside a Showcase and never sends. */
async function makeWorking(by: InstallationActor, owner: Actor, c: CompiledWorkspace, written: Written, profileOf: Map<string, string>, roleOf: Map<string, string>, ownerLabelOf: Map<string, string>): Promise<void> {
  const workspaceId = owner.workspaceId;
  const person = (label: string): string => profileOf.get(label) ?? (() => { throw new ShowcaseRefused(`${c.slug}: “${label}” was not built.`); })();
  const as = (label: string | null | undefined): Actor => {
    const id = label ? profileOf.get(label) : undefined;
    return id === undefined ? owner : { personId: id, workspaceId, role: (roleOf.get(label!) ?? "member") as Actor["role"] };
  };
  const metricId = (id: string): number => written.metrics.get(id) ?? (() => { throw new ShowcaseRefused(`${c.slug}: the Metric “${id}” was not built.`); })();
  const workflowIds = new Map<string, number>();
  for (const w of c.workflows) {
    const steps = w.steps.map((s): WorkflowStep => (s.type === "approve" ? { type: "approve", approvers: s.approvers.map(person), values: s.values } : s));
    const config: WorkflowConfig = { dueWorkingDays: w.dueWorkingDays, steps, ...(w.asking ? { asking: w.asking } : {}) } as WorkflowConfig;
    workflowIds.set(w.id, await saveWorkflow(owner, null, w.name, config));
  }
  for (const mw of c.metricWorkflows) await setMetricWorkflow(as(ownerLabelOf.get(mw.metric)), metricId(mw.metric), workflowIds.get(mw.workflow)!);
  for (const s of c.standIns) {
    await setStandIn(as(ownerLabelOf.get(s.metric)), metricId(s.metric), person(s.submitter), person(s.standIn));
    // Away is the person's own, set by the Workspace's Owner as the core allows.
    if (s.away) await setAway(owner, person(s.submitter), s.away.starts, s.away.ends);
  }
  for (const [i, a] of c.alerts.entries()) {
    try {
      await createAlert(as(a.by), { metricId: metricId(a.metric), condition: a.condition as AlertCondition, delivery: a.delivery as AlertDelivery });
    } catch (e) {
      throw alertRefusal(c.slug, i + 1, a, e);
    }
  }
  const idOf = (label: string) => person(label);
  await writeShowcaseHistory(owner, {
    prompts: c.history.prompts.map((p) => ({ metricId: metricId(p.metric), personId: idOf(p.person), period: p.period, askedAt: p.askedAt, answeredAt: p.answeredAt, source: p.source, reminders: p.reminders })),
    approvals: c.history.approvals.map((a) => ({ metricId: metricId(a.metric), period: a.period, askerId: idOf(ownerLabelOf.get(a.metric) ?? c.people[0]?.id ?? (() => { throw new ShowcaseRefused(`${c.slug}: history has Approvals but the Workspace has no people.`); })()), approverId: idOf(a.approver), outcome: a.outcome, askedAt: a.askedAt, decidedAt: a.decidedAt, comment: a.comment })),
    threads: c.history.threads.map((t) => ({ metricId: metricId(t.metric), period: t.period, kind: t.kind, askerId: idOf(t.by), assigneeId: idOf(t.to), text: t.text, madeAt: t.madeAt, dueOn: t.dueOn, replies: t.replies.map((r) => ({ authorId: idOf(r.by), text: r.text, at: r.at })), done: t.done })),
  }, by);
}

/** Builds one Workspace of the file, still marked importing, then opens it. Returns its id. A half-made one is deleted. */
async function build(actor: InstallationActor, showcase: string, organisationId: string, c: CompiledWorkspace, digest: string, made: (id: string) => void, at: { step: string } = { step: "" }): Promise<{ id: string; rangesLeftOut: number }> {
  const mark = { id: showcase, slug: c.slug, organisationId };
  at.step = "making the Workspace";
  const workspaceId = await createPlace(actor.personId, c.header, undefined, mark);
  made(workspaceId);
  const owner: Actor = { personId: actor.personId, workspaceId, role: "owner" };
  const byLabel = new Map(c.people.map((p) => [p.id, p]));
  const profileOf = new Map<string, string>();
  at.step = "importing the people, Metrics and values";
  const written = await writeInto(actor.personId, workspaceId, c.header, {
    records: numbered(c.records),
    totals: new Set(c.totals),
    keepSource: true,
    isSelf: () => false,
    keepPeople: (a, list, groupOf) => keepMadeUp(a, showcase, c.slug, list, groupOf, byLabel, profileOf),
  });
  // A deck is made by the Runner's own person; a deck with an owner of the file is handed to them here, inside the build (the
  // core has no hand-over for a deck, and none is made for a file), before its Shares are made as that owner.
  for (const [i, d] of c.decks.entries()) {
    const to = d.owner === null ? undefined : profileOf.get(d.owner);
    const id = written.decks.get(`deck-${i}`);
    if (to === undefined || id === undefined) continue;
    const { error } = await db().from("decks").update({ owner_id: to }).eq("id", id).eq("workspace_id", workspaceId);
    if (error) throw new ShowcaseRefused(`${c.slug}: the deck “${d.name}” could not be handed to its owner.`);
  }
  at.step = "making the Shares";
  await makeShares(owner, c, written, profileOf);
  await makePacksAndFeeds(owner, c, written);
  // A hand-over must not show anyone a number they could not see: once the Shares are made, each deck's owner must see every Metric
  // the deck uses. A refusal deletes the half-made Workspace.
  // Sight is worked out without the built decks: an imported deck lists its Metrics, and owning it would pass the check by itself.
  const metricsNow = await getMetrics(workspaceId);
  const sight = await visibilityOfMany(workspaceId, metricsNow, undefined, undefined, { decks: new Set(written.decks.values()) });
  const seenBy = new Map<string, Set<number>>();
  for (const d of c.decks) {
    const to = d.owner === null ? undefined : profileOf.get(d.owner);
    if (to === undefined) continue;
    if (!seenBy.has(to)) seenBy.set(to, sight(to).metrics);
    for (const m of d.slides.flatMap((sl) => sl.widgets.flatMap((w) => w.metrics))) {
      const mid = written.metrics.get(m);
      if (mid === undefined || !seenBy.get(to)!.has(mid)) throw new ShowcaseRefused(`${c.slug}: the deck “${d.name}” is owned by ${d.owner}, who does not see the Metric “${m}” it shows. Let ${d.owner} own or be shown it.`);
    }
  }
  // The same for a dashboard: its owner must see the own Metrics on it (an offered one is shown by its Offer).
  for (const d of c.dashboards) {
    const to = d.owner ? profileOf.get(d.owner) : undefined;
    if (to === undefined) continue;
    if (!seenBy.has(to)) seenBy.set(to, sight(to).metrics);
    for (const m of d.widgets.flatMap((w) => w.metrics).filter((x) => !x.includes("/"))) {
      const mid = written.metrics.get(m);
      if (mid === undefined || !seenBy.get(to)!.has(mid)) throw new ShowcaseRefused(`${c.slug}: the dashboard “${d.name}” is owned by ${d.owner}, who does not see the Metric “${m}” on it. Let ${d.owner} own or be shown it.`);
    }
  }
  const ownerLabelOf = new Map(c.records.flatMap((r) => (r.kind === "metric" && r.owner !== undefined ? [[r.id, r.owner] as const] : [])));
  const roleOfLabel = new Map(c.people.map((p) => [p.id, p.role === "owner" ? "admin" : p.role] as const));
  // Notes on values go through the note store, which seals them like any note; the values are in by now.
  for (const m of c.metrics) {
    const id = written.metrics.get(m.id);
    if (id === undefined) continue;
    // As the Metric's Owner, a made-up person once the import has handed it over: the Runner's own Actor cannot see it.
    const label = ownerLabelOf.get(m.id);
    const pid = label === undefined ? undefined : profileOf.get(label);
    const by: Actor = pid === undefined ? owner : { personId: pid, workspaceId, role: roleOfLabel.get(label!) ?? "member" };
    for (const n of m.notes) await writeValueNote(by, { metricId: id, period: n.period, words: n.words });
  }
  at.step = "making Workflows, Stand-ins, Alerts and history";
  await makeWorking(actor, owner, c, written, profileOf, roleOfLabel, ownerLabelOf);
  // Dashboards go to their owners by the core's own hand-over, after the Shares (which only an owner makes) are in. The Runner stays
  // on as Editor, so a later run can still place offered widgets on it. Only a made-up person of the file is ever named.
  at.step = "handing the dashboards to their owners";
  for (const [i, d] of c.dashboards.entries()) {
    const to = d.owner ? profileOf.get(d.owner) : undefined;
    const id = written.dashboards.get(`dashboard-${i}`);
    if (to === undefined || id === undefined) continue;
    const handed = await handOverContent(owner, { items: [{ kind: "dashboard", id }], toPersonId: to }, { notify: false });
    if (handed.done !== 1) throw new ShowcaseRefused(`${c.slug}: the dashboard “${d.name}” could not be handed to its owner.`);
  }
  // The Theme with its colours, fonts and logo, which a Workspace Export carries only as a file of its own.
  at.step = "making the Theme";
  const themeId = await addStandardTheme(owner, "ziffr-light");
  await saveTheme(owner, themeId, c.theme.name, c.theme.tokens, c.theme.slides);
  await setDefaultTheme(owner, themeId);
  const { error } = await db().from("workspaces").update({ importing_at: null, showcase_digest: digest }).eq("id", workspaceId).eq("showcase_id", showcase);
  if (error) throw new Error("The Workspace could not be opened for use.");
  return { id: workspaceId, rangesLeftOut: written.counts.rangesLeftOut ?? 0 };
}

/** The one database step that deletes a Showcase's Workspace; false for anything that does not carry the Showcase's mark. */
async function removeWorkspace(workspaceId: string, showcase: string): Promise<boolean> {
  forgetWorkspaceKey(workspaceId);
  // A Feed is a person row of its own that no Workspace cascade reaches: its id is taken before the Workspace goes.
  const { data: feeds } = await db().from("feeds").select("person_id").eq("workspace_id", workspaceId);
  const { data, error } = await db().rpc("delete_showcase_workspace", { p_workspace: workspaceId, p_showcase: showcase });
  forgetWorkspaceKey(workspaceId);
  if (error) throw new Error("A Showcase Workspace could not be deleted.");
  if (data === true && feeds?.length) {
    const { error: e2 } = await db().from("profiles").delete().in("id", feeds.map((f) => f.person_id as string)).like("id", "feed-%");
    if (e2) throw new Error("The Workspace was deleted, but the profiles of its Feeds could not be removed.");
  }
  return data === true;
}

/** The Metric of a Workspace by the name the file gave it (names are unique in a Workspace of a file), with the person who owns it. */
async function metricByName(workspaceId: string, name: string): Promise<{ id: number; ownerId: string } | null> {
  const found = (await getMetrics(workspaceId)).find((m) => m.name === name);
  return found ? { id: found.id, ownerId: found.owner_id } : null;
}

/** The Actor for a Metric's owner, only when that owner is a made-up person of this very Workspace (a profile with
 * `made_up_in` set to it and no sign-in). Anyone else (the Runner's admin, a real member a Metric was handed to) is never
 * acted as: the Offer is not made, so a Showcase run cannot offer a real person's Metric. Null then. */
async function actorOwning(workspaceId: string, ownerId: string): Promise<Actor | null> {
  const { data: p, error } = await db().from("profiles").select("made_up_in, auth_user_id").eq("id", ownerId).maybeSingle();
  if (error) throw new Error("The owner of a Metric could not be read.");
  if (!p || p.made_up_in !== workspaceId || p.auth_user_id !== null) return null;
  const { data, error: e2 } = await db().from("memberships").select("role").eq("workspace_id", workspaceId).eq("user_id", ownerId).maybeSingle();
  if (e2 || !data) throw new Error("The owner of a Metric could not be read.");
  return { personId: ownerId, workspaceId, role: data.role as Actor["role"] };
}

/** A refusal of the core in plain words: the core's bare "Forbidden" (what placing an offered widget answers while Offers are off)
 * says the Installation needs Offers switched on, when they are off; any other message is kept as it is. */
export function refusalWords(e: unknown, offersOn: boolean): string {
  if (!offersOn && e instanceof Forbidden && e.message === "Forbidden") return OFFERS_OFF_MESSAGE;
  return e instanceof Error ? e.message : "refused";
}

/** The Metrics of a Workspace that are calculated from offered numbers (spec 0104 decision 13), made through the core's own creation
 * operation as the person who owns them (the Workspace's Owner when the file names none), so every refusal of the core applies to a
 * Showcase too: a switch that is off, a chain, a Workspace that does not accept Offers. Their values are worked out at once. One the
 * core refuses stops the build, with the core's sentence. A run again finds them made and only works the values out again.
 * Nothing leaves the Showcase: the Offers are inside its Organisation and nothing is sent. */
async function makeCalculated(showcase: string, owner: Actor, people: { id: string; email: string }[], c: CompiledWorkspace, names: Map<string, Map<string, string>>, ids: Map<string, string>, unmade: Set<string>, todo: string[]): Promise<void> {
  for (const m of c.calculated) {
    const blocked = formulaOfferedRefs(m.formula).find((r) => unmade.has(r));
    if (blocked) { todo.push(`${c.slug}: the Metric “${m.name.slice(0, 80)}” is not made: the Offer of “${blocked.slice(0, 80)}” was not made.`); continue; }
    const fail = (why: string): never => { throw new ShowcaseRefused(`${c.slug}: the Metric “${m.name}” calculated from offered numbers could not be made: ${why}`); };
    const had = (await getMetrics(owner.workspaceId)).find((x) => x.name === m.name);
    if (had) {
      if (!had.uses_offered_inputs) fail("another Metric of the Workspace has this name.");
      await recomputeCalculatedMetric(had.id);
      continue;
    }
    // The formula as the core reads it: its own Metrics by their stored slug, offered ones as {offered:<id of the Metric in its Workspace>}.
    const refs = new Map<string, string>();
    for (const ref of formulaOfferedRefs(m.formula)) {
      const from = ref.slice(0, ref.indexOf("/")), key = ref.slice(ref.indexOf("/") + 1);
      const source = ids.get(from), name = names.get(from)?.get(key);
      const found = source && name ? await metricByName(source, name) : null;
      if (!found) fail(`“${ref}” was not built.`);
      refs.set(ref, offeredKey(found!.id));
    }
    const mine = await getMetrics(owner.workspaceId);
    const formula = m.formula.replace(/\{([^{}]*)\}/g, (all, k: string) => {
      if (refs.has(k)) return `{${refs.get(k)}}`;
      const own = names.get(c.slug)?.get(k);
      const slug = own === undefined ? undefined : mine.find((x) => x.name === own)?.slug;
      return slug === undefined ? all : `{${slug}}`;
    });
    // Acted as the made-up person who owns it; never as the Runner's own admin or anyone who signs in (see actorOwning).
    const person = m.owner === null ? undefined : people.find((p) => p.id === m.owner);
    let by: Actor | null = null;
    if (person) {
      const email = person.email.toLowerCase().replace(/\.invalid$/i, `.${showcase}.invalid`);
      const { data, error } = await db().from("profiles").select("id").eq("email", email).eq("made_up_in", owner.workspaceId).maybeSingle();
      if (error) throw new Error("The owner of a Metric could not be read.");
      const acting = data ? await actorOwning(owner.workspaceId, data.id as string) : null;
      if (acting && acting.role !== "guest") by = acting;
    }
    if (by === null) { todo.push(`${c.slug}: the Metric “${m.name.slice(0, 80)}” is not made: its owner is not a made-up person of this Showcase.`); continue; }
    try {
      const made = await createDerivedMetric(by, { name: m.name, formula, ...(m.period ? { period: m.period } : {}), ...(m.unit !== null ? { unit: m.unit, format: m.format ?? undefined } : {}), ...(m.polarity ? { polarity: m.polarity } : {}) });
      await recomputeCalculatedMetric(made.id);
    } catch (e) {
      fail(refusalWords(e, await offersAreOn().catch(() => true)));
    }
  }
}

/** The dashboards that hold offered widgets (spec 0100 ticket 11), built after the Offers exist: every widget the import left on such a
 * dashboard is taken off and the declared ones are placed through the core's placing operation as the Workspace's Owner, so the core's
 * own rules and caps apply (never a raw insert). The source Metric of an offered reference is found by the name the file gave it in the
 * source Workspace. Done every run, so a run again puts back what was taken away. A refusal of the core stops the run. */
async function placeOfferedWidgets(owner: Actor, c: CompiledWorkspace, names: Map<string, Map<string, string>>, ids: Map<string, string>): Promise<number> {
  const { data: rows, error } = await db().from("dashboards").select("id, name").eq("workspace_id", owner.workspaceId);
  if (error) throw new Error("The dashboards could not be read.");
  let placed = 0;
  for (const d of c.dashboards) {
    if (!d.placed) continue;
    const dashboard = (rows ?? []).filter((r) => r.name === d.name);
    if (dashboard.length !== 1) throw new ShowcaseRefused(`${c.slug}: the dashboard “${d.name}” is not there once, so its offered widgets cannot be placed.`);
    const dashboardId = dashboard[0]!.id as number;
    // Widgets of own Metrics came with the import in their places; only the stand-in widget (no own widget in the file) and the
    // offered widgets of an earlier run are taken off, so a run again builds the same dashboard.
    const { data: old, error: e1 } = await db().from("widgets").select("id, metric_ids").eq("dashboard_id", dashboardId);
    if (e1) throw new Error("The widgets of a dashboard could not be read.");
    const { data: own } = await db().from("metrics").select("id").eq("workspace_id", owner.workspaceId);
    const mine = new Set((own ?? []).map((m) => m.id as number));
    for (const w of old ?? []) if (d.placeholder || !(w.metric_ids as number[]).every((m) => mine.has(m))) await removeWidget(owner, w.id as number);
    const resolve = async (name: string): Promise<number> => {
      const slash = name.indexOf("/");
      const slug = slash < 0 ? c.slug : name.slice(0, slash), own = slash < 0 ? name : name.slice(slash + 1);
      const workspaceId = ids.get(slug), label = names.get(slug)?.get(own);
      const found = workspaceId && label !== undefined ? await metricByName(workspaceId, label) : null;
      if (!found) throw new ShowcaseRefused(`${c.slug}: the dashboard “${d.name}” draws “${name}”, which was not built.`);
      return found.id;
    };
    const made: { i: string; x: number; y: number; w: number; h: number }[] = [];
    for (const [k, w] of d.widgets.entries()) {
      if (!w.metrics.some((m) => m.includes("/"))) continue;
      const metricIds = await Promise.all(w.metrics.map(resolve));
      try {
        made.push({ i: String(await placeWidget(owner, dashboardId, { type: "spec", template: w.view as never, metricIds })), ...d.placed![k]! });
      } catch (e) {
        throw new ShowcaseRefused(`${c.slug}: the dashboard “${d.name}” could not place widget ${k + 1} (${w.metrics.join(", ")}): ${refusalWords(e, await offersAreOn().catch(() => true))}`);
      }
      placed++;
    }
    if (made.length) await saveLayout(owner, dashboardId, made);
  }
  return placed;
}

/** One Workspace of the file compiled, with the digest it is built from. */
function compileOne(file: ExpandedShowcase, index: number, ctx: CompileContext) {
  const w = file.workspaces[index];
  if (!w) throw new ShowcaseRefused("The file has no such Workspace.");
  const c = compileWorkspace(file, w, ctx);
  // A Workspace that calculates from offered numbers is built again when a Workspace it reads from is: a rebuilt source holds new Metrics,
  // and the calculation would be left reading the old ones (spec 0104 decision 13).
  const from = [...new Set(c.calculated.flatMap((m) => formulaOfferedRefs(m.formula).map((r) => r.slice(0, r.indexOf("/")))))].sort();
  const sources = from.map((slug) => { const sw = file.workspaces.find((x) => x.slug === slug); return sw ? digestOf(compileWorkspace(file, sw, ctx), sw.acceptsOffers === true, sw.offers) : slug; });
  return { w, c, digest: digestOf(c, w.acceptsOffers === true, w.offers, sources) };
}

/** Builds or leaves one Workspace of the file (the unit of one step of the service's job): one unchanged and ready is left as it
 * is, a changed one is built again. `takeOver` says no other run builds this Showcase (the job holds it), so a Workspace a killed
 * step left half-built is taken over at once and not waited for. Installation Admins (or the service's Runner) only. */
export async function applyWorkspace(actor: InstallationActor, showcase: string, file: ExpandedShowcase, ctx: CompileContext, index: number, takeOver = false): Promise<ShowcaseWorkspaceReport> {
  await allowed(actor, showcase);
  const { c, digest } = compileOne(file, index, ctx);
  await ensureOrganisation(showcase, file.organisation.name);
  const had = (await storedWorkspaces(showcase)).get(c.slug);
  if (had && had.ready && had.digest === digest) return { slug: c.slug, id: had.id, action: "unchanged" };
  // A Workspace still being built belongs to another run, unless that run stopped long ago (as for a Practice Workspace).
  if (had && !had.ready && !takeOver && had.importingAt && Date.now() - Date.parse(had.importingAt) < PRACTICE_STALE_MS) {
    throw new ShowcaseRefused("Another run is still building this Showcase.");
  }
  if (had && !(await removeWorkspace(had.id, showcase))) throw new ShowcaseRefused(`The Workspace “${c.slug}” could not be replaced.`);
  // The Organisation goes with its last Workspace: a rebuild of the only one needs it made again.
  const organisationId = await ensureOrganisation(showcase, file.organisation.name);
  let made: string | null = null;
  const at = { step: "starting" };
  try {
    const { id, rangesLeftOut } = await build(actor, showcase, organisationId, c, digest, (x) => (made = x), at);
    return { slug: c.slug, id, action: had ? "rebuilt" : "built", ...(rangesLeftOut > 0 ? { rangesLeftOut } : {}) };
  } catch (e) {
    // Nothing half-made is kept.
    if (made) await removeWorkspace(made, showcase).catch((u) => console.error("A half-made Showcase Workspace could not be deleted:", (u as Error).message));
    throw whereItStopped(c.slug, at.step, e);
  }
}

/** A failure the Runner did not foresee, told with where it was: the Workspace of the file and the kind of thing it was making
 * (the Partner's own words, never an internal name or a row). A refusal that already says what it says passes unchanged, and the
 * cause stays in the app log, cut short, for whoever runs the Installation: the step, the error's name and its first stack line. */
export function whereItStopped(slug: string, step: string, e: unknown): unknown {
  if (e instanceof ShowcaseRefused || e instanceof Refused) return e;
  const err = e instanceof Error ? e : new Error("unknown");
  const line = (err.stack ?? "").split("\n").find((l) => l.trim().startsWith("at "))?.trim().slice(0, 160) ?? "";
  console.error(`Showcase Workspace “${slug}” stopped while ${step}: ${err.name}: ${err.message.slice(0, 200)} ${line}`);
  if (e instanceof Forbidden) return new ShowcaseRefused(`${slug}: a person in the file is not allowed to do what the file asks, while ${step}. Check who owns, submits and sees what in this Workspace.`);
  return new ShowcaseRefused(`${slug}: the build stopped while ${step}, on a problem Ziffr did not expect. Queue it again; if it happens again, tell Ziffr this sentence.`);
}

/** What an apply of the file would do to what stands, without doing it (spec 0102 decision 21, the plan-only pass): per Workspace
 * `built`, `rebuilt` or `unchanged`, by the very comparison `applyWorkspace` makes, and the Workspaces the file no longer lists.
 * Reads only: it compiles the file and looks at the stored Workspaces' digests, writes nothing. No Installation Admin is asked for,
 * because it changes nothing; the caller has already passed the Partner's gate for this Showcase. */
export async function planShowcaseBuild(showcase: string, file: ExpandedShowcase, ctx: CompileContext): Promise<{ workspaces: ShowcaseWorkspaceReport[]; removed: string[] }> {
  assertShowcaseId(showcase);
  const stored = await storedWorkspaces(showcase);
  const workspaces = file.workspaces.map((_, i): ShowcaseWorkspaceReport => {
    const { c, digest } = compileOne(file, i, ctx);
    const had = stored.get(c.slug);
    return { slug: c.slug, id: had?.id ?? "", action: had && had.ready && had.digest === digest ? "unchanged" : had ? "rebuilt" : "built" };
  });
  const listed = new Set(workspaces.map((w) => w.slug));
  return { workspaces, removed: [...stored.keys()].filter((slug) => !listed.has(slug)) };
}

/** The last step of a build: Workspaces the file no longer lists go, then Accepts Offers, the Offers, the offered widgets and the
 * read-back of what stands against the file, which must be equal. `workspaces` is what the earlier steps reported. */
export async function finishApply(actor: InstallationActor, showcase: string, file: ExpandedShowcase, ctx: CompileContext, workspaces: ShowcaseWorkspaceReport[]): Promise<ApplyReport> {
  await allowed(actor, showcase);
  const compiled = file.workspaces.map((w) => ({ w, c: compileWorkspace(file, w, ctx) }));
  const organisationId = await ensureOrganisation(showcase, file.organisation.name);
  const stored = await storedWorkspaces(showcase);
  const report: ApplyReport = { showcase, organisationId, workspaces, offers: 0, todo: [] };
  // Said like the import says it: an allowed range of the file the build did not keep, so the file and the Workspace are not thought equal.
  for (const w of workspaces) if (w.rangesLeftOut) report.todo.push(`${w.slug}: ${w.rangesLeftOut} allowed ${w.rangesLeftOut === 1 ? "range was" : "ranges were"} left off: a Total or Derived Metric takes none, or the range did not fit the Metric's own targets.`);
  const listed = new Set(compiled.map((x) => x.c.slug));
  for (const [slug, s] of stored) if (!listed.has(slug)) await removeWorkspace(s.id, showcase);
  const ids = new Map<string, string>();
  for (const { c } of compiled) {
    const s = stored.get(c.slug);
    if (!s || !s.ready) throw new ShowcaseRefused(`The Workspace “${c.slug}” is not built.`);
    ids.set(c.slug, s.id);
  }
  // Every Workspace stands, so a word the rebuild did not give its person back (the database matches the made-up address) has no
  // person any more: it dies now, and does not come back if a later file names that address again.
  const { error: orphaned } = await db().from("showcase_access_words").update({ revoked_at: new Date().toISOString() }).eq("showcase_id", showcase).is("person_id", null).is("revoked_at", null);
  if (orphaned) throw new Error("The Access Words of the Showcase could not be checked.");

  // Accepts Offers first, then the Offers, each by the Workspace's Owner as the rules say.
  const asOwner = (slug: string): Actor => ({ personId: actor.personId, workspaceId: ids.get(slug)!, role: "owner" });
  for (const { w, c } of compiled) if (w.acceptsOffers === true) await setAcceptsOffers(asOwner(c.slug), true);
  const metricName = new Map(compiled.map(({ c }) => [c.slug, new Map(c.metrics.map((m) => [m.id, m.name]))]));
  const unmade = new Set<string>(); // "<workspace>/<metric id>" of an Offer that is not made, so a calculation over it cannot be either
  for (const { w, c } of compiled) {
    for (const offer of w.offers ?? []) {
      for (const metric of offer.metrics) {
        const found = await metricByName(ids.get(c.slug)!, metricName.get(c.slug)!.get(metric)!);
        if (found === null) continue;
        const by = await actorOwning(ids.get(c.slug)!, found.ownerId);
        if (by === null) {
          report.todo.push(`${c.slug}: Offer from “${metricName.get(c.slug)!.get(metric)!.slice(0, 80)}” not made: its owner is not a made-up person of this Showcase.`);
          unmade.add(`${c.slug}/${metric}`);
          continue;
        }
        for (const to of offer.to) {
          const target = ids.get(to);
          if (!target) continue;
          const made = await makeOffer(by, { metricId: found.id, targetWorkspaceId: target });
          // The switch is the Offer's own, off until the file says so (spec 0104 decision 13); set by the Metric's owner, as the core allows.
          if (offer.allowCalculations === true) await setOfferAllowCalculations(by, made.offerId, true);
          report.offers++;
        }
      }
    }
    for (const k of w.connectors ?? []) report.todo.push(`${c.slug}: connector ${k.kind}${k.note ? ` (${k.note})` : ""} is intent only: the Runner builds none.`);
  }
  // Metrics calculated from offered numbers next: they read Offers that allow it, so every Offer and its switch exist by now.
  for (const { w, c } of compiled) await makeCalculated(showcase, asOwner(c.slug), w.people ?? [], c, metricName, ids, unmade, report.todo);
  // Dashboards of offered widgets last: every Offer to every Workspace exists by now (spec 0100 decision 18).
  for (const { c } of compiled) await placeOfferedWidgets(asOwner(c.slug), c, metricName, ids);
  report.organisationId = organisationId;
  await recordInstallationEvent(actor.personId, "showcase.applied", showcase);
  // The end of every run: what was built is read back and must equal the file; a difference fails the run.
  report.verified = await verifyLive(showcase, file, ctx);
  if (!report.verified.ok) throw new ShowcaseRefused(["The built Showcase does not equal its file:", ...verifyLines(report.verified)].join("\n"));
  // Proposed against built, for a Partner that records it. Never a reason to fail a build; the message names no file content.
  await recordShowcaseKpis(actor, showcase, file).catch(() => console.error("Showcase: the proposed key numbers were not recorded."));
  return report;
}

/** Builds the Showcase of the file; a Workspace already built from the same file today is left as it is, a changed one is
 * built again, a Workspace the file no longer lists is deleted. Then Accepts Offers and the Offers. Installation Admins only.
 * The same steps the service's job runs one call at a time (`applyWorkspace`, `finishApply`). */
export async function applyShowcase(actor: InstallationActor, showcase: string, file: ExpandedShowcase, ctx: CompileContext): Promise<ApplyReport> {
  await allowed(actor, showcase);
  // Compile everything first: a file that cannot be compiled changes nothing.
  file.workspaces.forEach((_, i) => compileOne(file, i, ctx));
  const workspaces: ShowcaseWorkspaceReport[] = [];
  for (let i = 0; i < file.workspaces.length; i++) workspaces.push(await applyWorkspace(actor, showcase, file, ctx, i));
  return finishApply(actor, showcase, file, ctx, workspaces);
}

/** Takes down up to `limit` of the Showcase's Workspaces (the unit of one step of the service's job) and, once none is left, its
 * Organisation. Answers how many went, how many are left and whether the Organisation is gone. Keyed on the Showcase's id only. */
export async function teardownSome(actor: InstallationActor, showcase: string, limit: number, stop?: () => boolean): Promise<{ workspaces: number; left: number; organisation: boolean }> {
  await allowed(actor, showcase);
  const stored = await storedWorkspaces(showcase);
  const had = await organisationOf(showcase);
  let gone = 0;
  for (const s of stored.values()) {
    // `stop`: the job's time is up, so nothing more is written after this point (the next step goes on).
    if (gone >= limit || stop?.()) break;
    if (await removeWorkspace(s.id, showcase)) gone++;
  }
  const left = Math.max(0, stored.size - gone);
  let organisation = false;
  if (left === 0) {
    // An Organisation made for a Showcase goes with its last Workspace (the database does that, as for any Organisation made on
    // the spot), so by now it is usually gone already: that counts as deleted. The explicit step below is for one left empty.
    const rest = had ? await organisationOf(showcase) : null;
    if (had && rest === null) organisation = true;
    else if (rest) {
      const { data, error } = await db().rpc("delete_showcase_organisation", { p_organisation: rest, p_showcase: showcase });
      if (error) throw new Error("The Showcase's Organisation could not be deleted.");
      organisation = data === true;
    }
    await recordInstallationEvent(actor.personId, "showcase.removed", showcase);
  }
  return { workspaces: gone, left, organisation };
}

/** Deletes the Showcase's own Workspaces and its Organisation and nothing else, through the two database steps keyed on the
 * Showcase's id. Answers how many Workspaces went. Installation Admins only. */
export async function teardownShowcase(actor: InstallationActor, showcase: string): Promise<{ workspaces: number; organisation: boolean }> {
  const { workspaces, organisation } = await teardownSome(actor, showcase, Number.POSITIVE_INFINITY);
  // A Showcase taken down for good takes its Access Words with it. A rebuild or reset (`teardownSome`) keeps them.
  const { error } = await db().from("showcase_access_words").delete().eq("showcase_id", showcase);
  if (error) throw new Error("The Showcase's Access Words could not be removed.");
  return { workspaces, organisation };
}

/** Teardown, then apply: ends in the state a first `apply` makes. Installation Admins only. */
export async function resetShowcase(actor: InstallationActor, showcase: string, file: ExpandedShowcase, ctx: CompileContext): Promise<ApplyReport> {
  await teardownSome(actor, showcase, Number.POSITIVE_INFINITY);
  return applyShowcase(actor, showcase, file, ctx);
}

export { ShowcaseRefused, showcasesAreOn };
