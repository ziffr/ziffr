// Which App Look Ziffr's own screens wear (GLOSSARY: App Look, Appearance, Workspace; spec 0121, tickets #3229 and #3704).
// A Workspace keeps a list of saved looks, at most 20, of which one or none is applied (none = Ziffr's own); Owners and
// Admins manage the list. Each person chooses in each Workspace between the applied look, Ziffr's own and any saved look,
// apart from their Appearance (light, dark, high contrast) and from any Theme. `workspaces.app_look` is the database's own
// copy of the applied look (triggers keep it), so a screen needs no second read. Every write is validated here, and what
// is read is validated again before it is drawn, so a row that was changed behind our back never reaches a browser
// (AGENTS.md rules 3 and 4). Saved looks are what everybody in the Workspace may wear, so members read them; Guests only
// the applied one; nobody reads or changes another Workspace's.
import { Forbidden, type Actor } from "./actor";
import { validateAppLook, type AppLook, type AppLookRefusal } from "./app-look";
import { audit } from "./audit-log";
import { db } from "./db";
import { memoised, membershipOf, settingsChanged, workspaceSettingsOf } from "./workspace-row";
import { assertNotMadeUp } from "./made-up-person";
import { HIDDEN_CHARACTERS } from "./profile";

/** The two choices every Workspace offers: its applied look (Ziffr's own where none is applied) or Ziffr's look. */
export const APP_LOOK_CHOICES = ["workspace", "ziffr"] as const;
/** A person's choice: one of those two, or the id of a saved look. */
export type AppLookChoice = (typeof APP_LOOK_CHOICES)[number] | (string & {});

/** One saved look as it is shown. `look` is null when what is stored no longer passes the validator. */
export type SavedAppLook = { id: string; name: string; applied: boolean; look: AppLook | null };

/** The most saved looks a Workspace keeps (the database holds it too, also against two adds at once). */
export const MAX_APP_LOOKS = 20;
/** The most characters of a saved look's name. */
export const MAX_APP_LOOK_NAME = 60;
/** The most characters a stored look may take as JSON (a second wall behind the 80 variables of 200 characters). */
export const MAX_APP_LOOK_JSON = 12000;
/** The most characters of an uploaded look file read at all. */
export const MAX_APP_LOOK_FILE = 24000;

/** A look is refused: the reasons hold untrusted text and are for showing as text only. */
export class AppLookRefused extends Error {
  constructor(public refusals: AppLookRefusal[]) { super(refusals.slice(0, 12).map(refusalText).join("; ")); }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const parseChoice = (v: unknown): AppLookChoice => (v === "ziffr" || isId(v) ? v : "workspace");
const mayManage = (actor: Actor) => !actor.key && (actor.role === "owner" || actor.role === "admin");
/** One answer for an id that is not this Workspace's, so a refusal tells nothing about any other. */
const noSuchLook = () => new Error("That App Look is not there any more.");

/** A saved look's name as it may be stored: trimmed, 1 to 60 characters, none of them hidden. Null when it may not. */
export function cleanAppLookName(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const name = input.trim();
  return name && name.length <= MAX_APP_LOOK_NAME && !HIDDEN_CHARACTERS.test(name) ? name : null;
}

/** A stored value read back through the validator; null when it holds nothing or no longer passes. */
function readLook(stored: unknown): AppLook | null {
  if (stored == null) return null;
  const v = validateAppLook(stored);
  return v.ok ? v.look : null;
}

/** The Workspace's own App Look (null where it has none), for any member of the Workspace. */
export async function workspaceAppLook(actor: Actor): Promise<AppLook | null> {
  const data = await workspaceSettingsOf(actor.workspaceId);
  return readLook(data?.app_look);
}

/** The actor's own choice in this Workspace; the applied look until they pick another. Nobody else's can be read. */
export async function myAppLookChoice(actor: Actor): Promise<AppLookChoice> {
  const data = await membershipOf(actor.workspaceId, actor.personId);
  return parseChoice(data?.app_look_choice);
}

/** One saved look of a Workspace, for the person who wears it. Asked for only when somebody chose a saved look. */
const savedLookOf = memoised("app-look", async (workspaceId: string, id: string): Promise<{ look: unknown } | null> => {
  const { data } = await db().from("app_looks").select("look").eq("workspace_id", workspaceId).eq("id", id).maybeSingle();
  return data;
});

/** The look the actor's screens are drawn in; null is Ziffr's own. A chosen look that is gone or no longer passes falls
 * back to the applied one. */
export async function appLookFor(actor: Actor, choice?: AppLookChoice): Promise<AppLook | null> {
  const own = choice ?? (await myAppLookChoice(actor));
  if (own === "ziffr") return null;
  if (isId(own) && actor.role !== "guest") {
    const saved = readLook((await savedLookOf(actor.workspaceId, own))?.look);
    if (saved) return saved;
  }
  return workspaceAppLook(actor);
}

async function savedLooks(workspaceId: string): Promise<SavedAppLook[]> {
  const { data, error } = await db().from("app_looks").select("id, name, look, applied").eq("workspace_id", workspaceId).order("created_at").order("id");
  if (error) throw new Error("The saved App Looks could not be read.");
  return (data ?? []).map((r) => ({ id: r.id as string, name: String(r.name).replace(new RegExp(HIDDEN_CHARACTERS, "gu"), ""), applied: !!r.applied, look: readLook(r.look) }));
}

/** What the Appearance page shows: the applied look (or null), the saved looks, the actor's choice (a chosen look that is
 * gone reads as the applied one) and whether they may manage the list. A Guest is given no saved looks. */
export async function appLookOffers(actor: Actor): Promise<{ workspace: AppLook | null; looks: SavedAppLook[]; choice: AppLookChoice; mayEditWorkspace: boolean }> {
  const [ws, choice, looks] = await Promise.all([workspaceAppLook(actor), myAppLookChoice(actor), actor.role === "guest" ? [] : savedLooks(actor.workspaceId)]);
  const known = choice === "ziffr" || choice === "workspace" || looks.some((l) => l.id === choice && l.look);
  return { workspace: ws, looks, choice: known ? choice : "workspace", mayEditWorkspace: mayManage(actor) };
}

/** Reads untrusted input (an object, or the text of a look file) into a cleaned look, or throws `AppLookRefused` with every reason. */
export function checkAppLook(input: unknown): AppLook {
  let value = input;
  if (typeof input === "string") {
    if (input.length > MAX_APP_LOOK_FILE) throw new AppLookRefused([{ name: null, reason: "the file is too long to be an App Look" }]);
    try { value = JSON.parse(input); } catch { throw new AppLookRefused([{ name: null, reason: "the file is not JSON" }]); }
  }
  const v = validateAppLook(value);
  if (!v.ok) throw new AppLookRefused(v.refusals);
  if (JSON.stringify(v.look).length > MAX_APP_LOOK_JSON) throw new AppLookRefused([{ name: null, reason: "the look is too large" }]);
  return v.look;
}

/** The one wall before every change of the list: an Owner or Admin of the Workspace, in person, not the demo. */
async function assertManages(actor: Actor): Promise<void> {
  if (!mayManage(actor)) throw new Forbidden("Only Owners and Admins change the Workspace's App Look.");
  await assertNotMadeUp(actor, "change the Workspace's App Look");
}

/** A look as it is stored: checked whole, and it sets something. */
function storable(input: unknown): AppLook {
  const look = checkAppLook(input);
  if (!Object.keys(look.light).length && !Object.keys(look.dark).length) throw new AppLookRefused([{ name: null, reason: "this look changes nothing: set at least one value" }]);
  return look;
}

function namedOrRefuse(input: unknown): string {
  const name = cleanAppLookName(input);
  if (!name) throw new Error(`Give the look a name of 1 to ${MAX_APP_LOOK_NAME} characters.`);
  return name;
}

const logged = (actor: Actor, kind: "added" | "changed" | "renamed" | "deleted", details: Record<string, string | boolean>) =>
  audit(actor, { kind: `workspace.app_look_${kind}`, object: { type: "workspace", id: actor.workspaceId }, details });

/** Adds a look to the Workspace's list, replacing none and applying none. A name already taken gets a number. */
export async function addAppLook(actor: Actor, name: unknown, input: unknown): Promise<{ id: string; name: string }> {
  await assertManages(actor);
  const look = storable(input);
  const wanted = namedOrRefuse(name);
  const taken = new Set((await savedLooks(actor.workspaceId)).map((l) => l.name));
  let free = wanted;
  for (let n = 2; taken.has(free); n++) free = `${wanted.slice(0, MAX_APP_LOOK_NAME - 4).trimEnd()} ${n}`;
  const { data, error } = await db().from("app_looks").insert({ workspace_id: actor.workspaceId, name: free, look }).select("id").single();
  if (error) throw new Error(error.code === "ZF4LK" ? `A Workspace keeps at most ${MAX_APP_LOOKS} App Looks. Delete one first.` : "The App Look could not be saved.");
  await logged(actor, "added", { name: free });
  return { id: data.id as string, name: free };
}

/** Writes new values into one saved look. What people see changes only when it is the applied one. */
export async function saveAppLook(actor: Actor, id: unknown, input: unknown): Promise<AppLook> {
  await assertManages(actor);
  if (!isId(id)) throw noSuchLook();
  const look = storable(input);
  const { data, error } = await db().from("app_looks").update({ look }).eq("workspace_id", actor.workspaceId).eq("id", id).select("name, applied").maybeSingle();
  settingsChanged();
  if (error) throw new Error("The App Look could not be saved.");
  if (!data) throw noSuchLook();
  await logged(actor, "changed", { name: data.name as string, applied: !!data.applied });
  return look;
}

/** Gives a saved look another name. */
export async function renameAppLook(actor: Actor, id: unknown, name: unknown): Promise<string> {
  await assertManages(actor);
  if (!isId(id)) throw noSuchLook();
  const clean = namedOrRefuse(name);
  const { data, error } = await db().from("app_looks").update({ name: clean }).eq("workspace_id", actor.workspaceId).eq("id", id).select("id").maybeSingle();
  if (error) throw new Error("The name could not be saved.");
  if (!data) throw noSuchLook();
  await logged(actor, "renamed", { name: clean });
  return clean;
}

/** Applies a saved look for the whole Workspace; null goes back to Ziffr's own look and keeps the list. */
export async function applyAppLook(actor: Actor, id: unknown): Promise<void> {
  await assertManages(actor);
  let name: string | null = null;
  if (id !== null) {
    if (!isId(id)) throw noSuchLook();
    const { data } = await db().from("app_looks").select("name, look").eq("workspace_id", actor.workspaceId).eq("id", id).maybeSingle();
    if (!data) throw noSuchLook();
    checkAppLook(data.look);
    name = data.name as string;
  }
  const { data, error } = await db().rpc("app_look_apply", { p_workspace: actor.workspaceId, p_id: id });
  settingsChanged();
  if (error) throw new Error("The App Look could not be applied.");
  if (!data) throw noSuchLook();
  await logged(actor, "changed", name === null ? { reset: true } : { name, reset: false });
}

/** Deletes a saved look. The applied one is refused until another is applied or the Workspace is back on Ziffr's look;
 * people who had chosen the deleted one see the applied look again. */
export async function deleteAppLook(actor: Actor, id: unknown): Promise<void> {
  await assertManages(actor);
  if (!isId(id)) throw noSuchLook();
  const own = () => db().from("app_looks");
  const { data, error } = await own().delete().eq("workspace_id", actor.workspaceId).eq("id", id).eq("applied", false).select("name").maybeSingle();
  settingsChanged();
  if (error) throw new Error("The App Look could not be deleted.");
  if (!data) {
    const still = await own().select("id").eq("workspace_id", actor.workspaceId).eq("id", id).maybeSingle();
    if (still.data) throw new Error("This look is applied. Apply another one, or go back to Ziffr's look, before deleting it.");
    throw noSuchLook();
  }
  await logged(actor, "deleted", { name: data.name as string });
}

/** Sets the applied look whole, as the API does (#3710): null, or a look that sets nothing, goes back to Ziffr's look and
 * keeps the list; anything else is written into the applied look, or added to the list and applied where none is. */
export async function setWorkspaceAppLook(actor: Actor, input: unknown): Promise<AppLook | null> {
  await assertManages(actor);
  const given = input === null ? null : checkAppLook(input);
  const look = given && (Object.keys(given.light).length || Object.keys(given.dark).length) ? given : null;
  const looks = look ? await savedLooks(actor.workspaceId) : [];
  const applied = looks.find((l) => l.applied);
  if (!applied && looks.length >= MAX_APP_LOOKS) throw new Error(`A Workspace keeps at most ${MAX_APP_LOOKS} App Looks. Delete one first.`);
  if (actor.checkOnly) return look;
  if (!look) await applyAppLook(actor, null);
  else if (applied) await saveAppLook(actor, applied.id, look);
  else await applyAppLook(actor, (await addAppLook(actor, "Workspace look", look)).id);
  return look;
}

/** Sets the actor's own choice in this Workspace; there is no person to pass, so nobody else's can change. Never through a
 * key. A saved look must be this Workspace's, and Guests choose between the applied look and Ziffr's. */
export async function setMyAppLookChoice(actor: Actor, choice: unknown): Promise<AppLookChoice> {
  if (actor.key) throw new Forbidden();
  const mine = await db().from("memberships").select("role").eq("user_id", actor.personId).eq("workspace_id", actor.workspaceId).maybeSingle();
  if (!mine.data) throw new Forbidden();
  await assertNotMadeUp(actor, "change a profile");
  if (!(APP_LOOK_CHOICES as readonly unknown[]).includes(choice)) {
    if (!isId(choice) || mine.data.role === "guest") throw noSuchLook();
    const { data } = await db().from("app_looks").select("id").eq("workspace_id", actor.workspaceId).eq("id", choice).maybeSingle();
    if (!data) throw noSuchLook();
  }
  const { error } = await db().from("memberships").update({ app_look_choice: choice as string }).eq("user_id", actor.personId).eq("workspace_id", actor.workspaceId);
  settingsChanged();
  if (error) throw new Error("Your choice could not be saved.");
  return choice as AppLookChoice;
}

/** The text a refusal is shown as: no hidden characters, cut short (the reasons hold untrusted text). */
export function refusalText(r: AppLookRefusal): string {
  return r.reason.replace(HIDDEN_CHARACTERS, "").slice(0, 300);
}
