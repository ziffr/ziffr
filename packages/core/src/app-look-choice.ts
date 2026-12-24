// Which App Look Ziffr's own screens wear (GLOSSARY: App Look, Appearance, Workspace; spec 0121, ticket #3229). The
// Workspace has one look of its own (null = Ziffr's), set by Owners and Admins; each person chooses between the
// Workspace's look and Ziffr's own, apart from their Appearance (light, dark, high contrast) and from any Theme. Every
// write is validated here, and what is read is validated again before it is drawn, so a row that was changed behind
// our back never reaches a browser (AGENTS.md rules 3 and 4). A Workspace's look is the same one everybody in it already
// sees on the page, so any member reads it; nobody reads or changes another Workspace's.
import { Forbidden, type Actor } from "./actor";
import { validateAppLook, type AppLook, type AppLookRefusal } from "./app-look";
import { audit } from "./audit-log";
import { db } from "./db";
import { profileSettingsOf, settingsChanged, workspaceSettingsOf } from "./workspace-row";
import { assertNotMadeUp } from "./made-up-person";
import { HIDDEN_CHARACTERS } from "./profile";

/** The choices a person has: the Workspace's look (Ziffr's own where it has none) or Ziffr's look. */
export const APP_LOOK_CHOICES = ["workspace", "ziffr"] as const;
/** One of the choices. */
export type AppLookChoice = (typeof APP_LOOK_CHOICES)[number];

/** The most characters a stored look may take as JSON (a second wall behind the 80 variables of 200 characters). */
export const MAX_APP_LOOK_JSON = 12000;
/** The most characters of an uploaded look file read at all. */
export const MAX_APP_LOOK_FILE = 24000;

/** A look is refused: the reasons hold untrusted text and are for showing as text only. */
export class AppLookRefused extends Error {
  constructor(public refusals: AppLookRefusal[]) { super(refusals.slice(0, 12).map(refusalText).join("; ")); }
}

const parseChoice = (v: unknown): AppLookChoice => (v === "ziffr" ? "ziffr" : "workspace");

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

/** The actor's own choice of look; the Workspace's until they pick Ziffr's. Nobody else's can be read. */
export async function myAppLookChoice(actor: Pick<Actor, "personId">): Promise<AppLookChoice> {
  const data = await profileSettingsOf(actor.personId);
  return parseChoice(data?.app_look_choice);
}

/** The look the actor's screens are drawn in: the Workspace's where they chose it and it has one, else null (Ziffr's own). */
export async function appLookFor(actor: Actor, choice?: AppLookChoice): Promise<AppLook | null> {
  const [own, ws] = await Promise.all([choice ?? myAppLookChoice(actor), workspaceAppLook(actor)]);
  return own === "workspace" ? ws : null;
}

/** What the Appearance page shows: the Workspace's look (or null), the actor's choice and whether they may change the
 * Workspace's look. */
export async function appLookOffers(actor: Actor): Promise<{ workspace: AppLook | null; choice: AppLookChoice; mayEditWorkspace: boolean }> {
  const [ws, choice] = await Promise.all([workspaceAppLook(actor), myAppLookChoice(actor)]);
  return { workspace: ws, choice, mayEditWorkspace: !actor.key && (actor.role === "owner" || actor.role === "admin") };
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

/** Sets the Workspace's App Look (null resets it to Ziffr's own), for Owners and Admins; never through a key, never in the
 * demo. Refused whole, with every reason, when a value or a contrast fails. */
export async function setWorkspaceAppLook(actor: Actor, input: unknown): Promise<AppLook | null> {
  if (actor.key || (actor.role !== "owner" && actor.role !== "admin")) throw new Forbidden("Only Owners and Admins change the Workspace's App Look.");
  await assertNotMadeUp(actor, "change the Workspace's App Look");
  const look = input === null ? null : checkAppLook(input);
  const empty = look && Object.keys(look.light).length === 0 && Object.keys(look.dark).length === 0;
  if (actor.checkOnly) return look;
  const { error } = await db().from("workspaces").update({ app_look: empty ? null : look }).eq("id", actor.workspaceId);
  settingsChanged();
  if (error) throw new Error("The App Look could not be saved.");
  await audit(actor, { kind: "workspace.app_look_changed", object: { type: "workspace", id: actor.workspaceId }, details: { reset: !look || !!empty } });
  return empty ? null : look;
}

/** Sets the actor's own choice of look; there is no person to pass, so nobody else's can change. Never through a key. */
export async function setMyAppLookChoice(actor: Actor, choice: unknown): Promise<AppLookChoice> {
  if (actor.key) throw new Forbidden();
  const { data } = await db().from("memberships").select("workspace_id").eq("user_id", actor.personId).eq("workspace_id", actor.workspaceId).maybeSingle();
  if (!data) throw new Forbidden();
  await assertNotMadeUp(actor, "change a profile");
  if (!(APP_LOOK_CHOICES as readonly unknown[]).includes(choice)) throw new Error("Pick one of the choices.");
  const { error } = await db().from("profiles").update({ app_look_choice: choice as AppLookChoice }).eq("id", actor.personId);
  settingsChanged();
  if (error) throw new Error("Your choice could not be saved.");
  return choice as AppLookChoice;
}

/** The text a refusal is shown as: no hidden characters, cut short (the reasons hold untrusted text). */
export function refusalText(r: AppLookRefusal): string {
  return r.reason.replace(HIDDEN_CHARACTERS, "").slice(0, 300);
}
