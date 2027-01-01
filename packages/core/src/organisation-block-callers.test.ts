// Who must honour an Organisation Block (GLOSSARY: Organisation Block, Blocked User; spec 0114, ticket #2917). Every place that asks
// "may this person act?" with a Workspace in hand asks `personBlockedIn`, which also knows the Organisation Block; only a place with
// no Workspace (a mail about the account itself) may ask `personBlocked`, the account-wide answer. This test fails when a file asks
// either without being listed: add the file only after deciding which answer its situation needs. Never remove a file to pass.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { findRepoRoot } from "./internal/repo-root.test-helper";

const ROOT = findRepoRoot(__dirname);
const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
  if (f === "node_modules" || f === ".next" || f.startsWith(".")) return [];
  const p = join(dir, f);
  return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f) ? [p] : [];
});
const files = ["packages", "apps", "extensions", "ee"].flatMap((d) => { try { return walk(join(ROOT, d)); } catch { return []; } }).map((p) => [relative(ROOT, p), readFileSync(p, "utf8")] as const);
const hits = (re: RegExp) => files.filter(([, s]) => re.test(s)).map(([f]) => f).sort();
const core = (names: string[]) => names.map((n) => `packages/core/src/${n}.ts`).sort();

/** Files that ask the Workspace-scoped answer: the account block and the Organisation Block both stop the person here. */
const IN_CORE = core([
  "user-block", "organisation-block", "invitations", "action-links", "combined-form", "submissions", "email-resume", "workflows",
  "approval-digest", "teams-replies", "held-replies", "note-question", "slack-inbound", "teams-connection", "page-data",
  "reply-routing", "access-keys", "calendar-links", "spreadsheet-links", "spreadsheet-sources", "mail-capture", "telegram-inbound", "whatsapp-reply",
  "personal-webhook-state", "capture-chat", "approval-takers", "teams-people", "personal-data", "chat-current-workspace", "assistant-connections",
  "send-snapshot", "lock-summary", "auto-snapshots", "heads-up-delivery", "deck-pdf", "usage-set-up",
  // The Owner who switched on adding without asking: the request waits and the switch reads off when that Owner is blocked or the check errors.
  "organisation-auto-approval",
  // The press of Yes on a Chat Proposal acts as the person in this Workspace: a person who is blocked there is refused before anything runs.
  "chat-proposals",
  // Typing "ask Anna ..." in chat acts as the person in this Workspace: a person blocked there is refused before a draft is made.
  "chat-ask-person",
  // A Metric may not be given to a person the Organisation paused, and a Metric File run does not make Metrics for one; both fail closed.
  "metrics", "metrics-from-file-run",
  // The Setup Reminder mail asks both answers before it sends to a person in a Workspace.
  "onboarding-reminders",
  // Naming Submitters for a Hierarchy branch acts as the person in this Workspace: a person blocked there is refused.
  "hierarchy-submitters",
  // The server operator's command acts as the named person in the chosen Workspace: a person blocked there is refused.
  "automation-setup",
  // Setting up a Workspace an assistant or program has just made acts as its person there: asked first, and nothing is set for a paused one.
  "assistant-workspace",
  // A Kit Solution install acts as the person in each Workspace it has just made: asked first, and the install is undone for a paused one.
  "solutions",
  // A Feed Proposal is confirmed and claimed as its proposer: a person blocked here is refused before a key is made.
  "feed-proposals",
  // Setting up a repository (connect, link, allow again) acts as the person in that Workspace: a person blocked there is refused.
  // A connected repository keeps sending, like every Feed; an Owner stops it by revoking the Feed Key.
  "github-connect",
  // A reply from another address is told to the Delivery's recipient: nothing is sent where that person is blocked in the Workspace or that cannot be told.
  "inbound-email",
  // A Closed Workspace: its Owners and Admins download it, and its Owners are mailed; a person blocked or paused there gets neither.
  "workspace-closed-download", "workspace-closing-mail",
  // Whoever named a waiting colleague must not be blocked when Ziffr invites or asks in their name.
  "waiting-submitters",
]);
const IN_WORKSPACE = [...IN_CORE, "ee/promotion/src/access.ts", "ee/promotion/src/apply.ts", "ee/promotion/src/targets.ts", "ee/promotion/src/undo.ts", "ee/hierarchies/src/hierarchies.ts", "ee/hierarchies/src/sums.ts", "ee/hierarchies/src/table.ts"].sort();
/** Files that ask only the account-wide answer, each with why no Workspace is in hand. */
const ACCOUNT_ONLY: Record<string, string> = {
  "packages/core/src/workspace-closed-download.ts": "asks the account-wide answer and personBlockedIn for the closed Workspace",
  "packages/core/src/workspace-closing-mail.ts": "asks the account-wide answer and personBlockedIn for each Owner it mails",
  "packages/core/src/automation-setup.ts": "asks the account first, before there is a Workspace (it may have to make one), then personBlockedIn for the Workspace it acts in",
  "packages/core/src/usage-server-set-up.ts": "asks the account first, before there is a Workspace; it acts in one only through setUpOperations, which asks personBlockedIn for it",
  "packages/core/src/usage-set-up.ts": "setUpOperations asks the account first, before there is a Workspace (it may have to make one), then personBlockedIn for the Workspace it takes",
  "packages/core/src/user-block.ts": "defines both answers; sendingHeldBack asks the account first",
  "packages/core/src/onboarding-reminders.ts": "asks the account-wide answer first, then personBlockedIn for the person's Workspace; a paused account gets no reminder either way",
  "packages/core/src/assistant-first-workspace.ts": "an assistant connected before the first Workspace: the person has none, so only the account can be asked; the one made is checked with personBlockedIn in assistant-workspace",
  "packages/core/src/assistant-connections.ts": "approving a connection for a person with no Workspace asks the account; with a Workspace in hand it asks personBlockedIn",
  "packages/core/src/welcome-mail.ts": "a mail about the account, before any Workspace",
  "packages/core/src/installation-account-deletion-request.ts": "the Installation's own account step, outside any Organisation",
  "packages/core/src/installation-details.ts": "whether the account itself cannot act, for the Installation Admin's button to name a successor; an Organisation Admin cannot be blocked by their Organisation and no Workspace is in hand",
  "packages/core/src/organisation-people.ts": "naming a successor: the person acts on their own account with no Workspace in hand, and a candidate or sole Admin is asked account-wide; the Organisation's own blocks are read from organisation_blocks beside it",
  "packages/core/src/installation-users.ts": "the Installation Admin's list of accounts",
  "packages/core/src/trial-summary.ts": "a mail to a Trial's person about the trial, which has no Organisation of its own",
  "packages/core/src/email-opt-out.ts": "an opt-out must always work for the address, whatever the Organisation says",
  "packages/core/src/organisation-billing-mail.ts": "a mail about an Organisation's Plan, which has no Workspace; it asks the Organisation Block itself (organisation_person_holds_role) before it sends",
  "packages/core/src/organisation-plan.ts": "the Plan page asks the account first; the Organisation Block is asked with the role (organisation_person_holds_role), and the page has no Workspace of its own",
  "packages/core/src/cloud-handover.ts": "a handover is for the person and one Organisation, not a Workspace; the account is asked first, the Organisation Block with the role (organisation_person_holds_role)",
  "packages/core/src/tips.ts": "a tip goes to the account, not to a Workspace",
  "packages/core/src/organisations.ts": "the operator path of organisationActor: an Installation Admin with a blocked account is refused; no Workspace is in hand",
  "packages/core/src/workspace-transfer.ts": "an Organisation Admin answers an offer with no Workspace of the offered one in hand: the account is asked here, the Organisation Block of each Organisation by its own organisation_blocks query",
  "packages/core/src/showcase-keys.ts": "Showcase keys belong to the Showcase, not to an Organisation",
};

/** Modules that build an Actor (written `: Actor = {`, `(): Actor => ({`, `{ ... } as unknown as Actor`, `{ ... } as Actor`, `satisfies Actor` or `<Actor>{`) for a person in a Workspace without asking the block, each with why that is right. A module that
 * builds one is either in IN_WORKSPACE (it asks `personBlockedIn`) or here. */
const ACTS_WITHOUT_ASKING: Record<string, string> = {
  "packages/core/src/assistant-first-workspace.ts": "the Actor only writes the Audit Log lines of the Workspace just made; nothing else runs as the person (makeFirstWorkspace asks personBlockedIn before it sets anything)",
  "packages/core/src/actor.ts": "creatorOf turns an Access Key's creator into their Actor; access-keys asks the block when the key is used",
  "packages/core/src/api-actions.ts": "asks and answers as a key's creator (creatorOf plus the key's name for \"(via …)\"); access-keys asks the block each time the key is used, before any of this runs",
  "packages/core/src/access.ts": "getCanvasData(ws, viewer) is a read for a viewer the page or link has already let in; its Goal note lines (goalNotes) read only the sight-checked Value Notes (currentValueNotes) as that viewer, and every caller asks the block before it loads the canvas",
  "packages/core/src/value-notes.ts": "periodsSeenBy only wraps the Actor it is given (the caller asked the block) to ask which periods that person may see, a read of what a copy may keep; every writer here takes an Actor from its own caller",
  "packages/core/src/analyses-plan.ts": "nobody is acting: it reads what the Workspace's plan includes (the same for every viewer), from the Workspace id only",
  "packages/core/src/deliveries.ts": "nobody is acting: deliverPrompt sends a Prompt for a Rating and reads only whether the Workspace's plan includes Ratings (the same for every viewer), from the Workspace id only; who may be asked is decided before it runs",
  "packages/core/src/rating-values.ts": "nobody is acting: it reads whether the Workspace's plan includes Ratings (the same for every viewer), from the Workspace id only",
  "packages/core/src/view-links.ts": "nobody is acting: a View Link reads the Value Notes it may show as the object's owner or the link's maker; whether the link lives is decided by the link (spec 0114 line 110)",
  "packages/core/src/demo-role-packs.ts": "the demo's own people; the demo is never in an Organisation",
  "packages/core/src/offered-beyond.ts": "nobody is acting: it reads an Offer for a View Link, Snapshot link or Deck share as its maker; whether the link lives is decided by the link; kept by spec 0114 line 110 (a blocked maker's View Links stay by design; Owners can revoke)",
  "packages/core/src/organisation-import.ts": "makes Offers between Workspaces the import has just made for the importer",
  "packages/core/src/organisation-removal.ts": "a stand-in Owner for the Organisation Admin's removal call, whose own right is checked first",
  "packages/core/src/demo-snapshots.ts": "the demo's own people; the demo is never in an Organisation",
  "packages/core/src/first-steps.ts": "makes a brand-new Workspace for the signed-in person; the paused page keeps a blocked person out of the app (open point: creating one inside the paused Organisation)",
  "packages/core/src/practice-copy.ts": "fills a Workspace the person has just made themself",
  "packages/core/src/showcase-runner.ts": "fills a Showcase Workspace the runner has just made, which has no Organisation block",
  "packages/core/src/workspace-import.ts": "writes into a Workspace the person has just made themself",
  "packages/core/src/person-move.ts": "the signed-in person moves their own delivery settings between their own places; it reads and sets nothing of the Workspace's content",
  "packages/core/src/slack-command.ts": "no Workspace is acted in (workspaceId empty); the Workspace list comes from chatWorkspacesOf, which asks the block",
  "packages/core/src/internal/approval-note.ts": "words the note of a message that is already being sent; the Outbox hold on a blocked recipient comes before it",
  "packages/core/src/webhook-inbound.ts": "a Personal Webhook answering as its person: personalWebhookMayHear (personal-webhook-state) asks the block before anything is read or answered",
  "packages/core/src/usage-server-set-up.ts": "setUpOperations (usage-set-up) asks personBlockedIn for the Workspace before it says which one it is, and only then is the person acted as there",
  "packages/core/src/usage-digest.ts": "builds a notice for the owner, sent through deliverNotice, which holds a blocked recipient's message in the Outbox",
};

/** The ways an Actor is written: a typed object, a cast (also through `unknown` or `never` for an object with a role), `satisfies`,
 * and an arrow function typed to return one. */
const BUILDS_ACTOR = /(?::\s*Actor\s*=\s*\{|\}\s*as\s+(?:unknown\s+as\s+)?Actor\b(?!\[)|\}\s*satisfies\s+Actor\b|<Actor>\s*\{|\):\s*(?:Promise<)?Actor>?\s*=>\s*\(?\{|\brole\b[^{}]*\}\s*as\s+never\b)/;

describe("Organisation Block callers", () => {
  it("every file asking personBlockedIn is listed", () => {
    expect(hits(/\bpersonBlockedIn\(/)).toEqual(IN_WORKSPACE);
  });
  it("every file asking the account-wide personBlocked is listed with why", () => {
    expect(hits(/\bpersonBlocked\(/)).toEqual(Object.keys(ACCOUNT_ONLY).sort());
  });
  it("every core file that builds an Actor for a person in a Workspace asks personBlockedIn or is justified", () => {
    const building = files.filter(([f, s]) => f.startsWith("packages/core/src/") && !f.startsWith("packages/core/src/test/") && BUILDS_ACTOR.test(s)).map(([f]) => f).sort();
    const unlisted = building.filter((f) => !IN_WORKSPACE.includes(f) && !(f in ACTS_WITHOUT_ASKING));
    expect(unlisted).toEqual([]);
    // A justification is dropped once the file asks the block itself, and every one names a file that still builds an Actor.
    expect(Object.keys(ACTS_WITHOUT_ASKING).filter((f) => !building.includes(f) || IN_WORKSPACE.includes(f))).toEqual([]);
  });
});
