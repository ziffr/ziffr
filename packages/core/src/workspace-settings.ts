// Workspace settings (spec 0006, tickets #96 and #97; spec 0022, tickets #108, #118 and #130; GLOSSARY: Workspace,
// Workspace Role, Workspace Profile, Number Style, Answer Language, Attainment, Quick add): the workspace's name, its
// Workspace Profile, its Number Style, its Answer Languages, its Attainment method and its Quick add switch (spec 0077). Owners and Admins change them, never in
// the demo; every member reads.
import { Forbidden, type Actor } from "./actor";
import { DEFAULT_ATTAINMENT_METHOD, isAttainmentMethod, type AttainmentMethod } from "./attainment-method";
import { assistantsActAfterYes } from "./after-a-yes";
import { AFTER_A_YES_OFFERED } from "./after-a-yes-switch";
import { audit } from "./audit-log";
import { db } from "./db";
import { isStage, type Stage } from "./stage";
import { assertFeature } from "./feature-access";
import { settingsChanged, workspaceSettingsOf } from "./workspace-row";
import { assertNotMadeUp } from "./made-up-person";
import { isNumberStyle, numberStyleForCountry, type NumberStyle } from "./number-style";
import { ANSWER_LANGUAGES, answerLanguagesForCountry, checkAnswerLanguages, monthFirstIn } from "./numbers/languages";
import { HIDDEN_CHARACTERS } from "./profile";
import { checkProfile, COUNTRIES, type WorkspaceProfile } from "./workspace-profile";

/** The longest name a workspace can have. */
export const MAX_WORKSPACE_NAME = 80;

async function assertManages(actor: Actor, what: string): Promise<void> {
  if (actor.key || (actor.role !== "owner" && actor.role !== "admin")) throw new Forbidden(`Only Owners and Admins change the workspace's ${what}.`);
  // A made-up person of a Showcase (spec 0101 decision 36) changes no setting of the Workspace they are shown.
  await assertNotMadeUp(actor, `change the Workspace's ${what}`);
}

/** The workspace's name. */
export async function workspaceName(actor: Actor): Promise<string> {
  const data = await workspaceSettingsOf(actor.workspaceId);
  return String(data?.name ?? "");
}

/** Renames the actor's workspace, for Owners and Admins. */
export async function renameWorkspace(actor: Actor, name: unknown): Promise<void> {
  await assertManages(actor, "name");
  if (typeof name !== "string" || HIDDEN_CHARACTERS.test(name)) throw new Error("Give the workspace a name without hidden characters.");
  const clean = name.trim().replace(/\s+/g, " ");
  if (!clean) throw new Error("Give the workspace a name.");
  if ([...clean].length > MAX_WORKSPACE_NAME) throw new Error(`Keep the name to ${MAX_WORKSPACE_NAME} characters.`);
  if (actor.checkOnly) return;
  const before = await workspaceName(actor);
  const { error } = await db().from("workspaces").update({ name: clean }).eq("id", actor.workspaceId);
  settingsChanged();
  if (error) throw new Error("The name could not be saved.");
  if (before !== clean) await audit(actor, { kind: "workspace.renamed", object: { type: "workspace", id: actor.workspaceId }, details: { from: before, to: clean } });
}

/** What kind of business the actor's workspace belongs to, for any member (a Guest too: it describes the team, not a
 * person). The Metric Catalog reads it to suggest Metrics; every field is null until set. */
export async function workspaceProfile(actor: Actor): Promise<WorkspaceProfile> {
  const { data } = await db().from("workspaces").select("industry, segment, country, currency, employee_band, revenue_band").eq("id", actor.workspaceId).single();
  // Read back through the same check, so a caller only ever gets values from the lists.
  const r = checkProfile({ industry: data?.industry, segment: data?.segment, country: data?.country, currency: data?.currency, employeeBand: data?.employee_band, revenueBand: data?.revenue_band });
  return r.ok ? r.profile : { industry: null, segment: null, country: null, currency: null, employeeBand: null, revenueBand: null };
}

/** Sets the whole Workspace Profile, for Owners and Admins; a field left out or null is cleared. Every value must be
 * on its list. */
export async function setWorkspaceProfile(actor: Actor, input: unknown): Promise<WorkspaceProfile> {
  await assertManages(actor, "profile");
  const r = checkProfile(input);
  if (!r.ok) throw new Error(`Pick the ${r.field === "employeeBand" ? "number of people" : r.field === "revenueBand" ? "revenue" : r.field} from the list.`);
  const p = r.profile;
  if (actor.checkOnly) return p;
  const before = await workspaceProfile(actor);
  const { error } = await db().from("workspaces").update({ industry: p.industry, segment: p.segment, country: p.country, currency: p.currency, employee_band: p.employeeBand, revenue_band: p.revenueBand }).eq("id", actor.workspaceId);
  settingsChanged();
  if (error) throw new Error("The profile could not be saved.");
  // Only values from the fixed lists, so the details hold nothing a person typed.
  const changed = (Object.keys(p) as (keyof WorkspaceProfile)[]).filter((k) => before[k] !== p[k]);
  if (changed.length) await audit(actor, { kind: "workspace.profile_changed", object: { type: "workspace", id: actor.workspaceId }, details: Object.fromEntries(changed.flatMap((k) => { const key = k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`); return [[`from_${key}`, before[k]], [`to_${key}`, p[k]]]; })) });
  return p;
}

/** A workspace's Number Style and where it comes from: `chosen` once an Owner or Admin picked it; until then it
 * follows `fromCountry`, the Workspace Profile's country, and is the default when that is null. */
export type WorkspaceNumberStyle = { style: NumberStyle; chosen: boolean; fromCountry: string | null };

async function numberStyleIn(workspaceId: string): Promise<WorkspaceNumberStyle> {
  const data = await workspaceSettingsOf(workspaceId);
  if (isNumberStyle(data?.number_style)) return { style: data.number_style, chosen: true, fromCountry: null };
  // Only a country from the list counts, the same check the Workspace Profile is read back through.
  const country = typeof data?.country === "string" && (COUNTRIES as readonly string[]).includes(data.country) ? data.country : null;
  return { style: numberStyleForCountry(country), chosen: false, fromCountry: country };
}

/** The Number Style of a workspace, for code that has already checked who may see it. */
export async function numberStyleOf(workspaceId: string): Promise<NumberStyle> {
  return (await numberStyleIn(workspaceId)).style;
}

/** The actor's workspace's Number Style and whether it was chosen or follows the country, for any member (a Guest
 * too: every value they see is written in it). */
export async function workspaceNumberStyle(actor: Pick<Actor, "workspaceId">): Promise<WorkspaceNumberStyle> {
  return numberStyleIn(actor.workspaceId);
}

/** Sets the workspace's Number Style, for Owners and Admins; audited. Once set it no longer follows the country. */
export async function setNumberStyle(actor: Actor, style: unknown): Promise<NumberStyle> {
  await assertManages(actor, "Number Style");
  if (!isNumberStyle(style)) throw new Error("Pick a Number Style from the list.");
  if (actor.checkOnly) return style;
  const before = await numberStyleIn(actor.workspaceId);
  if (before.chosen && before.style === style) return style;
  const { error } = await db().from("workspaces").update({ number_style: style }).eq("id", actor.workspaceId);
  settingsChanged();
  if (error) throw new Error("The Number Style could not be saved.");
  // One of the four keys, or null for a style that followed the country (or the default, without one): nothing a
  // person typed.
  await audit(actor, { kind: "workspace.number_style_changed", object: { type: "workspace", id: actor.workspaceId }, details: { from: before.chosen ? before.style : null, ...(before.chosen ? {} : { followed: before.fromCountry ? "country" : "default" }), to: style } });
  return style;
}

/** A workspace's Answer Languages and where they come from: `chosen` once an Owner or Admin picked them; until then
 * they follow `fromCountry`, the Workspace Profile's country (English plus its languages), and are English alone
 * without one. */
export type WorkspaceAnswerLanguages = { languages: string[]; chosen: boolean; fromCountry: string | null };

async function answerLanguagesIn(workspaceId: string): Promise<WorkspaceAnswerLanguages & { country: string | null }> {
  const data = await workspaceSettingsOf(workspaceId);
  const country = typeof data?.country === "string" && (COUNTRIES as readonly string[]).includes(data.country) ? data.country : null;
  // A stored code Ziffr no longer has words for is left out; with none left, the country decides again.
  const stored = Array.isArray(data?.answer_languages) ? (data.answer_languages as unknown[]).filter((c): c is string => typeof c === "string" && Object.hasOwn(ANSWER_LANGUAGES, c)) : [];
  if (stored.length) return { languages: stored, chosen: true, fromCountry: null, country };
  return { languages: answerLanguagesForCountry(country), chosen: false, fromCountry: country, country };
}

/** How answers in a workspace are read: its Answer Languages, and whether a date such as "11/12" puts the month first
 * (from its country). For code that has already checked who may see it. */
export async function answerReadingOf(workspaceId: string): Promise<{ languages: string[]; monthFirst: boolean }> {
  const a = await answerLanguagesIn(workspaceId);
  return { languages: a.languages, monthFirst: monthFirstIn(a.country) };
}

/** The actor's workspace's Answer Languages and whether they were chosen or follow the country, for any member. */
export async function workspaceAnswerLanguages(actor: Pick<Actor, "workspaceId">): Promise<WorkspaceAnswerLanguages> {
  const { languages, chosen, fromCountry } = await answerLanguagesIn(actor.workspaceId);
  return { languages, chosen, fromCountry };
}

/** Sets the languages answers are read in, for Owners and Admins; audited. Only languages Ziffr has words for, at
 * least one. Once set they no longer follow the country. */
export async function setAnswerLanguages(actor: Actor, input: unknown): Promise<string[]> {
  await assertManages(actor, "Answer Languages");
  const languages = checkAnswerLanguages(input);
  if (!languages) throw new Error("Pick at least one of the Answer Languages from the list.");
  if (actor.checkOnly) return languages;
  const before = await answerLanguagesIn(actor.workspaceId);
  if (before.chosen && before.languages.join() === languages.join()) return languages;
  const { error } = await db().from("workspaces").update({ answer_languages: languages }).eq("id", actor.workspaceId);
  settingsChanged();
  if (error) throw new Error("The Answer Languages could not be saved.");
  // Codes from the list only, or null for languages that followed the country (or the default, without one):
  // nothing a person typed.
  await audit(actor, { kind: "workspace.answer_languages_changed", object: { type: "workspace", id: actor.workspaceId }, details: { from: before.chosen ? before.languages : null, ...(before.chosen ? {} : { followed: before.country ? "country" : "default" }), to: languages } });
  return languages;
}

/** The Attainment method of a workspace (GLOSSARY: Attainment), for code that has already checked who may see it:
 * what Metrics without one of their own are computed with. */
export async function attainmentMethodOf(workspaceId: string): Promise<AttainmentMethod> {
  const data = await workspaceSettingsOf(workspaceId);
  return isAttainmentMethod(data?.attainment_method) ? data.attainment_method : DEFAULT_ATTAINMENT_METHOD;
}

/** The actor's workspace's Attainment method, for any member (a Guest too: every Attainment they see uses it). */
export async function workspaceAttainmentMethod(actor: Pick<Actor, "workspaceId">): Promise<AttainmentMethod> {
  return attainmentMethodOf(actor.workspaceId);
}

/** Sets the workspace's Attainment method, for Owners and Admins; audited. Metrics with a method of their own keep
 * it; Snapshots and frozen View Links keep the one they were made with. */
export async function setAttainmentMethod(actor: Actor, method: unknown): Promise<AttainmentMethod> {
  await assertManages(actor, "Attainment method");
  if (!isAttainmentMethod(method)) throw new Error("Pick an Attainment method from the list: ratio or distance.");
  if (actor.checkOnly) return method;
  const before = await attainmentMethodOf(actor.workspaceId);
  if (before === method) return method;
  const { error } = await db().from("workspaces").update({ attainment_method: method }).eq("id", actor.workspaceId);
  settingsChanged();
  if (error) throw new Error("The Attainment method could not be saved.");
  // Two keys, nothing a person typed.
  await audit(actor, { kind: "workspace.attainment_method_changed", object: { type: "workspace", id: actor.workspaceId }, details: { from: before, to: method } });
  return method;
}

/** Whether the Workspace lets people send a value without being asked, by chat, email and the home page (GLOSSARY:
 * Quick add), for code that has already checked who is asking. On unless switched off; a read that fails is an error,
 * never "on". */
export async function quickAddOf(workspaceId: string): Promise<boolean> {
  const data = await workspaceSettingsOf(workspaceId);
  return data?.quick_add === true;
}

/** Whether Quick add is on in the actor's workspace, for any member. */
export async function workspaceQuickAdd(actor: Pick<Actor, "workspaceId">): Promise<boolean> {
  return quickAddOf(actor.workspaceId);
}

/** Whether assistants may act after a yes in the actor's Workspace (GLOSSARY: Assistants act after a yes), for any member. */
export async function workspaceAssistantsActAfterYes(actor: Pick<Actor, "workspaceId">): Promise<boolean> {
  return assistantsActAfterYes(actor.workspaceId);
}

/** Switches "Assistants act after a yes" (spec 0134) for everyone's connections, for Owners and Admins, never a key; audited.
 * Refused while the switch is off. */
export async function setAssistantsActAfterYes(actor: Actor, on: unknown): Promise<boolean> {
  if (!AFTER_A_YES_OFFERED) throw new Forbidden("Assistants cannot act after a yes yet.");
  await assertManages(actor, "\u201cAssistants act after a yes\u201d setting");
  if (typeof on !== "boolean") throw new Error("Switch it on or off.");
  const before = await assistantsActAfterYes(actor.workspaceId);
  if (before === on) return on;
  const { error } = await db().from("workspaces").update({ assistants_act_after_yes: on }).eq("id", actor.workspaceId);
  settingsChanged();
  if (error) throw new Error("The setting could not be saved.");
  await audit(actor, { kind: "workspace.assistants_act_after_yes_changed", object: { type: "workspace", id: actor.workspaceId }, details: { from: before ? "on" : "off", to: on ? "on" : "off" } });
  return on;
}

/** Switches Quick add on or off for the workspace, for Owners and Admins; audited. What the API and assistants may
 * send does not change with it. */
export async function setQuickAdd(actor: Actor, on: unknown): Promise<boolean> {
  await assertManages(actor, "Quick add setting");
  if (typeof on !== "boolean") throw new Error("Switch Quick add on or off.");
  if (actor.checkOnly) return on;
  const before = await quickAddOf(actor.workspaceId);
  if (before === on) return on;
  const { error } = await db().from("workspaces").update({ quick_add: on }).eq("id", actor.workspaceId);
  settingsChanged();
  if (error) throw new Error("The Quick add setting could not be saved.");
  // Two words, nothing a person typed.
  await audit(actor, { kind: "workspace.quick_add_changed", object: { type: "workspace", id: actor.workspaceId }, details: { from: before ? "on" : "off", to: on ? "on" : "off" } });
  return on;
}

/** The Workspace's Stage, or null for none, for any member: a label, like the name. */
export async function workspaceStage(actor: Pick<Actor, "workspaceId">): Promise<Stage | null> {
  const stage = (await workspaceSettingsOf(actor.workspaceId))?.stage;
  return isStage(stage) ? stage : null;
}

/** Gives the actor's Workspace a Stage, or none (null), for an Owner. Setting one needs the Feature Access key `promotion`;
 * taking it away never does, so a lapsed plan leaves nothing stuck. */
export async function setWorkspaceStage(actor: Actor, stage: unknown): Promise<Stage | null> {
  if (actor.key || actor.role !== "owner") throw new Forbidden("Only an Owner changes the workspace's Stage.");
  await assertNotMadeUp(actor, "change the Workspace's Stage");
  if (stage !== null && !isStage(stage)) throw new Error("Choose Build, Test, Live or no Stage.");
  const before = await workspaceStage(actor);
  if (before === stage) return stage;
  if (stage !== null) await assertFeature(actor, "promotion");
  if (actor.checkOnly) return stage;
  const { error } = await db().from("workspaces").update({ stage }).eq("id", actor.workspaceId);
  settingsChanged();
  if (error) throw new Error("The Stage could not be saved.");
  await audit(actor, { kind: "workspace.stage_changed", object: { type: "workspace", id: actor.workspaceId }, details: { from: before, to: stage } });
  return stage;
}
