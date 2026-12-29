// Who is acting, in which Workspace, with which Workspace Role (GLOSSARY: Workspace, Workspace Role, Access Key).
// Every core function takes an Actor first and checks the workspace before anything else.

import { AFTER_A_YES_OFFERED } from "./after-a-yes-switch";

/** A Workspace Role (GLOSSARY: Workspace Role). */
export type WorkspaceRoleName = "owner" | "admin" | "member" | "guest";

/** A signed-in person acting in one Workspace. Core functions take this; an Access Key is not one (see KeyActor). */
export type Actor = {
  personId: string;
  workspaceId: string;
  role: WorkspaceRoleName;
  /** Never set on a person's Actor: keys are KeyActors, so no function accepts a key unless it says so. */
  key?: undefined;
  /** Set only by `creatorOf` below, for an Access Key's creator (every api-*.ts): it still acts as the person, but the key's limits hold, so nothing offered by another Workspace is read for it. */
  viaKey?: true;
  /** Set only by `hierarchyDefinerOf` below, with `viaKey`: the one thing otherwise closed to a key that this Actor may do, reading and changing Hierarchy definitions (ee/hierarchies api.ts, spec 0142). */
  keyDefinesHierarchies?: true;
  /** Set with `viaKey` by `creatorOf`: the key's name as shown after "via" (already shortened and with its links broken, see `viaName`), so a reply written through the key says so. */
  viaLabel?: string;
  /** Set only by api-workspace-write.ts: a Workspace setter makes every check it would make and returns before it writes anything, so a call that changes several settings is all or nothing. */
  checkOnly?: true;
};

/** An Access Key acting for its creator in one Workspace (GLOSSARY: Access Key). Deny by default: only functions
 * that take `Actor | KeyActor` accept it, and those check its scopes. */
export type KeyActor = Omit<Actor, "key"> & { key: { id: string; scopes: string[] } };

/** An Access Key's creator as a person's Actor, the ONE way to make it (every api-*.ts uses it): it acts as the person but is marked
 * `viaKey`, so the key's limits hold and nothing offered by another Workspace is read for it (spec 0100 decision 10; `offered-canvas.ts`
 * `forThemselves`). A local copy that forgot the mark would let a key read an offered id; offered-saved-analysis.guard.test.ts forbids one. */
export const creatorOf = (actor: Actor | KeyActor, viaLabel?: string): Actor => ({ personId: actor.personId, workspaceId: actor.workspaceId, role: actor.role, viaKey: true, ...(viaLabel ? { viaLabel } : {}) });

/** `creatorOf` for the Hierarchy definitions alone (spec 0142): Hierarchies are otherwise for persons, so only ee/hierarchies api.ts,
 * which checks the key's scope first, makes this. The creator's role is read again where it is used, and every other limit of a key holds. */
export const hierarchyDefinerOf = (actor: KeyActor): Actor => ({ ...creatorOf(actor), keyDefinesHierarchies: true });

/** A Feed Key acting for its Feed (GLOSSARY: Feed, Feed Key; spec 0012). It is nobody: it has no person and no role,
 * so no function written for people or their keys accepts it (they need `personId`). Only the Feed functions take it. */
export type FeedActor = { feedId: string; workspaceId: string; feed: true; key: { id: string; scopes: string[] } };

/** A Webhook that called back, signed with its own secret (GLOSSARY: Webhook; spec 0034). Like a Feed it is nobody: no
 * person and no role, so no function written for people accepts it (they need `personId`); only the inbound Webhook
 * functions take it, and they act on Actions sent to that Webhook only. `name` is the Webhook's name at that moment.
 * `owner` is set for a Personal Webhook (spec 0037): the person it acts as, in the inbound functions only; it is not an
 * Actor, so nothing else accepts it, and the person's sight and role are read again at every request. */
export type WebhookActor = { webhookId: string; workspaceId: string; webhook: true; name: string; owner?: string };

/** A Recipient signed in with an email link (GLOSSARY: Recipient; spec 0081). It is nobody of a Workspace: no person, no
 * role, no Workspace of its own (it may be invited by Owners of several), so it is a different type from Actor and no
 * function written for people accepts it (they need `personId`, `workspaceId` and `role`); a function that takes it says so
 * and lives in ee/release-lists. `addressHash` is the hash of the exact address it signed in with (no +tag stripping), `anchorId` one of its rows. */
export type RecipientActor = { recipient: true; addressHash: string; anchorId: string };

/** The only thing a Feed Key may do: record values for its Feed's Metrics. Never given to a person's key. */
export const FEED_SCOPE = "feed:submit";

/** What a Workspace Role may do in its workspace as a whole. */
export type Capability = "create" | "share" | "manage-members" | "manage-themes" | "manage-groups" | "billing";

const CAN: Record<WorkspaceRoleName, Capability[]> = {
  owner: ["create", "share", "manage-members", "manage-themes", "manage-groups", "billing"],
  admin: ["create", "share", "manage-members", "manage-themes", "manage-groups"],
  member: ["create", "share"],
  guest: [],
};

/** Whether the actor's Workspace Role allows this. Guests create and share nothing; only owners handle billing. An
 * Access Key has none of these: it only reads and submits within its scopes (see assertScope). */
export function can(actor: Actor | KeyActor, capability: Capability): boolean {
  if (actor.key) return false;
  return CAN[actor.role].includes(capability);
}

/** What an Access Key may be allowed to do. "metrics:write" creates Metrics owned by the key's creator (spec 0003),
 * and only while the creator's role may create. "metrics:edit" changes the Metrics the creator owns or edits: their
 * Target Range, Target Series, Projections and Unusual Value check (ticket #211), only while the creator's role may
 * create; a scope of its own, so keys made before it can do no more than they could. "dashboards:read" reads the dashboards the creator sees,
 * "dashboards:write" builds them (spec 0014), only while the creator's role may create and only what they may change.
 * "alerts:write" makes, changes and removes the creator's own Alerts (spec 0032): a scope of its own because an Alert sends
 * messages, and apart from "values:submit" and "metrics:edit" because it records and changes no Metric; any role that
 * signs in may hold it, since an Alert is only ever the creator's own. "actions:read" lists the Actions waiting for the
 * creator or asked by them, "actions:write" replies, closes, reopens and marks done in their name (ticket #427; the
 * creator's own Actions only). "away:write" sets and clears the creator's own Away dates, which hands their Prompts to their Stand-in: a scope
 * of its own so no key or connection made before it can, and never ticked by default. "values:approve" approves a value or sends it back: a person's check, so only a
 * program's key may hold it, never an assistant (ASSISTANT_SCOPES leaves it out), and never ticked by default.
 * "view-links:write" makes, lists and revokes View Links to the creator's own dashboards (ticket #435): a View Link publishes
 * data to people outside the workspace, so the same rules, and only while the creator's role may share.
 * "usage:read" reads the Workspace's own Usage figures as counts (ticket #370, spec 0031): for a program's key only, and
 * only while the creator is an Owner or Admin, as the Usage page is.
 * "workflows:write" makes, changes and deletes the creator's own Workflows and their steps (ticket #433), only while the
 * creator's role may create; "workflows:people" on top names the Approvers and who a Tell step tells: who approves is a
 * person's decision, so it is key-only like "values:approve".
 * "shares:write", "groups:write" and "people:write" (ticket #434) change who sees what: Shares and access requests, Groups
 * and who is in them, people, Contacts, invitations and join requests. Key-only too, and a key holds each only while
 * its creator's role has the matching capability (checkKeyRequest).
 * "feeds:write" (ticket #1733, spec 0082) creates, renames and deletes Feeds, which are intake points: only a program's key, only while its creator is an
 * Owner or Admin, as in Settings; a Feed Key is never made through a key.
 * "workflows:run" (ticket #1730, spec 0082) runs a Workflow now, which sends Prompts to people: only a program's key, only while its creator is an
 * Owner or Admin, once a day per Workflow.
 * "tags:write" (ticket #1734, spec 0082) renames and merges Tags for the whole Workspace: only a program's key, only while its creator is an
 * Owner or Admin, as on the Tags page; deleting a Tag stays in the app.
 * "shares:propose" (ticket #538) only *prepares* a share: a Share Proposal waits in the creator's Actions until they confirm it in
 * the app with their own sign-in. It is the one sharing scope an assistant may hold, because it changes nobody's access. 
 * "promotions:propose" (spec 0136) lists Promotions and previews one into another Workspace of the same connection. It
 * never applies or undoes: a person does that on screen. Only an Owner of both Workspaces gets an answer.
 * "decks:read" (ticket #2732) lists the decks its person may open, reads their slides and hands over its file (PowerPoint or PDF), which
 * holds what that person may see and can be passed on: never ticked by default.
 * "decks:write" (spec 0142) makes and changes the decks Ziffr made, and deletes one, as its person may on screen. An assistant
 * may only change a deck nobody else can see; a program needs shares:write too for one that others can. Never ticked by default
 * or by "Select all", refused to Guests.
 * "analyses:write" (spec 0142) saves, changes and deletes its person's own saved analyses, and adds Analysis Recipes (Owners and
 * Admins). An assistant only adds a Recipe, never changes or deletes one. Never ticked by default or by "Select all".
 * "actions:ask" lets a key, and so an assistant, create a Question or Task about a Metric for another person, who is told by their own
 * Delivery Preference. It is outward-facing and the text could come from a prompt injection, so it is never ticked by default, is
 * listed in the scope groups only so the key form and the consent screen can show it (never ticked from a group), is never added to an existing key, and an assistant holds it only when the person ticks it on the consent
 * screen (askWithKey, api-actions.ts, adds the lower daily limits and refuses an assignee who cannot see the Metric).
 * "decks:send" (ticket #2934, deck-mails.ts) prepares a Deck Mail, and sends it only to an address its person approved: never
 * ticked by default, and refused to Guests.
 * "exports:read" (spec 0132, ticket #3517, api-exports.ts) fetches the Export Runs of the ONE Scheduled Export the key names: only
 * Owners and Admins make such a key, and it is for programs only.
 * "workspaces:create", "people:invite", "shares:confirm", "figures:send" and "addresses:new" (spec 0134, ticket #3598) let an
 * assistant act after its person's yes: an assistant's connection only, never ticked by default or by "Select all", offered only
 * while AFTER_A_YES_OFFERED, and useless while the Workspace setting is off (after-a-yes.ts checks both role and setting).
 * "workspace:write" changes the settings of the creator's Workspace (#3710): offered to Owners and Admins only, never ticked by default, and the
 * creator's role is read again at every call; a setting only an Owner changes still needs an Owner.
 *
 * "feeds:propose" (spec 0142) proposes a Feed for the creator to confirm on screen and reads that proposal's status: it
 * makes nothing and never gives a key. Owners and Admins only, ticked on its own; `feeds:write` stays closed to assistants.
 *
 * "kits:offer" (spec 0005) lets a Workspace's own repository send Kit Offers and read them, nothing else: it goes alone on a
 * key, only Owners and Admins make it, and it is for programs only. */
export type Scope = "metrics:read" | "values:submit" | "metrics:write" | "metrics:edit" | "dashboards:read" | "decks:read" | "decks:write" | "analyses:write" | "decks:send" | "dashboards:write" | "alerts:write" | "actions:read" | "actions:write" | "actions:ask" | "away:write" | "values:approve" | "view-links:write" | "usage:read" | "workflows:write" | "workflows:people" | "shares:write" | "groups:write" | "people:write" | "shares:propose" | "tags:write" | "feeds:write" | "workflows:run" | "exports:read" | "workspaces:create" | "people:invite" | "shares:confirm" | "figures:send" | "addresses:new" | "promotions:propose" | "workspace:write" | "kits:offer" | "feeds:propose";

/** Every scope a key can have. */
export const SCOPES: Scope[] = ["metrics:read", "values:submit", "metrics:write", "metrics:edit", "dashboards:read", "decks:read", "decks:write", "analyses:write", "decks:send", "dashboards:write", "alerts:write", "actions:read", "actions:write", "actions:ask", "away:write", "values:approve", "view-links:write", "usage:read", "workflows:write", "workflows:people", "shares:write", "groups:write", "people:write", "shares:propose", "tags:write", "feeds:write", "workflows:run", "exports:read", "workspaces:create", "people:invite", "shares:confirm", "figures:send", "addresses:new", "promotions:propose", "workspace:write", "kits:offer", "feeds:propose"];

/** The scopes only a program's key may hold: approving is a person's check (ticket #427), and text in a Thread could
 * talk an assistant into it, so no assistant is offered them and none can be granted them. */
export const KEY_ONLY_SCOPES: Scope[] = ["values:approve", "view-links:write", "usage:read", "workflows:people", "shares:write", "groups:write", "people:write", "tags:write", "feeds:write", "workflows:run", "exports:read", "kits:offer"];

/** The scopes whose tools make Ziffr message other people (a question or task, a reply in a Thread, Away, which sends
 * one's Prompts to the Stand-in, a deck mail, people added as Submitters
 * and so asked at once, Workflows that remind). The consent screen's "Select all" leaves them out so each is ticked on its own; the single
 * list. Left out on purpose: "metrics:write" (create_metric messages only the creator unless `submitters` is given, which needs
 * "metrics:edit"), "alerts:write" (an Alert tells its creator only) and "workflows:people" (key-only already). "workflows:write" is in: an
 * assistant cannot choose who a Tell step tells, but a Workflow it builds reminds the Submitters of the Metrics it is given to. */
export const OUTWARD_SCOPES: Scope[] = ["actions:ask", "actions:write", "away:write", "decks:send", "metrics:edit", "workflows:write", "people:write", "workflows:run"];

/** The permissions for acting after a yes (spec 0134): for an assistant's connection only, and left out of "Select all". */
export const AFTER_YES_SCOPES: Scope[] = ["workspaces:create", "people:invite", "shares:confirm", "figures:send", "addresses:new"];

/** Scopes that change things for everyone in a Workspace: "Select all" on the consent screen never ticks them. */
export const OWN_TICK_SCOPES: Scope[] = ["workspace:write", "feeds:propose", "decks:write", "analyses:write"];

/** The scopes an assistant may be given on the consent screen (spec 0023); those of spec 0134 only while offered. */
export const ASSISTANT_SCOPES: Scope[] = SCOPES.filter((s) => !KEY_ONLY_SCOPES.includes(s) && (AFTER_A_YES_OFFERED || !AFTER_YES_SCOPES.includes(s)));

/** The ticks shown first under "In Workspaces this assistant creates" (spec 0134): read, submit values, create and change Metrics. */
export const NEW_WORKSPACE_SCOPES: Scope[] = ["metrics:read", "values:submit", "metrics:write", "metrics:edit"];

/** Each scope by the label the key form and the consent screen give it, so a refusal names what to tick. */
export const SCOPE_LABEL: Record<Scope, string> = { "metrics:read": "Read metrics", "values:submit": "Submit values", "metrics:write": "Create metrics", "metrics:edit": "Change metrics", "decks:read": "Read decks", "decks:write": "Build and delete decks", "analyses:write": "Save and delete analyses", "decks:send": "Send decks", "dashboards:read": "Read dashboards", "dashboards:write": "Build dashboards", "alerts:write": "Manage alerts", "actions:read": "Read questions and tasks", "actions:write": "Answer questions and tasks", "actions:ask": "Ask questions and tasks", "away:write": "Set and clear my Away dates", "values:approve": "Approve values", "view-links:write": "Manage View Links", "usage:read": "Read usage figures", "workflows:write": "Build workflows", "workflows:people": "Name who approves and who is told", "shares:write": "Share and answer access requests", "groups:write": "Manage groups", "people:write": "Invite and remove people" , "shares:propose": "Propose sharing", "tags:write": "Rename and merge Tags", "feeds:write": "Create, rename and delete Feeds", "workflows:run": "Run Workflows now", "exports:read": "Fetch a Scheduled Export", "workspaces:create": "Create Workspaces", "people:invite": "Invite people", "shares:confirm": "Share after my yes", "figures:send": "Send figures after my yes", "addresses:new": "Send to new addresses after my yes", "promotions:propose": "Prepare Promotions", "workspace:write": "Change Workspace settings", "kits:offer": "Offer Starter Kits to this Workspace", "feeds:propose": "Propose Feeds" };

/** Why a key without this scope is refused, in the same words wherever it is refused (API and core alike). */
export const scopeRefusal = (scope: Scope) => `This key lacks the scope "${SCOPE_LABEL[scope]}" (${scope}).`;

/** Scopes only a creator whose role may create can give a key. */
export const CREATING_SCOPES: Scope[] = ["metrics:write", "metrics:edit", "dashboards:write", "view-links:write", "workflows:write", "workflows:people", "shares:propose", "decks:send", "promotions:propose", "feeds:propose", "decks:write", "analyses:write"];

/** Refuses an Access Key without the scope; a signed-in person passes (their role decides elsewhere). */
export function assertScope(actor: Actor | KeyActor, scope: Scope): void {
  if (actor.key && !actor.key.scopes.includes(scope)) throw new Forbidden(scopeRefusal(scope));
}

/** Thrown when a request cannot be done for a reason the person asking may be told in words (a period not over, an end
 * date out of range): the API answers 422 with it, and only with errors of this kind (ticket #435). */
export class Refused extends Error {
  constructor(message: string) {
    super(message);
    this.name = "Refused";
  }
}

/** Thrown when an actor may not do or see something; callers turn it into "not found" or "forbidden". */
export class Forbidden extends Error {
  constructor(message = "Forbidden") {
    super(message);
    this.name = "Forbidden";
  }
}

/** Refuses anything from another workspace. Called first by every core function that touches stored rows. */
export function assertSameWorkspace(actor: Actor, ...rows: ({ workspace_id: string } | null | undefined)[]): void {
  for (const row of rows) if (!row || row.workspace_id !== actor.workspaceId) throw new Forbidden();
}

/** Refuses unless the actor's role allows the capability. */
export function assertCan(actor: Actor, capability: Capability): void {
  if (!can(actor, capability)) throw new Forbidden(`Your role cannot ${capability.replace("-", " ")}.`);
}

declare const lineageMark: unique symbol;

/** The party that reads where a Metric is used, across the Workspaces of one Organisation (GLOSSARY: Where used; spec 0120). It is no
 * person: no sign-in, Access Key, role or invitation can produce one. Only `gatherFlow` makes it, for one call, and what it reads is cut
 * to the person by `metricFlow` before anything leaves the core. */
export type LineageReader = {
  readonly [lineageMark]: true;
  readonly metricId: number;
  readonly workspaceId: string;
  /** The Workspaces that may be read: the Metric's own and the others of its Organisation, never one outside it. */
  readonly workspaces: ReadonlySet<string>;
};
