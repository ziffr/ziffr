// A Starter Kit that sets up several Workspaces (GLOSSARY: Kit Solution, Starter Kit, Kit Workspace, Position, Offer,
// Workspace Allowance): what installing it would make, installing it all or nothing, and removing it as a whole.
//
// Security: the file is untrusted input and is checked in full on the server (checkSolutionOrPack); everything chosen in the
// browser (people, line names, typed names) is checked again here. Only an Owner or Admin who may create Workspaces in the
// Organisation gets anything. A person put into a role becomes a Member of that one Workspace and of no other. Partner Links'
// addresses never go to the browser before installing, only their titles and host names. If any step fails, every Workspace
// made so far is deleted again; if the server stops in the middle, healStaleSolutions removes the half-install later.
import { priceText, startKitTrial, CONFIRM_TERMS, shownTerms, type ShownTerms } from "./kit-lock";
import { db } from "./db";
import { Forbidden, Refused, type Actor } from "./actor";
import { audit } from "./audit-log";
import { assertManages, installPackReport, type PackOrigin } from "./packs";
import { checkSolutionOrPack, type Pack } from "./pack";
import { createWorkspace } from "./page-data";
import { checkChosenOrganisation } from "./new-workspace-placement";
import { installationIsHosted, organisationOfWorkspaceId } from "./organisations";
import { cloudEnabled } from "./cloud-api";
import { limitHelp } from "./limit-help";
import type { LimitHelp } from "./limit-words";
import { resolveWorkspaceAllowance } from "./workspace-allowance";
import { pickedSolutionTemplates, proposedSolutionShares, type SolutionGrant, type SolutionTemplate } from "./solution-shares";
import { keptOverview } from "@ziffr/pack/comes-from";
import { formulaInputs } from "./formula";
import { packPlaces, type PackPlaces } from "./pack-places";
import { entryInputs } from "./pack-setup-totals";
import { PLACE_WORDS } from "./pack-setup-who";
import { offersAreOn, setAcceptsOffers } from "./accepts-offers";
import { makeOffer } from "./offers";
import { setUpFromPack } from "./pack-setup";
import { planPackSetup } from "./pack-setup-plan";
import { placesNamed, setupPeople, type PackSetupInput } from "./pack-setup-build";
import { deleteWorkspaceWith } from "./unused-workspaces";
import { deleteWorkspaceNow, whyWorkspaceStays } from "./workspace-deletion-request";
import type { MailTransport } from "./mail";
import { personBlockedIn } from "./user-block";

/** The most lines one Repeat of a Kit Workspace is installed with. */
const LINES_MAX = 50;
const UPLOAD: PackOrigin = { source: "upload", signed: false };

type Part = NonNullable<Pack["workspaces"]>[number];

/** One Kit Workspace as the screen lists it before installing. */
export type SolutionWorkspacePlan = {
  key: string; name: string; summary: string;
  metrics: number; dashboards: number; workflows: number;
  /** Its roles: the Positions people are picked for; `repeat` names the Repeat whose lines each have their own;
   * `places` says in words what its Metrics give the role to do (templates add theirs). */
  positions: { key: string; name: string; people: "one" | "several"; repeat: string | null; hint: string; places: string[] }[];
  repeats: { key: string; name: string }[];
  /** Its Dashboard and Workflow Templates; where one scope has several, the installer chooses one or none. */
  templates: SolutionTemplate[];
  /** What its set-up would share with whom, by role; see solution-shares.ts. */
  grants: SolutionGrant[];
};

/** What installing a Kit Solution would do. */
export type SolutionPreview = {
  name: string; version: string; author: string; description: string;
  /** The price words the file carries, shown as text; nothing is charged here. */
  price: string | null; priceDescription: string; trialDays: number | null;
  links: { title: string; description: string; host: string; after: "trial" | "unlock" | null }[];
  workspaces: SolutionWorkspacePlan[];
  offers: { from: string; to: string; metric: string }[];
  /** The person installing, who owns everything and is offered no Share. */
  installer: string;
  /** The people who can be put into a role: the Members of the Workspace installed from. */
  people: { id: string; name: string }[];
  /** How many more Workspaces the Organisation may hold, or null when there is no limit. */
  room: number | null;
  unsigned: boolean;
  /** From the Marketplace: who published it (the id's handle), whether a moderator looked, and where to report it. */
  marketplace?: { id: string; reviewed: boolean; report: string | null };
  /** The price and trial to confirm before installing; only a priced file has them. */
  terms?: ShownTerms;
  assistantTexts: { path: string; text: string }[];
  /** Why this person cannot install it now, or null. */
  blocked: string | null;
  /** Set where `blocked` is the Workspace Allowance: the way out of it. */
  limitHelp?: LimitHelp;
};

/** What the person installing chose. */
export type SolutionChoices = {
  unsigned: boolean; assistantTexts: boolean;
  /** The mark of the price and trial the person confirmed, for a priced kit. */
  terms?: string;
  /** Per Kit Workspace key, the people of each Position of no Repeat. */
  people?: Record<string, { position: string; people: string[] }[]>;
  /** Per Kit Workspace key, the lines of its Repeats, each with the people of its own Positions. */
  lines?: Record<string, { repeat: string; name: string; people?: { position: string; people: string[] }[] }[]>;
  /** Per Kit Workspace key, the ids of the proposed Shares that were ticked; anything not ticked is not shared. */
  shares?: Record<string, string[]>;
  /** Per Kit Workspace key, the "kind:key" of each template chosen where a scope has several. */
  templates?: Record<string, string[]>;
};

/** Where a file is from if it is a Kit Solution: the parsed Pack, or an error naming what is wrong. */
function solutionOf(text: unknown): { pack: Pack & { workspaces: Part[] }; raw: Record<string, unknown>; assistantTexts: { path: string; text: string }[] } {
  const source = typeof text === "string" ? text : "";
  const res = checkSolutionOrPack(source);
  if (!res.ok) throw new Error(`The Starter Kit cannot be installed: ${res.problems[0].path ? `${res.problems[0].path} ` : ""}${res.problems[0].message}`);
  if (!res.pack.workspaces) throw new Error("This Starter Kit sets up no Workspaces of its own; install it on the Starter Kits page.");
  return { pack: res.pack as Pack & { workspaces: Part[] }, raw: JSON.parse(source.replace(/^\uFEFF/, "")) as Record<string, unknown>, assistantTexts: res.assistantTexts };
}

/** Whether a file is a Kit Solution (and passes the check). */
export function isSolutionFile(text: unknown): boolean {
  const res = checkSolutionOrPack(typeof text === "string" ? text : "");
  return res.ok && Boolean(res.pack.workspaces);
}

/** The Organisation new Workspaces go into, after checking that this person may create Workspaces there. */
async function placeFor(actor: Actor): Promise<{ id: string; hosted: boolean }> {
  assertManages(actor);
  const org = await organisationOfWorkspaceId(actor.workspaceId);
  const hosted = await installationIsHosted();
  // On hosted Ziffr only the Organisation's Admins make Workspaces in it (#2105).
  if (hosted) await checkChosenOrganisation(actor.personId, org.id);
  return { id: org.id, hosted };
}

async function roomIn(orgId: string): Promise<number | null> {
  const allowance = await resolveWorkspaceAllowance(orgId);
  if (allowance === null) return null;
  const { data, error } = await db().rpc("organisation_workspace_count", { p_org: orgId });
  if (error || typeof data !== "number") throw new Error("The Workspaces could not be counted.");
  return Math.max(0, allowance - data);
}

const tooManyWorkspaces = (n: number, room: number) =>
  `This Starter Kit makes ${n} Workspaces and ${cloudEnabled() ? "your plan" : "the limit"} has room for ${room} more.`;

/** Why it cannot be installed here now, or null. */
async function blockedFor(actor: Actor, pack: Pack & { workspaces: Part[] }, room: number | null): Promise<string | null> {
  const had = await db().from("solution_installs").select("id, state").eq("workspace_id", actor.workspaceId).eq("pack_id", pack.id).maybeSingle();
  if (had.error) throw new Error("The installed Starter Kits could not be read.");
  if (had.data) return had.data.state === "installed" ? `${pack.name} is installed already.` : `${pack.name} is being installed. If that stopped, try again in ${STALE_MINUTES} minutes.`;
  const n = pack.workspaces.length;
  if (room !== null && n > room) return tooManyWorkspaces(n, room);
  if (pack.offers?.length && !(await offersAreOn())) return "This Starter Kit shares numbers between its Workspaces, and Offers are not available here yet.";
  return null;
}

async function members(actor: Actor) {
  return [...(await setupPeople(actor)).values()].filter((p) => p.kind === "member");
}

/** The price as words; the file's amount counts the currency's smallest unit. */
const words = (places: ReadonlySet<keyof typeof PLACE_WORDS> | undefined) => [...(places ?? [])].map((p) => PLACE_WORDS[p]);

/** The places a part's Positions name, read off its file. */
const placesOfPart = (w: Part): PackPlaces | null => packPlaces(w as unknown as Parameters<typeof packPlaces>[0], () => "");

/** Its Dashboard and Workflow Templates, each with what every Position gets to do when it is made. */
function templatesOf(w: Part): SolutionTemplate[] {
  const placed = placesOfPart(w);
  const list = (kind: SolutionTemplate["kind"], items: { key: string; per?: string; template: { name?: unknown; steps?: { type: string }[] } }[]) => items.map((x): SolutionTemplate => {
    const uses = kind === "dashboard"
      ? placesNamed([], placed?.dashboards.filter((d) => d.key === x.key) ?? [], [])
      : placesNamed([], [], [{ placed: placed?.workflows.find((f) => f.key === x.key), steps: (x.template.steps ?? []).filter((s) => s.type !== "tell") }]);
    return { kind, key: x.key, name: String(x.template.name ?? x.key), repeat: x.per ?? null, places: Object.fromEntries([...uses].map(([k, p]) => [k, words(p)])) };
  });
  return [...list("dashboard", (w.contents.dashboards ?? []) as never), ...list("workflow", (w.contents.workflows ?? []) as never)];
}

/** Per entry key, the Repeats that need a line for the entry to be made: its own, and those of what it is computed from. */
function needsOf(w: Part): Map<string, string[]> {
  const entries = new Map((w.contents.metrics ?? []).map((m) => [m.key, m]));
  const needs = new Map<string, string[]>();
  const of = (key: string, seen: ReadonlySet<string>): string[] => {
    const m = entries.get(key);
    if (!m || seen.has(key)) return [];
    if (!needs.has(key)) {
      const formula = typeof m.metric.formula === "string" ? m.metric.formula : null;
      const inputs = entryInputs({ formula, total: m.total }, formulaInputs);
      needs.set(key, [...new Set([...(m.per === undefined ? [] : [m.per]), ...inputs.flatMap((i) => of(i, new Set([...seen, key])))])]);
    }
    return needs.get(key)!;
  };
  for (const key of entries.keys()) of(key, new Set());
  return needs;
}

/** What installing an uploaded file would do, or null for one that sets up no Workspaces of its own. Who asks is checked
 * before the file is read at all. */
export async function previewSolutionFile(actor: Actor, text: unknown): Promise<SolutionPreview | null> {
  assertManages(actor);
  return isSolutionFile(text) ? previewSolution(actor, text) : null;
}

/** What installing the file would do; nothing is written. */
export async function previewSolution(actor: Actor, text: unknown, from?: { signed: true }): Promise<SolutionPreview> {
  const org = await placeFor(actor);
  const { pack, assistantTexts } = solutionOf(text);
  await healStaleSolutions({ workspaceId: actor.workspaceId, packId: pack.id });
  const [room, people, terms] = await Promise.all([roomIn(org.id), members(actor), shownTerms(actor.workspaceId, pack, false)]);
  const entries = new Map(pack.workspaces.map((w) => [w.key, new Map((w.contents.metrics ?? []).map((m) => [m.key, String(m.metric.name ?? m.key)]))]));
  const names = new Map(pack.workspaces.map((w) => [w.key, w.name]));
  const blocked = await blockedFor(actor, pack, room);
  return {
    name: pack.name, version: pack.version, author: pack.author.name, description: pack.summary ?? "",
    price: priceText(pack.price), priceDescription: pack.price_description ?? "", trialDays: pack.trial_days ?? null,
    links: (pack.partner_links ?? []).map((l) => ({ title: l.title, description: l.description ?? "", host: new URL(l.url).host, after: l.opens ?? null })),
    workspaces: pack.workspaces.map((w) => { const places = placesOfPart(w); const uses = placesNamed(places?.metrics ?? [], [], []); return {
      key: w.key, name: w.name, summary: w.summary ?? "",
      metrics: w.contents.metrics?.length ?? 0, dashboards: w.contents.dashboards?.length ?? 0, workflows: w.contents.workflows?.length ?? 0,
      positions: (w.positions ?? []).map((p) => ({ key: p.key, name: p.name, people: p.people, repeat: p.per ?? null, hint: p.hint ?? "", places: words(uses.get(p.key)) })),
      repeats: (w.repeats ?? []).map((r) => ({ key: r.key, name: r.name })),
      templates: templatesOf(w),
      grants: grantsOf(w),
    }; }),
    installer: actor.personId,
    offers: (pack.offers ?? []).map((o) => ({ from: names.get(o.from) ?? o.from, to: names.get(o.to) ?? o.to, metric: entries.get(o.from)?.get(o.metric) ?? o.metric })),
    people: people.map((p) => ({ id: p.id, name: p.name })),
    room, unsigned: !from?.signed, assistantTexts, ...(terms ? { terms } : {}),
    blocked,
    ...(room !== null && blocked === tooManyWorkspaces(pack.workspaces.length, room) ? { limitHelp: await limitHelp(actor) } : {}),
  };
}

/** The file of one Kit Workspace on its own: what the file says of the whole, with that Workspace's part. */
function partFile(raw: Record<string, unknown>, key: string): string {
  const without = (from: Record<string, unknown>, keys: string[]) => Object.fromEntries(Object.entries(from).filter(([k]) => !keys.includes(k)));
  const part = (raw.workspaces as Record<string, unknown>[]).find((w) => w.key === key)!;
  const whole = without(raw, ["workspaces", "offers", "partner_links", "price", "price_description", "trial_days"]);
  const own = without(part, ["key", "name", "summary"]);
  return JSON.stringify({ ...whole, ...own });
}

/** The people of each Position of no Repeat: those picked, else the person installing. */
function filled(w: Part, repeat: string | null, chosen: { position: string; people: string[] }[] | undefined, actor: Actor, allowed: { has(id: string): boolean }) {
  return (w.positions ?? []).filter((p) => (p.per ?? null) === repeat).map((p) => {
    const given = Array.isArray(chosen) ? chosen.find((c) => c?.position === p.key)?.people : undefined;
    const ids = [...new Set((Array.isArray(given) ? given.slice(0, 21) : []).map(String).filter(Boolean))];
    if (ids.some((id) => !allowed.has(id))) throw new Forbidden("Pick Members of this Workspace.");
    return { position: p.key, people: ids.length ? ids : [actor.personId] };
  });
}

/** What Set up is given for one Kit Workspace. A Repeat without lines leaves out what is made once for each line and
 * what is computed from it. */
function setUpInput(w: Part, choices: SolutionChoices, actor: Actor, allowed: { has(id: string): boolean }): PackSetupInput {
  const given = Array.isArray(choices.lines?.[w.key]) ? choices.lines![w.key].slice(0, LINES_MAX * 5 + 1) : [];
  if (given.length > LINES_MAX * 5) throw new Error("List fewer lines.");
  const lines = given.map((l) => ({ repeat: String(l?.repeat), name: String(l?.name ?? ""), people: filled(w, String(l?.repeat), l?.people, actor, allowed) }));
  const repeated = new Set(lines.map((l) => l.repeat));
  const needs = needsOf(w);
  const made = (key: string) => (needs.get(key) ?? []).every((r) => repeated.has(r));

  const templates = templatesOf(w);
  const ticked = Array.isArray(choices.templates?.[w.key]) ? choices.templates![w.key]!.slice(0, 101).map(String) : [];
  const chosen = new Set(ticked);
  const picked = pickedSolutionTemplates(templates, chosen);
  if (ticked.some((id) => !templates.some((t) => `${t.kind}:${t.key}` === id)) || picked.some((t) => picked.some((x) => x !== t && x.kind === t.kind && x.repeat === t.repeat))) throw new Error("Pick at most one of this Starter Kit's templates for each.");
  // A Slot that suggests an entry left out could not be filled.
  const empty = new Set((w.contents.dashboards ?? []).filter((d) => ((d.template as { slots?: { suggests?: string }[] }).slots ?? []).some((s) => s.suggests && !made(s.suggests))).map((d) => d.key));
  const keys = (kind: SolutionTemplate["kind"], inRepeat: boolean) => picked.filter((t) => t.kind === kind && (t.repeat !== null) === inRepeat && (!inRepeat || repeated.has(t.repeat!)) && !(kind === "dashboard" && empty.has(t.key))).map((t) => t.key);
  // Where no Position names the Approvers, the one Approver asked for is the person installing: nobody else is there yet.
  const flow = (key: string) => {
    const steps = ((w.contents.workflows ?? []).find((x) => x.key === key)!.template as { steps: { type: string; approvers?: number; by?: string[] }[] }).steps.filter((s) => s.type === "approve");
    return { key, ...(steps.every((s) => !s.by) && steps.reduce((n, s) => n + (s.approvers ?? 0), 0) === 1 ? { approvers: [actor.personId] } : {}) };
  };
  const [dashboard] = keys("dashboard", false);
  const [workflow] = keys("workflow", false);
  return {
    metrics: (w.contents.metrics ?? []).map((m) => m.key).filter(made),
    ...(dashboard ? { dashboard: { key: dashboard } } : {}),
    ...(workflow ? { workflow: flow(workflow) } : {}),
    lineDashboards: keys("dashboard", true).map((key) => ({ key })),
    lineWorkflows: keys("workflow", true).map(flow),
    people: filled(w, null, choices.people?.[w.key], actor, allowed),
    lines,
  };
}

/** Deletes a Workspace an install made; its people stay. False when it is still there; a failure is logged and does not
 * stop the rest. */
async function undo(personId: string, workspaceId: string): Promise<boolean> {
  try {
    return await deleteWorkspaceWith(workspaceId, () => db().rpc("delete_workspace_now", { p_workspace: workspaceId, p_person: personId }), true);
  } catch (e) {
    console.error(`Solution install: Workspace ${workspaceId} could not be removed again (${(e as Error).name})`);
    return false;
  }
}

/** How long an install may stay unfinished before it counts as stopped. Each Workspace made restarts it. */
const STALE_MINUTES = 30;

/** Removes half-installs that stopped (the server went away): their Workspaces, then the record. A job and the next try
 * to install call it. Takes no Actor: it only ever deletes what an unfinished install made, as its installer. Each
 * record is first claimed ('removing') in one statement, which an install that is still running or has just finished
 * does not match and after which it cannot finish. A Workspace that may not be deleted keeps the record, and a later
 * run takes it again. Answers how many records went. */
export async function healStaleSolutions(only?: { workspaceId: string; packId: string }, now = new Date()): Promise<number> {
  const before = new Date(now.getTime() - STALE_MINUTES * 60_000).toISOString();
  let stale = db().from("solution_installs").select("id").in("state", ["installing", "removing"]).lt("installed_at", before);
  if (only) stale = stale.eq("workspace_id", only.workspaceId).eq("pack_id", only.packId);
  const { data, error } = await stale.limit(20);
  if (error) throw new Error("The unfinished Starter Kits could not be read.");
  let gone = 0;
  for (const { id } of data ?? []) {
    // While 'removing', installed_at says when it was claimed.
    const claim = await db().from("solution_installs").update({ state: "removing", installed_at: now.toISOString() }).eq("id", id).in("state", ["installing", "removing"]).lt("installed_at", before).select("installed_by").maybeSingle();
    if (claim.error || !claim.data) continue;
    // Read after the claim: the install adds no Workspace to a record it can no longer refresh.
    const made = await db().from("solution_workspaces").select("workspace_id").eq("solution_id", id);
    if (made.error) continue;
    const by = claim.data.installed_by as string | null;
    let all = true;
    for (const w of made.data) if (!by || !(await undo(by, w.workspace_id as string))) all = false;
    if (!all) { console.error(`Solution install ${id}: a half-install could not be removed completely.`); continue; }
    const removed = await db().from("solution_installs").delete().eq("id", id).eq("state", "removing");
    if (!removed.error) gone++;
  }
  return gone;
}

/** Says the install is still running, which restarts STALE_MINUTES; fails when its record was claimed for removal. */
async function stillInstalling(solutionId: number): Promise<void> {
  const { data, error } = await db().from("solution_installs").update({ installed_at: new Date().toISOString() }).eq("id", solutionId).eq("state", "installing").select("id");
  if (error || !data.length) throw new Error("The Starter Kit could not be installed.");
}

/** The viewers and editors a part names, by Position: of its entries and of its Dashboard Templates. */
function grantsOf(w: Part): SolutionGrant[] {
  type Item = { key: string; per?: string; viewers?: string[]; editors?: string[]; submitters?: string[]; metric?: { name?: unknown }; template?: { name?: unknown; slots?: { suggests?: string }[] } };
  const elsewhere = new Set(keptOverview(w as unknown as Parameters<typeof keptOverview>[0]).numbers.filter((n) => n.by === "system" || n.by === "target").map((n) => n.key));
  const needs = needsOf(w);
  const grant = (object: SolutionGrant["object"]) => (x: Item): SolutionGrant => ({
    object, key: x.key, name: String(x.metric?.name ?? x.template?.name ?? x.key), repeat: x.per ?? null,
    editors: x.editors ?? [], viewers: x.viewers ?? [], submitters: x.submitters ?? [], typed: !elsewhere.has(x.key),
    needs: [...new Set(object === "metric" ? needs.get(x.key) ?? [] : [...(x.per === undefined ? [] : [x.per]), ...(x.template?.slots ?? []).flatMap((s) => (s.suggests ? needs.get(s.suggests) ?? [] : []))])],
  });
  return [...((w.contents.metrics ?? []) as Item[]).map(grant("metric")), ...((w.contents.dashboards ?? []) as Item[]).map(grant("dashboard"))];
}

/** Installs a Kit Solution: its Workspaces in the same Organisation, each part installed and set up, the people put into
 * their roles, and the Offers between them. All or nothing. */
export async function installSolution(actor: Actor, text: unknown, choices: SolutionChoices, from?: PackOrigin): Promise<{ solutionId: number; workspaces: { id: string; name: string }[] }> {
  const org = await placeFor(actor);
  const { pack, raw, assistantTexts } = solutionOf(text);
  // `from` is set by the Marketplace module alone, after it checked the signature; never pass a caller's value.
  if (!from?.signed && !choices?.unsigned) throw new Error("Confirm that you install a file the Marketplace did not check.");
  if (assistantTexts.length && !choices.assistantTexts) throw new Error("Confirm that you read the texts aimed at assistants first.");
  // The parts carry no price, so the whole kit's terms are held here.
  const terms = await shownTerms(actor.workspaceId, pack, false);
  if (terms && choices.terms !== terms.mark) throw new Refused(CONFIRM_TERMS);
  await healStaleSolutions({ workspaceId: actor.workspaceId, packId: pack.id });
  const blocked = await blockedFor(actor, pack, await roomIn(org.id));
  if (blocked) throw new Refused(blocked);
  const allowed = new Map((await members(actor)).map((p) => [p.id, p.name]));
  // Everything chosen is checked before anything is made.
  const parts = pack.workspaces.map((w) => ({ w, file: partFile(raw, w.key), input: setUpInput(w, choices, actor, allowed) }));

  const claim = await db().from("solution_installs").insert({ workspace_id: actor.workspaceId, pack_id: pack.id, version: pack.version, name: pack.name, installed_by: actor.personId }).select("id").single();
  if (claim.error || !claim.data) throw new Refused(claim.error?.code === "23505" ? `${pack.name} is installed already.` : "The Starter Kit could not be installed; nothing was added.");
  const solutionId = Number(claim.data.id);
  const made = new Map<string, { id: string; name: string; metrics: { key: string; id: number }[] }>();
  try {
    for (const { w, file, input } of parts) {
      const entry = { id: "", name: w.name, metrics: [] as { key: string; id: number }[] };
      // Noted at once, so that a half-install can be found and removed.
      const id = await createWorkspace(actor.personId, w.name, org.hosted ? org.id : undefined, undefined, async (workspaceId) => {
        entry.id = workspaceId;
        made.set(w.key, entry);
        await stillInstalling(solutionId);
        const noted = await db().from("solution_workspaces").insert({ solution_id: solutionId, workspace_id: workspaceId, kit_key: w.key });
        if (noted.error) throw new Error("The Starter Kit could not be installed.");
      });
      await stillInstalling(solutionId);
      // The Organisation may have paused this person (Organisation Block): nothing is then set up as them.
      if (await personBlockedIn(actor.personId, id)) throw new Refused("You are paused in this Organisation; nothing was added.");
      const there: Actor = { personId: actor.personId, workspaceId: id, role: "owner" };
      // Only the people put into a role here become Members, of this Workspace alone.
      const joiners = [...new Set([...(input.people ?? []), ...(input.lines ?? []).flatMap((l) => l.people ?? [])].flatMap((p) => p.people))].filter((p) => p !== actor.personId);
      if (joiners.length) {
        const joined = await db().from("memberships").insert(joiners.map((user_id) => ({ workspace_id: id, user_id, role: "member" })));
        if (joined.error) throw new Error("The people could not be added.");
      }
      for (const id of joiners) await audit(there, { kind: "member.added_by_solution", object: { type: "person", id, name: allowed.get(id)! }, details: { pack: pack.id, version: pack.version } });
      const installed = await installPackReport(there, file, from ?? UPLOAD, { unsigned: choices.unsigned, assistantTexts: choices.assistantTexts });
      const ticked = new Set(Array.isArray(choices.shares?.[w.key]) ? choices.shares![w.key]!.map(String) : []);
      const notProposed = "A Share you ticked is not part of what would be set up. Look at the list again.";
      if (input.metrics.length || input.dashboard || input.workflow || input.lineDashboards?.length || input.lineWorkflows?.length) {
        const plan = await planPackSetup(there, installed.id, input);
        // Only what the screen showed and the person ticked: a Share that shows more than the screen said is left out.
        const boards = new Set([input.dashboard, ...(input.lineDashboards ?? [])].map((d) => d?.key));
        const grants = grantsOf(w).filter((g) => g.object === "metric" || boards.has(g.key));
        const shown = new Map(proposedSolutionShares({ positions: (w.positions ?? []).map((p) => ({ key: p.key, repeat: p.per ?? null })), grants }, input.people ?? [], input.lines ?? [], actor.personId).map((s) => [s.id, s]));
        const shares = plan.shares.filter((s) => ticked.has(s.id) && shown.has(s.id) && (!s.showsMore || shown.get(s.id)!.showsMore)).map((s) => s.id);
        if (shares.length !== ticked.size) throw new Error(notProposed);
        const result = await setUpFromPack(there, installed.id, { ...input, shares });
        entry.metrics = result.metrics.map((m) => ({ key: m.key, id: m.id }));
      } else if (ticked.size) throw new Error(notProposed);
    }
    for (const to of new Set((pack.offers ?? []).map((o) => o.to))) await setAcceptsOffers({ personId: actor.personId, workspaceId: made.get(to)!.id, role: "owner" }, true);
    for (const offer of pack.offers ?? []) {
      const from = made.get(offer.from)!;
      // An entry of a Repeat without lines makes no Metric yet, so there is none to offer.
      for (const m of from.metrics.filter((x) => x.key === offer.metric)) {
        await makeOffer({ personId: actor.personId, workspaceId: from.id, role: "owner" }, { metricId: m.id, targetWorkspaceId: made.get(offer.to)!.id });
      }
    }
    await startKitTrial([...made.values()].map((w) => w.id), pack);
    const done = await db().from("solution_installs").update({ state: "installed" }).eq("id", solutionId).eq("state", "installing").select("id");
    if (done.error || !done.data.length) throw new Error("The Starter Kit could not be installed.");
  } catch (e) {
    let all = true;
    for (const w of made.values()) all = (await undo(actor.personId, w.id)) && all;
    // Where a Workspace stayed, the record stays too, for healStaleSolutions to try again.
    if (all) await db().from("solution_installs").delete().eq("id", solutionId);
    throw new Refused(`Nothing was added. ${(e as Error).message}`);
  }
  await audit(actor, { kind: "pack.solution_installed", object: { type: "pack", id: String(solutionId), name: pack.name }, details: { pack: pack.id, version: pack.version, workspaces: made.size } });
  return { solutionId, workspaces: [...made.values()].map(({ id, name }) => ({ id, name })) };
}

/** One installed Kit Solution, as the Workspace it was installed from or one of its own Workspaces sees it. */
export type InstalledSolution = {
  id: number; packId: string; name: string; version: string; installedAt: string;
  /** Only the Workspaces the asking person belongs to are named. */
  workspaces: { id: string; name: string; owner: boolean }[];
  others: number;
};

async function solutionRows(actor: Actor) {
  assertManages(actor);
  const here = await db().from("solution_workspaces").select("solution_id").eq("workspace_id", actor.workspaceId);
  const from = await db().from("solution_installs").select("id").eq("workspace_id", actor.workspaceId);
  if (here.error || from.error) throw new Error("The installed Starter Kits could not be read.");
  const ids = [...new Set([...(here.data ?? []).map((r) => Number(r.solution_id)), ...(from.data ?? []).map((r) => Number(r.id))])];
  if (!ids.length) return [];
  const { data, error } = await db().from("solution_installs").select("id, pack_id, name, version, installed_at, solution_workspaces(workspace_id, workspaces(name))").eq("state", "installed").in("id", ids).order("id");
  if (error) throw new Error("The installed Starter Kits could not be read.");
  return (data ?? []) as unknown as { id: number; pack_id: string; name: string; version: string; installed_at: string; solution_workspaces: { workspace_id: string; workspaces: { name: string } | null }[] }[];
}

/** The installed Kit Solutions of this Workspace (Owners and Admins). */
export async function listSolutions(actor: Actor): Promise<InstalledSolution[]> {
  const rows = await solutionRows(actor);
  if (!rows.length) return [];
  const mine = await db().from("memberships").select("workspace_id, role").eq("user_id", actor.personId);
  if (mine.error) throw new Error("The installed Starter Kits could not be read.");
  const roles = new Map((mine.data ?? []).map((m) => [m.workspace_id as string, m.role as string]));
  return rows.map((r) => {
    const known = r.solution_workspaces.filter((w) => roles.has(w.workspace_id));
    return {
      id: Number(r.id), packId: r.pack_id, name: r.name, version: r.version, installedAt: r.installed_at,
      workspaces: known.map((w) => ({ id: w.workspace_id, name: w.workspaces?.name ?? "", owner: roles.get(w.workspace_id) === "owner" })),
      others: r.solution_workspaces.length - known.length,
    };
  });
}

/** Removes a Kit Solution as a whole: every Workspace it made is deleted, each confirmed by typing its name, as when
 * deleting a Workspace. The person must be an Owner of all of them. The Workspace it was installed from, and people's
 * accounts, are kept. Everything is checked before the first Workspace goes. */
export async function removeSolution(actor: Actor, solutionId: number, typed: Record<string, string>, transport?: MailTransport): Promise<void> {
  const row = (await solutionRows(actor)).find((r) => Number(r.id) === Number(solutionId));
  if (!row) throw new Forbidden("That Starter Kit is not installed here.");
  const ids = row.solution_workspaces.map((w) => w.workspace_id);
  const mine = await db().from("memberships").select("workspace_id").eq("user_id", actor.personId).eq("role", "owner").in("workspace_id", ids);
  if (mine.error || (mine.data ?? []).length !== ids.length) throw new Forbidden("Only an Owner of every Workspace of this Starter Kit can remove it.");
  if (ids.includes(actor.workspaceId)) throw new Refused("Switch to the Workspace you installed it from: you are in one of the Workspaces that would be deleted.");
  for (const w of row.solution_workspaces) {
    if (String(typed?.[w.workspace_id] ?? "").trim() !== (w.workspaces?.name ?? "").trim()) throw new Refused(`Type the name of ${w.workspaces?.name ?? "each Workspace"} to delete it.`);
    const why = await whyWorkspaceStays(w.workspace_id);
    if (why) throw new Refused(why);
  }
  for (const w of row.solution_workspaces) await deleteWorkspaceNow({ personId: actor.personId, workspaceId: w.workspace_id, role: "owner" }, typed[w.workspace_id], transport);
  const gone = await db().from("solution_installs").delete().eq("id", Number(row.id));
  if (gone.error) throw new Error("The record of the Starter Kit could not be removed.");
  await audit(actor, { kind: "pack.solution_removed", object: { type: "pack", id: String(row.id), name: row.name }, details: { pack: row.pack_id, version: row.version, workspaces: ids.length } });
}
