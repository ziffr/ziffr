// Testing a Pack safely (GLOSSARY: Developer tools, Practice Workspace, Pack): a Pack file is installed into the actor's
// own Practice Workspace, set up with the preselected answers and filled with made-up numbers, and can be removed
// again. Takes the Actor first.
// Only installs that testing made (marked `test_copy`) are listed, replaced or removed; a kit the person set up
// themselves is never touched.
// SECURITY: every write is made in the Practice Workspace that was made for this person, as its Owner, never in the
// Workspace they are in. It is found from the person alone; no Workspace id is taken from the browser. Practice
// Workspaces send nothing. The file is untrusted and goes through the same checks as any install.
import { Forbidden, Refused, type Actor } from "./actor";
import { deleteDashboard } from "./dashboard-deletion";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { deleteDeck } from "./decks";
import { deleteMetric, metricsHeldFromOutside } from "./metrics";
import { checkPack } from "./pack";
import { wordsForPeople } from "./pack-setup";
import { startOptions, startPackStep } from "./pack-start";
import { defaultChoices, startSteps, type StartChoices } from "./pack-start-steps";
import { readUninstall, uninstallPack } from "./pack-updates";
import { blockedFor, installPackFile, listInstalledPacks } from "./packs";
import { fillSetUpNumbers } from "./practice-fill";
import { practiceFor } from "./practice";
import { openRows } from "./sealed-columns";
import { makePracticeWorkspace, practiceWorkspaceStatus } from "./practice-workspace";
import { deleteWorkflow } from "./workflows";

/** A test copy in the Practice Workspace: an installed Pack and what its set-up made there. */
export type PackTestCopy = { installId: number; name: string; version: string; metrics: number; dashboards: number; decks: number; workflows: number };

/** How a test went. `problems` are mistakes in the file or why nothing was installed; `notes` are what the set-up could not
 * do; `assistantTexts` are the file's texts aimed at assistants, which the person is shown as plain text. */
export type PackTestResult = { problems: string[]; notes: string[]; assistantTexts: { path: string; text: string }[]; copy: PackTestCopy | null; workspaceId: string | null };

/** Said for a file with a price: a test starts no Kit Trial, and installing a priced kit would. */
export const PRICED_NOT_TESTED = "A Starter Kit with a price cannot be tested, because installing it starts a Kit Trial. Test a copy of the file without its price.";

const STEPS_MAX = 40;

/** Who may test: a signed-in person who is not a Guest, outside the demo. */
function assertTests(actor: Actor) {
  refuseInDemo(actor);
  if (actor.key || actor.role === "guest") throw new Forbidden("Testing Starter Kits is for people who use the Workspace.");
}

/** The person's own Practice Workspace as an Actor, or null where they have none that is ready. */
async function practiceActor(actor: Actor): Promise<Actor | null> {
  const own = await practiceWorkspaceStatus(actor.personId);
  if (!own?.ready || (await practiceFor(own.id)) !== actor.personId) return null;
  return { personId: actor.personId, workspaceId: own.id, role: "owner" };
}

/** Ziffr's own words for an error; anything else (a database's or a provider's text) goes to the log. */
function failure(e: unknown): string {
  const words = e instanceof Refused ? e.message : wordsForPeople(e);
  if (!words) console.error("Testing a Starter Kit stopped:", e);
  return words ?? "It could not be done.";
}

/** The ids of the installs that testing made in the Practice Workspace. */
async function testCopyIds(practice: Actor): Promise<Set<number>> {
  const { data, error } = await db().from("pack_installs").select("id").eq("workspace_id", practice.workspaceId).eq("test_copy", true);
  if (error) throw new Error("The test copies could not be read.");
  return new Set((data ?? []).map((r) => Number(r.id)));
}

/** The test copies installed in the Practice Workspace; never a kit the person set up there themselves. */
async function testCopies(practice: Actor) {
  const [marked, installed] = await Promise.all([testCopyIds(practice), listInstalledPacks(practice)]);
  return installed.filter((p) => marked.has(p.id));
}

async function madeBy(practice: Actor, installId: number) {
  const { data: setups, error } = await db().from("pack_setups").select("id").eq("workspace_id", practice.workspaceId).eq("install_id", installId);
  if (error) throw new Error("The test copy could not be read.");
  if (!setups?.length) return [];
  const { data, error: unread } = await db().from("pack_setup_items").select("kind, object_id").eq("workspace_id", practice.workspaceId).in("setup_id", setups.map((s) => s.id as number));
  if (unread) throw new Error("The test copy could not be read.");
  return (data ?? []) as { kind: "metric" | "dashboard" | "workflow" | "deck"; object_id: number }[];
}

async function copyOf(practice: Actor, p: { id: number; name: string; version: string }): Promise<PackTestCopy> {
  const items = await madeBy(practice, p.id);
  const count = (kind: string) => new Set(items.filter((i) => i.kind === kind).map((i) => i.object_id)).size;
  return { installId: p.id, name: p.name, version: p.version, metrics: count("metric"), dashboards: count("dashboard"), decks: count("deck"), workflows: count("workflow") };
}

/** The test copies in the actor's own Practice Workspace: the Packs installed there from a file. */
export async function listPackTestCopies(actor: Actor): Promise<{ workspaceId: string | null; copies: PackTestCopy[] }> {
  assertTests(actor);
  const practice = await practiceActor(actor);
  if (!practice) return { workspaceId: null, copies: [] };
  const copies = await testCopies(practice);
  return { workspaceId: practice.workspaceId, copies: await Promise.all(copies.map((p) => copyOf(practice, p))) };
}

/**
 * Installs a Pack file into the actor's own Practice Workspace (made first where they have none), sets it up with the
 * preselected answers and fills it with made-up numbers.
 */
export async function testPack(actor: Actor, text: unknown): Promise<PackTestResult> {
  assertTests(actor);
  const checked = checkPack(typeof text === "string" ? text : "");
  if (!checked.ok) return { problems: checked.problems.map((p) => `${p.path ? `${p.path}: ` : ""}${p.message}`), notes: [], assistantTexts: [], copy: null, workspaceId: null };
  const assistantTexts = checked.assistantTexts.map(({ path, text: t }) => ({ path, text: t }));
  const stopped = (why: string, workspaceId: string | null): PackTestResult => ({ problems: [why], notes: [], assistantTexts, copy: null, workspaceId });
  if (checked.pack.price) return stopped(PRICED_NOT_TESTED, null);
  let practice = await practiceActor(actor);
  if (!practice) {
    await makePracticeWorkspace({ personId: actor.personId });
    practice = await practiceActor(actor);
    if (!practice) throw new Refused("Your Nordwind Workspace is being made. Try again in a moment.");
  }
  // Everything that can refuse is asked before anything of an earlier test is deleted.
  const [marked, installed] = await Promise.all([testCopyIds(practice), listInstalledPacks(practice)]);
  const same = installed.filter((p) => p.packId === checked.pack.id);
  const own = same.find((p) => !marked.has(p.id));
  if (own) return stopped(`Your Nordwind Workspace has “${own.name}” already, set up outside a test. Nothing was changed. Uninstall it there first, or give your file another id.`, practice.workspaceId);
  const earlier = same[0];
  try {
    const freed = earlier ? await mayRemoveCopy(practice, earlier.id) : undefined;
    const blocked = await blockedFor(practice, checked.pack, freed);
    if (blocked) return stopped(blocked, practice.workspaceId);
    // An earlier test of the same Pack goes first, so what is seen is what the file says now.
    if (earlier) await removeCopy(practice, earlier.id);
  } catch (e) {
    return stopped(failure(e), practice.workspaceId);
  }
  let installId: number;
  try {
    installId = await installPackFile(practice, text as string, { unsigned: true, assistantTexts: true });
    const { error } = await db().from("pack_installs").update({ test_copy: true }).eq("id", installId).eq("workspace_id", practice.workspaceId);
    if (error) {
      await uninstallPack(practice, installId);
      throw new Error("The test copy could not be installed; nothing was added.");
    }
  } catch (e) {
    return stopped(failure(e), practice.workspaceId);
  }
  const notes: string[] = [];
  try {
    await setUpCopy(practice, installId, notes);
    let next = 0;
    for (let i = 0; i < STEPS_MAX * 10; i++) {
      const step = await fillSetUpNumbers(practice, installId, next);
      if (step.done) break;
      next = step.next;
    }
  } catch (e) {
    notes.push(failure(e));
  }
  const made = (await listInstalledPacks(practice)).find((p) => p.id === installId)!;
  return { problems: [], notes, assistantTexts, copy: await copyOf(practice, made), workspaceId: practice.workspaceId };
}

async function setUpCopy(practice: Actor, installId: number, notes: string[]) {
  const ref = { install: installId };
  const options = await startOptions(practice, ref);
  const steps = startSteps(options.declarations, options.room);
  const lines = steps.flatMap((s) => (s.step === "lines" ? [{ repeat: s.repeat, person: { who: "me" as const } }] : []));
  const choices: StartChoices = { ...defaultChoices(steps), lines, confirmed: { assistantTexts: true } };
  let step = await startPackStep(practice, ref, choices);
  for (let i = 0; !step.done && i < STEPS_MAX; i++) step = await startPackStep(practice, ref, choices, step.run);
  if (step.done) for (const left of step.result.leftOut) notes.push(`${left.name}: ${left.why}`);
  else notes.push("The set-up did not finish. Open the Nordwind Workspace to finish it.");
}

const idsOf = (items: Awaited<ReturnType<typeof madeBy>>, kind: string) => [...new Set(items.filter((i) => i.kind === kind).map((i) => Number(i.object_id)))].sort((a, b) => b - a);

/** Refuses before anything is deleted where the copy cannot go whole; answers what removing it gives back. */
async function mayRemoveCopy(practice: Actor, installId: number) {
  const items = await madeBy(practice, installId);
  const held = await metricsHeldFromOutside(practice, { metrics: idsOf(items, "metric"), dashboards: idsOf(items, "dashboard"), decks: idsOf(items, "deck") });
  if (held) throw new Refused(`The earlier test copy cannot be removed, so nothing was changed. ${held}`);
  const plan = await readUninstall(practice, installId);
  if (plan.blocked) throw new Refused(plan.blocked);
  const gone = (...kinds: string[]) => plan.remove.filter((r) => kinds.includes(r.kind)).length;
  return { entries: gone("metric"), templates: gone("dashboard", "widget", "deck", "workflow"), views: gone("view") };
}

/** What a test made goes, then the Pack is uninstalled. What uses something else goes first. */
async function removeCopy(practice: Actor, installId: number) {
  const items = await madeBy(practice, installId);
  const ids = (kind: string) => idsOf(items, kind);
  const names = async (table: "dashboards" | "metrics", of: number[]) => {
    if (!of.length) return [];
    const { data, error } = await db().from(table).select("id, name").eq("workspace_id", practice.workspaceId).in("id", of).order("id", { ascending: false });
    if (error) throw new Error("The test copy could not be read.");
    // Names are sealed in the database; the deletions want them as typed.
    return (await openRows(table, practice.workspaceId, data)) as unknown as { id: number; name: string }[];
  };
  const present = async (table: "workflows" | "decks", of: number[]) => {
    if (!of.length) return [];
    const { data, error } = await db().from(table).select("id").eq("workspace_id", practice.workspaceId).in("id", of);
    if (error) throw new Error("The test copy could not be read.");
    return (data ?? []).map((r) => Number(r.id));
  };
  // Something the person has deleted already in the Practice Workspace is simply not there.
  for (const id of await present("workflows", ids("workflow"))) await deleteWorkflow(practice, id);
  for (const id of await present("decks", ids("deck"))) await deleteDeck(practice, id);
  for (const d of await names("dashboards", ids("dashboard"))) await deleteDashboard(practice, d.id, d.name);
  for (const m of await names("metrics", ids("metric"))) await deleteMetric(practice, m.id, m.name);
  await uninstallPack(practice, installId);
}

/** Removes one test copy from the actor's own Practice Workspace; any other install is refused. */
export async function removePackTestCopy(actor: Actor, installId: unknown): Promise<void> {
  assertTests(actor);
  const practice = await practiceActor(actor);
  const found = practice && (await testCopies(practice)).find((p) => p.id === Number(installId));
  if (!practice || !found) throw new Refused("That test copy is not there any more.");
  await mayRemoveCopy(practice, found.id);
  await removeCopy(practice, found.id);
}
