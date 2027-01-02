// Demo Mode is read-only (spec 0029, #271; GLOSSARY: Demo Mode): every server action, run during a demo visit as one
// of the demo's made-up people, refuses with the one sentence and changes no row. The table below names every export
// of every "use server" file, so a new action fails here until someone says what it does in the demo. The database's
// own refusal and the seed are tested in the core (packages/core/src/demo-read-only.db.test.ts).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { demoReadOnlyWords } from "@ziffr/core/demo";
import { BUILT_IN_DESIGNS } from "@ziffr/core/built-in-designs";
import { STANDARD_THEMES } from "@ziffr/core/standard-themes";
import { themeToFile } from "@ziffr/core/theme-file";
import { assertDemoIsOnlyWorkspace, demoBackToSeed, demoFingerprint, demoFullSeed, demoGeneration, demoLatestId, demoOpenForVisitors, demoWalkClearCounts, demoWalkIds, demoWalkOutbound } from "@ziffr/core/test/demo-walk";
import { demoCountRows, demoLatestRow } from "@ziffr/core/test/demo-walk-metrics";
import { DEMO_BUDGET_USED, DEMO_BUSY, DEMO_GOING_FAST, DEMO_METRIC_WORDS, DEMO_SEEDED_WORDS, DEMO_SHOWCASE, DEMO_STALE, DEMO_VALUE_WORDS } from "@ziffr/core/demo-words";
import { demoAllows, demoClassOf } from "@ziffr/core/demo-changes";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
// A demo visit as Sara, the demo's Owner, who may try everything a role allows.
const jar = vi.hoisted(() => ({ "ziffr-demo": { value: "1" }, "ziffr-viewer": { value: "sara" } } as Record<string, { value: string }>));
// Each change comes from an address of its own (a network of its own): the walk makes far more of a kind than one address may in a
// window (its share of the cap, final review D2), and the shares are tried by their own tests.
const from = vi.hoisted(() => ({ n: 0 }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => jar[name], set: () => {}, delete: () => {}, getAll: () => [] }),
  headers: async () => { from.n += 1; return new Headers({ host: "ziffr.test", "x-forwarded-for": `198.${(from.n >> 8) & 255}.${from.n & 255}.9` }); },
}));

const APP = join(__dirname);
const files = (function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(n) && !/\.test\.tsx?$/.test(n) && /^\s*["']use server["']/.test(readFileSync(p, "utf8")) ? [p] : [];
  });
})(APP);

/** A small Pack of one Metric, for installing one in the demo. */
const PACK = JSON.stringify({
  format: "ziffr.pack/1", id: "visitor/one-metric", name: "One metric", version: "1.0.0", summary: "One Metric.", author: { name: "A visitor" },
  license: "CC-BY-4.0", ziffr: ">=0.11", contents: { metrics: [{ key: "visits", metric: { format: "ziffr.metric/1", name: "Site visits", period: "month", aggregation: "sum", polarity: "higher" } }] },
});

/** The demo's ids the actions are called with, read once. */
type Ids = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- ids and seed objects of every shape
let ids: Ids = {};
const form = (o: Record<string, string | string[]>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) for (const x of [v].flat()) f.append(k, x);
  return f;
};
const day = (n = 0) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

// What each action is called with, or why it is not a change to the demo: it reads, it acts outside the demo
// Workspace (signing in, the Installation, a trial's guide), or only chooses whose view is shown.
// `nothing`: in the seeded demo there is nothing for it to change (no such row), so it answers before any write; the
// rows are checked all the same.
// `blocked`: refused with the sentence and no row changes. `open`: succeeds and some row of the demo changes (none yet: a
// later ticket of spec 0051 moves an action here and in demo-changes.ts together). The class must agree with demo-changes.ts.
type Case = { blocked: (i: Ids) => unknown[] } | { open: (i: Ids) => unknown[]; nothing?: string } | { reads: (i: Ids) => unknown[] } | { nothing: string; blocked: (i: Ids) => unknown[] } | { outside: string };
const CASES: Record<string, Case> = {
  // Spreadsheet Sources (spec 0147): the demo has none and may start none.
  "sources/spreadsheet/actions:savePlacesAction": { blocked: () => [null, [], []] },
  "sources/spreadsheet/actions:sendValuesAction": { nothing: "the demo holds no Spreadsheet Source, so the answer is that it was not found", blocked: () => [1, [], []] },
  "sources/spreadsheet/actions:readingContextAction": { reads: () => [1] },
  "sources/spreadsheet/actions:renameSourceAction": { nothing: "the demo holds no Spreadsheet Source, so the answer is that it was not found", blocked: () => [1, "Visitor"] },
  "sources/spreadsheet/actions:deleteSourceAction": { nothing: "the demo holds no Spreadsheet Source, so the answer is that it was not found", blocked: () => [1] },
  "sources/spreadsheet/actions:removePlaceAction": { nothing: "the demo holds no Spreadsheet Source, so the answer is that it was not found", blocked: (i) => [1, i.ownMetric] },
  "sources/spreadsheet/reminder-actions:reminderNextAction": { reads: (i) => [[i.ownMetric]] },
  "sources/spreadsheet/reminder-actions:setReminderAction": { nothing: "the demo holds no Spreadsheet Source, so there is no reminder to switch", blocked: (i) => [[i.ownMetric], true] },
  "metrics/[slug]/formula-actions:setMetricFormulaAction": { blocked: (i) => [i.ownMetric, "1 + 1"] },
  "metrics/[slug]/expected-actions:setExpectedDaysAction": { blocked: (i) => [i.ownMetric, 5] },
  "metrics/[slug]/expected-actions:setLateTellAction": { blocked: (i) => [i.ownMetric, true] },
  "approval-hand-over-actions:approvalTakers": { reads: (i) => [i.approval] },
  "approval-hand-over-actions:handOverApproval": { blocked: (i) => [i.approval, "someone"] },
  "access-actions:whoCanSee": { reads: (i) => ["dashboard", i.dashboard] },
  "access-actions:accessWays": { reads: (i) => ["dashboard", i.dashboard] },
  "access-actions:hiddenPlacementCount": { reads: (i) => [i.ownMetric] },
  "access-actions:takeMetricOffHidden": { blocked: (i) => [i.ownMetric] },
  "access-actions:requestAccess": { nothing: "Sara sees every dashboard of the demo, so there is nothing to ask for", open: (i) => ["dashboard", i.otherDashboard] },
  "access-actions:decideAccess": { nothing: "the demo holds no access request to decide", open: () => [1, true] },
  "actions:setViewer": { outside: "chooses whose view is shown: a cookie, no row" },
  "actions:createMetric": { open: () => [form({ name: "Visitor metric", period: "month", format: "number", submission_rule: "overwrite", polarity: "higher", aggregation: "sum", decimals: "0", sources: "web_form" })] },
  "actions:createMetricToConnect": { open: () => [form({ name: "Visitor metric", period: "month", format: "number", submission_rule: "overwrite", polarity: "higher", aggregation: "sum", decimals: "0", sources: "web_form" })] },
  "metrics/new/rating/actions:createRatingAction": { open: () => [{ name: "Visitor rating", description: "", period: "month", polarity: "higher", scalePreset: "1-5", steps: [] }] },
  // The demo seeds no Rating, so this pass copies a Metric that is none (refused, not in the demo's words); a visitor's own Rating is made and copied in the ticket 11 walk below.
  "metrics/new/rating/actions:copyRatingWithScaleAction": { nothing: "the demo seeds no Rating, so the copy of a Metric that is none is refused for that before the demo's sentence; the walk below copies a visitor's own Rating", open: (i) => [i.ownMetric, { name: "Visitor rating copy", scalePreset: "1-5", steps: [] }] },
  "actions:createDerivedMetric": { open: () => [null, form({ name: "Visitor calculation", formula: "{revenue} * 2" })] },
  "actions:simulateMessage": { reads: () => [{ source: "slack", sender: "@sara", text: "closed 2 deals" }] },
  // They record, where visitors may change the demo, what the previews only say would happen (spec 0051, ticket 8): the answer lands in the demo's
  // Thread, values and Outbox, and nothing is sent. The previews above stay reads.
  "actions:recordSimulatedMessage": { open: () => [{ source: "slack", sender: "@sara", text: "closed 2 deals" }] },
  "connector-actions:recordSimulatedReply": { open: (i) => [i.actionDelivery, "Done, see the sheet"] },
  "connector-actions:recordSimulatedTicketClose": { open: (i) => [i.ticketDelivery] },
  "connector-actions:recordSimulatedPromptAnswer": { open: (i) => [i.promptDelivery, "42"] },
  "actions:submitWebForm": { open: (i) => [i.formCode, null, form({ value: "42" })] },
  "actions:submitCombinedWebForm": { nothing: "the demo asks for each figure in a message of its own, so it has no combined form link", blocked: () => ["x".repeat(43), null, form({ "value-1": "42" })] },
  "actions:createAction": { open: (i) => [{ metricId: i.metric, period: i.period, assigneeId: "ben", question: "Why?" }] },
  "actions:replyToAction": { open: (i) => [i.action, form({ body: "A reply" })] },
  "actions:decideCorrection": { nothing: "the demo holds no proposed Correction", open: (i) => [i.message, true] },
  "actions:setActionStatus": { open: (i) => [i.action, "open"] },
  "assistant-actions:disconnectAssistant": { nothing: "the demo has no connected assistants", blocked: () => [1] },
  "assistant-actions:disconnectAssistantEverywhere": { nothing: "the demo has no connected assistants", blocked: () => ["00000000-0000-4000-8000-000000000001"] },
  "assistant-actions:setAssistantNewWorkspaceScopes": { nothing: "the demo has no connected assistants", blocked: () => ["00000000-0000-4000-8000-000000000000", ["metrics:read"]] },
  "assistant-actions:setAssistantScopes": { nothing: "the demo has no connected assistants", blocked: () => [1, ["metrics:read"]] },
  "assistant-actions:makeAssistantDefault": { nothing: "the demo has no connected assistants", blocked: () => ["00000000-0000-4000-8000-000000000001", "00000000-0000-4000-8000-000000000002"] },
  "assistant-actions:addAssistantWorkspace": { nothing: "the demo has no connected assistants", blocked: () => [{ keyId: 1 }, "00000000-0000-4000-8000-000000000002", ["metrics:read"]] },
  "assistant-actions:undoAssistantChange": { nothing: "the demo has no connected assistants", blocked: () => ["00000000-0000-4000-8000-000000000001"] },
  "assistant-actions:assistantWasNotMe": { nothing: "the demo has no connected assistants", blocked: () => ["00000000-0000-4000-8000-000000000001"] },
  "auth-actions:sendSignInLink": { outside: "signing in, not the demo Workspace" },
  "auth-actions:verifySignInCode": { outside: "signing in, not the demo Workspace" },
  "auth-actions:signInWith": { outside: "signing in, not the demo Workspace" },
  "person-move-actions:previewPersonMoveAction": { outside: "checks a Person Move file of the signed-in person; the demo has no account of its own and refuses" },
  "person-move-actions:importPersonMoveAction": { outside: "reads a Person Move file into the signed-in person's account; the demo has no account of its own and refuses" },
  "auth-actions:signInAsInvited": { outside: "signs out from an invitation page to sign in as the invited address; the demo has no invitation pages" },
  "auth-actions:takeInvitedAddress": { outside: "fills the sign-in form after signing out from an invitation page; the demo has no invitation pages" },
  "auth-actions:deleteNewAccount": { outside: "deletes the account the current sign-in made, from an invitation page; the demo has no invitation pages and refuses" },
  "auth-actions:signOut": { outside: "signing out, not the demo Workspace" },
  "showcase/actions:switchShowcaseViewer": { outside: "a Showcase visit's own session rows and cookies, never the demo Workspace; refuses anyone without a live visit" },
  "showcase/actions:openShowcaseWithWord": { outside: "the Showcase front page, before any session: opens a Showcase visit of made-up people with an Access Word; touches no demo Workspace" },
  "showcase/partner/actions:extendShowcaseAction": { outside: "a Showcase Partner's own Showcases, Keys and Access Words on a Showcase Installation, never the demo Workspace; refused in the demo" },
  "showcase/partner/actions:deleteShowcaseAction": { outside: "a Showcase Partner's own Showcases, Keys and Access Words on a Showcase Installation, never the demo Workspace; refused in the demo" },
  "showcase/partner/actions:revokeKeyAction": { outside: "a Showcase Partner's own Showcases, Keys and Access Words on a Showcase Installation, never the demo Workspace; refused in the demo" },
  "showcase/partner/actions:makeWordAction": { outside: "a Showcase Partner's own Showcases, Keys and Access Words on a Showcase Installation, never the demo Workspace; refused in the demo" },
  "showcase/partner/actions:revokeWordAction": { outside: "a Showcase Partner's own Showcases, Keys and Access Words on a Showcase Installation, never the demo Workspace; refused in the demo" },
  "showcase/partner/upload/actions:uploadShowcaseAction": { outside: "a Showcase Partner's own Showcase File and build jobs on a Showcase Installation, never the demo Workspace; refused in the demo" },
  "showcase/partner/upload/actions:jobStateAction": { outside: "a Showcase Partner's own Showcase File and build jobs on a Showcase Installation, never the demo Workspace; refused in the demo" },
  "workspace-import-actions:openImported": { outside: "opens a Workspace of one's own that an import made, never the demo" },
  "first-steps/actions:makeWorkspace": { outside: "First Steps makes a Workspace of one's own, never the demo" },
  "first-steps/waiting-assistants-actions:disconnectWaiting": { outside: "for a signed-in person with no Workspace; the demo person has one" },
  "first-steps/actions:saveName": { outside: "First Steps asks for a name when sign-in gave none; the core refuses a made-up person" },
  "first-steps/actions:saveAbout": { outside: "First Steps sends the demo away; the core refuses it (saveFirstStepsAbout)" },
  "first-steps/actions:saveInvited": { outside: "the demo has no Invitations; the core refuses a demo actor" },
  "first-steps/actions:finishInvited": { outside: "the demo has no Invitations; the core refuses a demo actor" },
  "first-steps/actions:saveAnswers": { outside: "the Owner answers First Steps again; the core refuses a demo actor" },
  "first-steps/actions:hideNextStepLine": { outside: "the Owner hides the line about the next open step; the core refuses a demo actor" },
  "first-steps/actions:leaveFirstSteps": { outside: "the Owner leaves First Steps for later; the core refuses a demo actor" },
  "use-pack/actions:leaveFirstSteps": { outside: "an Owner leaves First Steps for later from a set-up; the core refuses a demo actor" },
  "use-pack/actions:makeWorkspaceForKit": { outside: "makes a Workspace for a Starter Kit; the core refuses a demo actor" },
  "first-steps/dashboard-actions:makeFirstDashboard": { outside: "First Steps' last chapter; the core refuses the demo and Guests" },
  "first-steps/dashboard-actions:addEarlier": { outside: "First Steps records a person's own earlier values; the demo has no First Steps" },
  "first-steps/dashboard-actions:sendFirstNumber": { outside: "First Steps sends a person's own number; the demo has no First Steps" },
  "first-steps/actions:readSet": { outside: "First Steps' ready-made sets, for an Owner or Admin; reads only; the core refuses a demo actor" },
  "first-steps/actions:readSets": { outside: "First Steps' ready-made sets, for an Owner or Admin; reads only; the core offers a demo actor none" },
  "first-steps/value-actions:askByEmail": { outside: "First Steps' last screens, for the Owner of a Workspace it made; the core refuses a demo actor" },
  "first-steps/value-actions:chooseProvider": { outside: "First Steps' last screens, for the Owner of a Workspace it made; the core refuses a demo actor" },
  "first-steps/value-actions:emailAgain": { outside: "First Steps' last screens, for the Owner of a Workspace it made; the core refuses a demo actor" },
  "first-steps/value-actions:lookForValue": { outside: "First Steps' last screens, for the Owner of a Workspace it made; the core refuses a demo actor" },
  "first-steps/value-actions:pickValueMetric": { outside: "First Steps' last screens, for the Owner of a Workspace it made; the core refuses a demo actor" },
  "first-steps/value-actions:readDone": { outside: "First Steps' last screens, for the Owner of a Workspace it made; the core refuses a demo actor" },
  "first-steps/value-actions:readFirstValue": { outside: "First Steps' last screens, for the Owner of a Workspace it made; the core refuses a demo actor" },
  "first-steps/value-actions:readSender": { outside: "First Steps' last screens, for the Owner of a Workspace it made; the core refuses a demo actor" },
  "first-steps/value-actions:typeValue": { outside: "First Steps' last screens, for the Owner of a Workspace it made; the core refuses a demo actor" },
  "use-pack/actions:askPeopleNow": { outside: "asks the people of a set-up in a Workspace of one's own; the core refuses a demo actor; switched off" },
  "use-pack/actions:changeHolder": { outside: "changes who approves in a Workspace of one's own; the core refuses a demo actor; switched off" },
  "use-pack/actions:choosePackProviders": { outside: "chooses providers in a Workspace of one's own; the core refuses a demo actor; switched off" },
  "use-pack/actions:confirmPackCheck": { outside: "confirms one's own check of a value after a set-up; the core refuses a demo actor; switched off" },
  "use-pack/actions:finishPackNext": { outside: "makes a Feed and its key in a Workspace of one's own; the core refuses a demo actor; switched off" },
  "use-pack/actions:invitePeople": { outside: "invites the people of a set-up; the core refuses a demo actor; switched off" },
  "use-pack/actions:readHolderPlan": { outside: "reads what changing who approves would do; the core refuses a demo actor; switched off" },
  "use-pack/actions:readPackNext": { outside: "reads the steps a set-up Pack lists; the core refuses a demo actor; switched off" },
  "use-pack/actions:readPackInvite": { outside: "reads where the invitations of a set-up stand; the core refuses a demo actor; switched off" },
  "use-pack/actions:savePackNumbers": { outside: "sets targets in a Workspace of one's own; the core refuses a demo actor; switched off" },
  "use-pack/actions:sendPackNumber": { outside: "records the first number of an Owner after a set-up; the core refuses a demo actor; switched off" },
  "use-pack/actions:checkPackStart": { outside: "reads what a guided Pack set-up would make; the core refuses a demo actor; switched off" },
  "use-pack/actions:setUpHierarchies": { outside: "makes a Starter Kit's Hierarchies in a Workspace of one's own; the core refuses a demo actor; switched off" },
  "use-pack/actions:takePackStartStep": { outside: "sets a Pack up in a Workspace of one's own; the core refuses a demo actor; switched off" },
  "r/recipient-actions:askForLink": { outside: "a Recipient of a real Owner asks for a sign-in link; the demo has none and the core finds no invitation" },
  "r/recipient-actions:redeemLink": { outside: "a Recipient of a real Owner signs in; the demo has none" },
  "r/recipient-actions:confirmNumber": { outside: "a Recipient of a real Owner confirms a Release; the demo has none" },
  "r/recipient-actions:leaveReader": { outside: "a Recipient signs out of the reader; nothing of the demo is touched" },
  "r/recipient-actions:makeSpreadsheetLink": { outside: "a Recipient of a real Owner makes a spreadsheet address; the demo has none" },
  "r/recipient-actions:stopSpreadsheetLink": { outside: "a Recipient of a real Owner stops a spreadsheet address; the demo has none" },
  // Release Lists (spec 0081): an Owner's numbers sent to people outside; the demo has none, and the screen offers nothing there.
  "decks/own-powerpoint/actions:removeFile": { blocked: () => ["00000000-0000-4000-8000-000000000001"] },
  "decks/own-powerpoint/actions:figuresOf": { blocked: () => [[1]] },
  "decks/own-powerpoint/actions:keepSpots": { blocked: () => ["00000000-0000-4000-8000-000000000001", []] },
  "kit-offers/actions:previewOffer": { blocked: () => ["00000000-0000-4000-8000-000000000001"] },
  "kit-offers/actions:acceptOffer": { blocked: () => ["00000000-0000-4000-8000-000000000001", { unsigned: true, assistantTexts: true }] },
  "kit-offers/actions:declineOffer": { blocked: () => ["00000000-0000-4000-8000-000000000001"] },
  "kit-offers/actions:downloadKitFlow": { blocked: () => ["00000000-0000-4000-8000-000000000001", "weekly.json"] },
  "kit-offers/actions:planConnect": { blocked: () => ["00000000-0000-4000-8000-000000000001", "weekly.json"] },
  "kit-offers/actions:connectFlow": { blocked: () => [{ offerId: "00000000-0000-4000-8000-000000000001", file: "weekly.json", metrics: {}, feedId: "", feedName: "n8n" }] },
  "settings/promotions/actions:applyAction": { blocked: () => [{ targetWorkspaceId: "00000000-0000-4000-8000-000000000001", token: "t", parts: [], acceptBreaking: [], takeSource: [], ownerId: "", newParts: [], confirmOpen: [], confirmReveal: [], archive: [] }] },
  "settings/promotions/actions:pairAction": { blocked: () => ["00000000-0000-4000-8000-000000000001", [{ kind: "metric", sourceId: "1", targetId: "2" }]] },
  "settings/promotions/actions:unpairAction": { blocked: () => ["00000000-0000-4000-8000-000000000001", "metric", "1"] },
  "settings/promotions/actions:undoAction": { blocked: () => ["00000000-0000-4000-8000-000000000001", { open: false, reveal: false }] },
  "settings/release-lists/actions:startDomain": { blocked: () => ["example.test"] },
  "settings/release-lists/actions:checkDomain": { blocked: () => [] },
  "settings/release-lists/actions:releaseDomain": { blocked: () => [] },
  "settings/release-lists/actions:makeList": { blocked: () => ["Board numbers"] },
  "settings/export/actions:checkExportSelection": { reads: () => [{}] },
  "settings/release-lists/actions:previewAddMetric": { reads: () => ["00000000-0000-4000-8000-000000000001", 1] },
  "settings/release-lists/actions:addMetric": { blocked: () => ["00000000-0000-4000-8000-000000000001", 1, false] },
  "settings/release-lists/actions:publish": { blocked: () => ["00000000-0000-4000-8000-000000000001", 1, "New figure"] },
  "settings/release-lists/actions:withdraw": { blocked: () => ["00000000-0000-4000-8000-000000000001", "Wrong figure"] },
  "settings/release-lists/actions:setReminder": { blocked: () => ["00000000-0000-4000-8000-000000000001", "month", 3] },
  "settings/workspace/billing-actions:offerBillingTo": { blocked: () => ["00000000-0000-4000-8000-000000000001"] },
  "settings/workspace/billing-actions:takeOverBilling": { blocked: () => [] },
  "settings/workspace/billing-actions:acceptBillingOffer": { blocked: () => [] },
  "settings/workspace/billing-actions:declineBillingOffer": { blocked: () => [] },
  "settings/workspace/billing-actions:withdrawBillingOffer": { blocked: () => [] },
  "settings/release-lists/actions:sendNoticesAgain": { blocked: () => ["00000000-0000-4000-8000-000000000001"] },
  "settings/release-lists/actions:invite": { blocked: () => ["00000000-0000-4000-8000-000000000001", "reader@example.test"] },
  "settings/release-lists/actions:revokeAccess": { blocked: () => ["00000000-0000-4000-8000-000000000001", false] },
  "settings/release-lists/actions:hideEverything": { blocked: () => ["00000000-0000-4000-8000-000000000001"] },
  "settings/release-lists/actions:eraseRecipient": { blocked: () => ["00000000-0000-4000-8000-000000000001"] },
  "act/action-link-actions:actOnLink": { outside: "acts through a link in a message of a real Workspace; the core refuses the demo Workspace" },
  "act/action-link-actions:openLink": { outside: "opens a link in a message of a real Workspace; the core finds none in the demo Workspace" },
  "act/action-link-actions:reportNotMe": { outside: "ends one's own links of a real Workspace; the demo has none and the core refuses" },
  "act/action-link-actions:allowLinksAgain": { outside: "allows one's own links again in a real Workspace; the demo has none to allow" },
  "act/action-link-actions:allowLinksAgainFor": { outside: "an Owner allows another person's links again in a real Workspace; the demo has none to allow" },
  "act/action-link-actions:reopenLinkedQuestion": { outside: "reopens an answer given through a link; the demo has none and the core refuses" },
  "auth-actions:switchWorkspace": { outside: "chooses one's own Workspace: a cookie" },
  "auth-actions:acceptInvite": { outside: "joins a real Workspace by its invitation" },
  "auth-actions:askToJoin": { outside: "asks to join a real Workspace" },
  "auth-actions:endMyTrial": { outside: "a Trial Workspace, never the demo" },
  "metrics/offered/[id]/notes-actions:addNote": { nothing: "the demo holds no Offer, so there is no Offered Metric to write on", blocked: () => [] },
  "metrics/offered/[id]/notes-actions:startThread": { nothing: "the demo holds no Offer, so there is no Offered Metric to write on", blocked: () => [] },
  "metrics/offered/[id]/notes-actions:replyThread": { nothing: "the demo holds no Offer, so there is no Offered Metric to write on", blocked: () => [] },
  "metrics/offered/[id]/notes-actions:deleteNote": { nothing: "the demo holds no Offer, so there is no Offered Metric to write on", blocked: () => [] },
  "calendar-link-actions:makeCalendarLink": { blocked: () => [{}] },
  "calendar-link-actions:setCalendarNoNames": { nothing: "nobody in the demo has a Calendar Link", blocked: () => [true] },
  "calendar-link-actions:revokeCalendarLink": { nothing: "nobody in the demo has a Calendar Link", blocked: () => [] },
  "metrics/bulk-actions:describeTicked": { blocked: (i) => ["tags", [i.metric]] },
  "metrics/bulk-actions:previewTicked": { blocked: (i) => ["archive", [i.metric], {}] },
  "metrics/bulk-actions:applyTicked": { blocked: (i) => ["archive", [i.metric], {}] },
  "metrics/bulk-actions:replayBatch": { blocked: () => ["undo", 100001] },
  "spreadsheet-link-actions:makeSpreadsheetLink": { blocked: (i) => ["Board sheet", [i.metric]] },
  "spreadsheet-link-actions:revokeSpreadsheetLink": { nothing: "nobody in the demo has a Spreadsheet Link", blocked: () => ["00000000-0000-4000-8000-000000000000"] },
  "spreadsheet-link-actions:setSpreadsheetLinks": { blocked: () => [false] },
  "canvas-actions:placeWidget": { open: (i) => [i.dashboard, { type: "metric", id: i.metric }] },
  "canvas-actions:saveDashboardText": { open: (i) => [i.dashboard, { name: "Renamed by a visitor" }] },
  "canvas-actions:saveLayout": { open: (i) => [i.dashboard, [{ i: String(i.widget), x: 0, y: 0, w: 4, h: 3 }]] },
  "canvas-actions:updateWidget": { open: (i) => [i.widget, { title: "Retitled" }] },
  "canvas-actions:applyTemplate": { open: (i) => [i.widget, i.template, [[i.metric]]] },
  "canvas-actions:removeWidget": { open: (i) => [i.widget] },
  "canvas-actions:saveToPool": { open: (i) => [{ type: "widget", id: i.widget }, "Pooled"] },
  "canvas-actions:deleteSavedWidget": { open: (i) => [i.savedWidget] },
  "canvas-actions:createDashboardNamed": { open: () => ["Visitor dashboard"] },
  "canvas-actions:setShare": { nothing: "Ben may hold this Share already, so nothing changes", open: (i) => ["dashboard", i.dashboard, "ben", "editor"] },
  "canvas-actions:setGroupShare": { open: (i) => ["dashboard", i.dashboard, i.group, "viewer"] },
  "canvas-actions:canvasAdd": { blocked: (i) => [[i.metric]] },
  "canvas-actions:canvasRemove": { nothing: "nothing is on the demo's analysis canvas to remove", blocked: (i) => [i.metric] },
  "canvas-actions:getHistory": { reads: (i) => [i.metric] },
  "canvas-actions:readThread": { reads: (i) => [i.action] },
  "canvas-actions:offeredPick": { reads: (i) => [i.dashboard] },
  "canvas-actions:metricsWithBreakdown": { reads: () => [] },
  "canvas-actions:peopleWhoSee": { reads: (i) => [i.metric, []] },
  "picker-metric-actions:mayMakeMetric": { reads: () => [] },
  "picker-metric-actions:makePickerMetric": { blocked: () => ["Orders"] },
  "picker-metric-actions:makeWidgetMetric": { blocked: (i) => [i.widget, "Orders"] },
  "dashboards/metric-set-actions:loadMetricSet": { reads: (i) => [i.dashboard] },
  "dashboards/widget-metrics-actions:loadWidgetMetrics": { reads: (i) => [i.widget] },
  "dashboards/widget-metrics-actions:saveWidgetMetrics": { nothing: "the widget these cases use takes no list of Metrics, so it answers before any write", open: (i) => [i.widget, [i.metric]] },
  "dashboards/metric-set-actions:countForEveryWidget": { reads: (i) => [i.dashboard, i.metric] },
  "dashboards/metric-set-actions:saveMetricSet": { blocked: (i) => [i.dashboard, [i.metric]] },
  "dashboards/delete-actions:deleteDashboardAction": { blocked: (i) => [i.dashboard, "Anything"] },
  "dashboards/metric-set-actions:addMetricToEveryWidget": { blocked: (i) => [i.dashboard, i.metric] },
  "picker-actions:pickerExample": { reads: () => ["forecast", "month"] },
  "picker-actions:analyzeData": { reads: (i) => [[i.metric]] },
  "picker-actions:analyzeQuestions": { reads: (i) => [[i.metric], []] },
  "picker-actions:analyzeRemember": { reads: (i) => [{ question: "forecast", metricIds: [i.metric], slots: { metric: [i.metric] }, settings: {} }] },
  "picker-actions:pickerRun": { reads: (i) => [{ entry: "forecast", slots: { metric: [i.metric] } }] },
  "picker-actions:standingRun": { reads: (i) => [{ peers: [i.metric, i.metric, i.metric] }] },
  "picker-actions:standingState": { reads: () => [2] },
  "canvas-actions:assignInPlace": { open: (i) => [{ metricId: i.metric, period: i.period, assigneeId: "ben", kind: "task", text: "Check this" }] },
  "canvas-actions:markTaskDone": { nothing: "Sara has no open task in the demo", open: (i) => [i.task] },
  "connector-actions:sendTestMessage": { blocked: () => ["email"] },
  "connector-actions:startChannelTest": { blocked: () => ["email"] },
  "connector-actions:channelTestStatus": { reads: () => [] },
  "connector-actions:sendScreenLink": { blocked: () => ["/paste-values"] },
  "inbox/actions:replyInInbox": { blocked: () => [1, "x"] },
  "inbox/actions:sendInboxChat": { blocked: () => ["x"] },
  "inbox/actions:markInboxRead": { blocked: () => ["x"] },
  "connector-actions:sendPracticeSample": { blocked: () => ["roundup"] },
  "connector-actions:showPracticeMe": { blocked: () => ["task"] },
  "connector-actions:showPracticeMeInOwn": { blocked: () => ["x", "task"] },
  "connector-actions:setTelegram": { blocked: () => [true] },
  "connector-actions:teamsConnectCode": { blocked: () => [] },
  "connector-actions:disconnectTeams": { blocked: () => [] },
  "connector-actions:teamsLinkCode": { blocked: () => [] },
  "connector-actions:teamsFormLinkStart": { nothing: "Teams is not connected in the demo", blocked: (i) => [i.formCode] },
  "connector-actions:unlinkTeams": { blocked: () => [] },
  "connector-actions:teamsOptBackIn": { nothing: "nobody in the demo stopped Teams reminders", blocked: () => [] },
  "connector-actions:telegramLinkStart": { blocked: () => [] },
  "connector-actions:whatsappLinkStart": { blocked: () => [] },
  "connector-actions:whatsappFormLinkStart": { nothing: "WhatsApp is not connected in the demo", blocked: (i) => [i.formCode] },
  "connector-actions:whatsappUnlink": { nothing: "nobody in the demo is linked to WhatsApp", blocked: () => [] },
  "connector-actions:telegramFormLinkStart": { nothing: "Telegram is off in the demo", blocked: (i) => [i.formCode] },
  "connector-actions:telegramRemindersAgain": { nothing: "nobody in the demo stopped Telegram reminders", blocked: () => [] },
  "connector-actions:telegramUnlink": { nothing: "nobody in the demo is linked to Telegram", blocked: () => [] },
  "connector-actions:emailRemindersAgain": { nothing: "nobody in the demo stopped email reminders", blocked: () => [] },
  "connector-actions:connectSlack": { blocked: () => [] },
  "connector-actions:disconnectSlack": { blocked: () => [] },
  "connector-actions:setSlackHere": { blocked: () => [] },
  "connector-actions:connectWhatsApp": { blocked: () => [] },
  "connector-actions:disconnectWhatsApp": { blocked: () => [] },
  "connector-actions:setWhatsAppCap": { blocked: () => [] },
  "connector-actions:setWhatsAppHere": { blocked: () => [] },
  "connector-actions:setWhatsAppMarketingAllowed": { blocked: () => [true] },
  "connector-actions:whatsappTemplatesSubmitAgain": { blocked: () => [] },
  "connector-actions:slackLinkCode": { nothing: "Slack is not connected in the demo", blocked: () => [] },
  "connector-actions:slackRemindersAgain": { nothing: "nobody in the demo stopped Slack reminders", blocked: () => [] },
  "pin-actions:pinDashboard": { blocked: (i) => [i.dashboard] },
  "pin-actions:unpinDashboard": { blocked: (i) => [i.dashboard] },
  "pin-actions:reorderPinned": { blocked: () => [[]] },
  "metric-pin-actions:pinMetric": { blocked: (i) => [i.metric] },
  "metric-pin-actions:setPinView": { blocked: (i) => [i.metric, "number"] },
  "metric-pin-actions:unpinMetric": { blocked: (i) => [i.metric] },
  "alert-actions:createAlert": { blocked: (i) => [{ metricId: i.metric, condition: { kind: "at_or_above", value: "1" } }] },
  "alert-actions:updateAlert": { nothing: "the demo has no Alert of the visitor's own", blocked: () => [1, { paused: true }] },
  "alert-actions:deleteAlert": { nothing: "the demo has no Alert of the visitor's own", blocked: () => [1] },
  "tell-actions:setTellStopped": { blocked: () => [1, true] },
  "connector-actions:unlinkSlack": { nothing: "nobody in the demo is linked to Slack", blocked: () => [] },
  "connector-actions:setPreference": { open: () => ["sara", "question", "slack"] },
  "connector-actions:simulateReply": { reads: (i) => [i.actionDelivery, "Done, see the sheet"] },
  "connector-actions:simulateTicketClose": { reads: (i) => [i.ticketDelivery] },
  "connector-actions:sendDueReminders": { nothing: "nothing is due right after the seed, which sent the reminders", open: () => [] },
  "connector-actions:askForMissingValues": { nothing: "the seed already asked for every missing value", open: () => [] },
  "connector-actions:simulatePromptAnswer": { reads: (i) => [i.promptDelivery, "42"] },
  "convert-actions:makeDeck": { open: (i) => [i.dashboard] },
  "convert-actions:makeDeckFromSnapshot": { open: (i) => [i.snapshot] },
  // Onto a new deck: making it is the change.
  "convert-actions:addSnapshotToDeck": { open: (i) => [i.snapshot, null] },
  "convert-actions:addToDeck": { open: (i) => [i.widget, null] },
  "convert-actions:deckChoices": { reads: () => [] },
  "deck-actions:deckShareLeftOut": { reads: (i) => [i.deck] },
  "deck-file-actions:readDeckForFile": { reads: (i) => [i.deck, "powerpoint"] },
  "dashboard-template-actions:createFromDashboardTemplate": { open: (i) => ["overview", "From a template", [[i.metric], [i.metric], [i.metric], [i.metric]]] },
  "dashboard-template-actions:draftDashboardTemplate": { reads: (i) => [i.dashboard] },
  "dashboard-template-actions:saveAsDashboardTemplate": { open: (i) => [{ dashboardId: i.dashboard, name: "Visitor template", description: "", labels: [] }] },
  "deck-workflow-template-actions:saveAsDeckTemplate": { nothing: "Sara's seeded deck is a drawn one, which holds nothing to save", open: (i) => [{ deckId: i.deck, name: "Visitor deck template", description: "", labels: [], choices: {} }] },
  "deck-workflow-template-actions:createDeckFromTemplate": { nothing: "the demo has no Deck Templates", open: () => [1, "From a template", []] },
  "deck-workflow-template-actions:saveAsWorkflowTemplate": { blocked: (i) => [{ workflowId: i.workflow, name: "Visitor workflow template", description: "" }] },
  "made-deck-actions:clearMadeAnswers": { blocked: (i) => [i.deck] },
  "made-deck-actions:footerOfMadeDeck": { blocked: (i) => [i.deck, "A footer"] },
  "made-deck-actions:makeDeckFromDashboardForm": { blocked: (i) => [null, form({ dashboard: String(i.dashboard) })] },
  "made-deck-actions:makeSlidesAgain": { blocked: (i) => [i.deck] },
  "made-deck-actions:renameMadeDeck": { blocked: (i) => [i.deck, "Renamed deck"] },
  "made-deck-actions:saveMadeSlides": { blocked: (i) => [i.deck, { slides: [] }] },
  "made-deck-actions:themeOfMadeDeck": { blocked: (i) => [i.deck, null] },
  "deck-workflow-template-actions:createWorkflowFromTemplate": { nothing: "the demo has no Workflow Templates", blocked: () => [1, "From a template", []] },
  "deck-actions:deleteDeck": { open: (i) => [i.deck] },
  "deck-actions:noteDeckExport": { nothing: "it only records an Audit event, and the demo keeps no Audit Log", blocked: (i) => [i.deck, "pdf"] },
  "design-actions:addViewDesign": { blocked: () => [JSON.stringify(BUILT_IN_DESIGNS.number)] },
  "design-actions:removeViewDesign": { nothing: "the demo has no View Designs", blocked: () => [1] },
  "fill-in-actions:fillInForSubmitter": { open: (i) => [{ metricId: i.metric, period: "2026-03-01", for: "someone", value: "42" }] },
  "feed-actions:createFeed": { blocked: () => ["Visitor feed"] },
  "feed-actions:createFeedWithSetup": { blocked: () => [{ name: "Visitor feed", metrics: [] }] },
  "feed-actions:renameFeed": { blocked: () => ["feed-x", "Renamed"] },
  "feed-actions:setFeedSchedule": { blocked: () => ["feed-x", { kind: "hourly" }, null] },
  "feed-actions:feedRunState": { blocked: () => ["feed-x"] },
  "feed-actions:metricFeedRuns": { reads: (i) => [String(i.metric)] },
  "feed-actions:runFeed": { blocked: () => ["feed-x"] },
  "feed-actions:acceptFeedRunSuggestion": { blocked: () => ["feed-x", "https://example.com/x"] },
  "feed-actions:dismissFeedSuggestion": { blocked: () => ["feed-x"] },
  "feed-actions:saveFeedRunAddress": { blocked: () => ["feed-x", "https://example.com/x"] },
  "feed-actions:setFeedWinsOverPeople": { blocked: () => ["feed-x", false] },
  "feed-actions:deleteFeed": { blocked: () => ["feed-x"] },
  "feed-proposal-actions:confirmFeed": { nothing: "the demo has no Feed Proposals", blocked: () => [1, "x"] },
  "feed-proposal-actions:declineFeed": { nothing: "the demo has no Feed Proposals", blocked: () => [1] },
  "feed-proposal-actions:newFeedCode": { nothing: "the demo has no Feed Proposals", blocked: () => [1] },
  "feed-actions:createFeedKey": { blocked: () => ["feed-x", { name: "k", expiresOn: day(30) }] },
  "feed-actions:revokeFeedKey": { blocked: () => [1] },
  "feed-actions:replaceFeedSecret": { blocked: () => ["feed-x"] },
  "feed-actions:addFeedToMetric": { nothing: "the demo has no Feeds", blocked: (i) => [i.metric, "feed-x"] },
  "feed-template-actions:makeZapierBlocks": { nothing: "the demo has no Feeds", blocked: (i) => [{ metrics: [i.metric], feedId: null, newFeedName: "x", makeKey: false }] },
  "feed-template-actions:emailTemplateSteps": { nothing: "the demo has no Feeds", blocked: (i) => [{ tool: "n8n", template: "google-sheets", metrics: [i.metric], feedId: "feed-x" }] },
  "feed-template-actions:downloadFeedTemplate": { nothing: "the demo has no Feeds", blocked: (i) => [{ template: "google-sheets", metrics: [i.metric], feedId: null, newFeedName: "x", makeKey: false }] },
  "feed-actions:removeFeedFromMetric": { nothing: "the demo has no Feeds", blocked: (i) => [i.metric, "feed-x"] },
  "feed-actions:setFeedFigure": { nothing: "the demo has no Feeds", blocked: (i) => [i.metric, "feed-x", "stage=won"] },
  "feed-check-actions:checkFeedSetupAction": { nothing: "the demo has no Feeds", blocked: () => ["feed-x"] },
  "metrics/connect-actions:connectData": { reads: (i) => [i.metric] },
  "feedback-actions:sendFeedback": { nothing: "feedback is hosted Ziffr only, never in the demo, and the core refuses a demo actor", blocked: () => [{ kind: "idea", words: "More charts", route: "/dashboards" }] },
  "feedback-actions:myFeedback": { nothing: "feedback is hosted Ziffr only, never in the demo, and the core refuses a demo actor", blocked: () => [] },
  "feedback-actions:myFeedbackThread": { nothing: "feedback is hosted Ziffr only, never in the demo, and the core refuses a demo actor", blocked: () => ["00000000-0000-0000-0000-000000000000"] },
  "feedback-actions:replyToMyFeedback": { nothing: "feedback is hosted Ziffr only, never in the demo, and the core refuses a demo actor", blocked: () => [{ id: "00000000-0000-0000-0000-000000000000", words: "Thanks" }] },
  "feedback-prompt-actions:feedbackPromptShown": { nothing: "the card is never shown in the demo, and the core refuses a demo actor", blocked: () => [] },
  "feedback-prompt-actions:stopFeedbackPrompt": { nothing: "the card is never shown in the demo, and the core refuses a demo actor", blocked: () => ["never"] },
  "feedback-prompt-actions:sayWhatIsMissing": { nothing: "the card is never shown in the demo, and the core refuses a demo actor", blocked: () => ["More charts"] },
  "home-actions:setHome": { blocked: (i) => [i.dashboard] },
  "home-actions:tryExample": { nothing: "the demo is no trial, and the core refuses a demo actor", blocked: () => [] },
  "home-actions:removeExample": { nothing: "the demo has no trial example, and the core refuses a demo actor", blocked: (i) => [i.dashboard] },
  "server/actions:restartEngine": { outside: "the server the Installation runs on, not the demo Workspace" },
  "server/actions:backUpNow": { outside: "the server the Installation runs on, not the demo Workspace" },
  "server/actions:askRestore": { outside: "the server the Installation runs on, not the demo Workspace" },
  "server/actions:askExport": { outside: "the server the Installation runs on, not the demo Workspace" },
  "server/actions:saveWindow": { outside: "the server the Installation runs on, not the demo Workspace" },
  "server/actions:askCall": { outside: "the server the Installation runs on, not the demo Workspace" },
  "installation-license-actions:uploadLicense": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:claimInstallation": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:noteMarketplaceNotice": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:setMarketplaceConnection": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:loadInstallationSuccessors": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:nameInstallationSuccessor": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:addInstallationAdmin": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:requestAccountDeletion": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:removeInstallationAdmin": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:saveInstallationSettings": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:checkTelegram": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:receiveTestEmail": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:confirmMailServerName": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:sendTestEmail": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:liftMailBlock": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:startTelegramTest": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:setWorkspaceLimit": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:blockUser": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:unblockUser": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:closeWorkspace": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:reopenWorkspace": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:deleteUserAccount": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:cancelWaitingDeletion": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:endAccessAgain": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:signOutUser": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:signOutEverywhere": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:endWorkspaceTrial": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:extendTrial": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:createInstallationAnnouncement": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:updateInstallationAnnouncement": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:setInstallationAnnouncementActive": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:deleteInstallationAnnouncement": { outside: "the Installation, not the demo Workspace" },
  "installation-feedback-actions:approveFeedbackAction": { outside: "the Installation, not the demo Workspace" },
  "installation-feedback-actions:rejectFeedbackAction": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:changeWorkspaceKey": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:makeInboundSecret": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:makeUsageKey": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:revokeUsageKey": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:makePracticeWorkspace": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:startOverPracticeWorkspace": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:deletePracticeWorkspace": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:startReplyTest": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:replyTestStatus": { outside: "the Installation, not the demo Workspace" },
  "installation-actions:telegramTestStatus": { outside: "the Installation, not the demo Workspace" },
  "webhook-workflow-actions:downloadWebhookWorkflow": { nothing: "the demo has no Webhooks", blocked: () => ["todoist-to-ziffr.json"] },
  "personal-webhook-actions:createPersonalWebhook": { blocked: () => [{ name: "Visitor hook", url: "https://example.test/hook", events: ["action.done"], metricIds: [] }] },
  "personal-webhook-actions:updatePersonalWebhook": { blocked: () => ["00000000-0000-4000-8000-000000000001", { name: "Renamed" }] },
  "personal-webhook-actions:replacePersonalWebhookSecret": { blocked: () => ["00000000-0000-4000-8000-000000000001"] },
  "personal-webhook-actions:setPersonalWebhookEnabled": { blocked: () => ["00000000-0000-4000-8000-000000000001", false] },
  "personal-webhook-actions:deletePersonalWebhook": { blocked: () => ["00000000-0000-4000-8000-000000000001"] },
  "personal-webhook-actions:forgetHiddenPersonalMetrics": { blocked: () => ["00000000-0000-4000-8000-000000000001"] },
  "personal-webhook-actions:sendTestPersonalWebhook": { blocked: () => ["00000000-0000-4000-8000-000000000001"] },
  "personal-webhook-actions:setPersonalWebhooksAllowed": { blocked: () => [true] },
  "personal-webhook-actions:removePersonalWebhook": { blocked: () => ["00000000-0000-4000-8000-000000000001"] },
  "webhook-actions:createWebhook": { blocked: () => [{ name: "Visitor hook", url: "https://example.test/hook", events: ["action.done"] }] },
  "webhook-actions:updateWebhook": { blocked: () => ["00000000-0000-4000-8000-000000000001", { name: "Renamed" }] },
  "webhook-actions:replaceWebhookSecret": { blocked: () => ["00000000-0000-4000-8000-000000000001"] },
  "webhook-actions:setWebhookEnabled": { blocked: () => ["00000000-0000-4000-8000-000000000001", false] },
  "webhook-actions:deleteWebhook": { blocked: () => ["00000000-0000-4000-8000-000000000001"] },
  "webhook-actions:sendTestWebhook": { blocked: () => ["00000000-0000-4000-8000-000000000001"] },
  "webhook-actions:resendWebhookSend": { blocked: () => ["00000000-0000-4000-8000-000000000001"] },
  "key-actions:createKey": { blocked: () => [{ name: "Visitor key", scopes: ["metrics:read"], expiresOn: day(30) }] },
  "key-actions:revokeSpreadsheetKeyOfWorkspace": { blocked: () => ["00000000-0000-0000-0000-000000000000"] },
  "key-actions:revokeKey": { nothing: "the demo has no Access Keys", blocked: () => [1] },
  "oauth/authorize/actions:answerConsent": { outside: "connects an assistant to one's own Workspace; refused during a demo visit" },
  "metric-about-actions:metricAboutAction": { reads: () => [1] },
  "observation-actions:observationDetailsAction": { reads: () => ["revenue", "2026-03-01"] },
  "paste-actions:previewPaste": { reads: () => [{ text: "Revenue\t42" }] },
  "paste-actions:pasteReasonsFor": { reads: () => ["rev"] },
  "paste-actions:recordPaste": { open: () => [{ text: "Revenue\t42" }] },
  "paste-actions:pasteTemplateFile": { reads: () => [{ kind: "rows" }] },
  "quick-look-actions:dashboardStatusList": { reads: (i) => [i.dashboard] },
  "quick-look-actions:metricQuickLook": { reads: () => ["revenue"] },
  "quick-look-actions:quickLookTimeline": { reads: () => ["revenue"] },
  // Update Requests (spec 0149): the demo never sends one, so these are refused for the demo and only answer that.
  "update-request-actions:updateRequestState": { reads: (i) => [{ dashboardId: i.dashboard }] },
  "update-request-actions:previewUpdate": { reads: (i) => [{ dashboardId: i.dashboard }] },
  "update-request-actions:sendUpdate": { nothing: "the demo never sends an Update Request", blocked: (i) => [{ dashboardId: i.dashboard }] },
  "update-request-actions:cancelUpdate": { nothing: "the demo has no Update Request to cancel", blocked: () => [1] },
  "home-waiting-actions:giveAllValues": { nothing: "no number of the demo's is asked of Sara on Home, so the core refuses before any write", open: () => [[{ slug: "revenue", period: "2026-01-01", value: "1" }]] },
  "home-waiting-actions:answerOnHome": { open: (i) => [i.action, "reply", "A reply"] },
  "home-waiting-actions:approvalAbout": { reads: () => [1] },
  "home-waiting-actions:giveAllForm": { reads: () => [[]] },
  "metric-actions-actions:metricActions": { reads: () => [["revenue"]] },
  // Reading or fetching a Pack is refused in the demo like a change: it would make work for an anonymous visitor.
  "pack-actions:readSolutionFile": { blocked: () => [PACK] },
  "pack-actions:installSolutionFile": { blocked: () => [PACK, { unsigned: true, assistantTexts: true }] },
  "pack-actions:removeSolutionAction": { blocked: () => [1, []] },
  "pack-actions:readPack": { blocked: () => [PACK] },
  "settings-actions:setDeveloperTools": { blocked: () => [true] },
  "developer-actions:checkStarterKit": { blocked: () => [{ text: PACK }] },
  "pack-actions:comparePackDraftFile": { blocked: () => ["00000000-0000-4000-8000-000000000000", "{}"] },
  "pack-actions:downloadPackDraftFile": { blocked: () => ["00000000-0000-4000-8000-000000000000"] },
  "pack-actions:removePackDraft": { blocked: () => ["00000000-0000-4000-8000-000000000000"] },
  "pack-actions:replacePackDraftFile": { blocked: () => ["00000000-0000-4000-8000-000000000000", "{}", ""] },
  "pack-actions:uploadPackDraftFile": { blocked: () => ["{}"] },
  "pack-actions:importDraftFromGithub": { blocked: () => ["https://github.com/acme/packs/blob/main/a.pack.json"] },
  "pack-actions:checkDraftOnGithub": { blocked: () => ["00000000-0000-4000-8000-000000000000"] },
  "pack-actions:exportAsPack": { reads: (i) => [{ id: "visitor/export", name: "Export", version: "1.0.0", summary: "An export.", author: "A visitor", license: "CC-BY-4.0" }, { metrics: [i.metric] }] },
  "pack-actions:tryAsPack": { outside: "reads the file an export would write, for a try of its set-up; writes nothing; switched off" },
  "pack-actions:exportWhoDoesWhat": { outside: "reads who does what for an export; writes nothing; switched off" },
  "pack-actions:exportNameCheck": { outside: "reads the file an export would write and checks it for names; writes nothing; switched off" },
  "pack-actions:themeLogoPreview": { reads: () => [1] },
  "pack-guide-actions:readPackGuides": { reads: () => [] },
  "pack-guide-actions:readPackGuide": { reads: () => [1] },
  "pack-guide-actions:describePack": { reads: (i) => ["visitor/export", { metrics: [i.metric] }] },
  "pack-guide-actions:checkPackDescription": { reads: () => [{ whatItsFor: "A guide." }, {}] },
  // "What's in it" of a Pack Draft (spec 0073): the demo keeps no draft.
  "pack-draft-actions:createDraftFromPick": { blocked: () => ["A visitor's Pack", { metrics: [1] }] },
  "pack-draft-actions:addPickToDraft": { blocked: () => ["00000000-0000-4000-8000-000000000000", { metrics: [1] }] },
  "pack-draft-actions:previewRetake": { blocked: () => ["00000000-0000-4000-8000-000000000000", "revenue"] },
  "pack-draft-actions:takeItAgain": { blocked: () => ["00000000-0000-4000-8000-000000000000", "revenue", "x"] },
  "pack-draft-actions:previewRemoval": { blocked: () => ["00000000-0000-4000-8000-000000000000", "revenue"] },
  "pack-draft-actions:removeDraftItem": { blocked: () => ["00000000-0000-4000-8000-000000000000", "revenue", "x"] },
  "pack-draft-actions:saveDraftAbout": { blocked: () => ["00000000-0000-4000-8000-000000000000", {}] },
  "pack-draft-actions:saveDraftMadeFor": { blocked: () => ["00000000-0000-4000-8000-000000000000", {}] },
  "pack-draft-actions:saveDraftSetUp": { blocked: () => ["00000000-0000-4000-8000-000000000000", {}] },
  "pack-draft-actions:saveDraftClassification": { blocked: () => ["00000000-0000-4000-8000-000000000000", {}] },
  "pack-draft-actions:addDraftFeed": { blocked: () => ["00000000-0000-4000-8000-000000000000", "00000000-0000-4000-8000-000000000000", "any"] },
  "pack-draft-actions:addDraftFlows": { blocked: () => ["00000000-0000-4000-8000-000000000000", { "a.json": '{"nodes":[],"connections":{}}' }] },
  "pack-draft-actions:confirmDraftValues": { blocked: () => ["00000000-0000-4000-8000-000000000000", {}, ""] },
  "pack-draft-actions:removeDraftFlow": { blocked: () => ["00000000-0000-4000-8000-000000000000", "a.json"] },
  "pack-draft-actions:prepareDraftHandOver": { blocked: () => ["00000000-0000-4000-8000-000000000000"] },
  "pack-draft-actions:keepDraftStatusKey": { blocked: () => ["00000000-0000-4000-8000-000000000000", "", ""] },
  "pack-draft-actions:checkDraftStatus": { blocked: () => ["00000000-0000-4000-8000-000000000000"] },
  "pack-draft-actions:checkDraftStatuses": { blocked: () => [] },
  "pack-actions:installPack": { blocked: () => [PACK, { unsigned: true, assistantTexts: true }] },
  "pack-actions:favouriteStarterKit": { blocked: () => ["ziffr/sales", true] },
  "pack-actions:readUpdate": { nothing: "the demo has no Pack installed to update", blocked: () => [1, PACK] },
  "pack-actions:updatePack": { nothing: "the demo has no Pack installed to update", blocked: () => [1, PACK, { unsigned: true, assistantTexts: true }] },
  "pack-actions:readUninstallPlan": { nothing: "the demo has no Pack installed to uninstall", blocked: () => [1] },
  "pack-actions:uninstall": { nothing: "the demo has no Pack installed to uninstall", blocked: () => [1] },
  "pack-actions:searchPacks": { blocked: () => ["saas"] },
  "pack-actions:offerDashboardPacks": { blocked: () => [] },
  "pack-actions:drawMarketplacePacks": { blocked: () => [[{ packId: "ziffr/saas-metrics", version: "1.0.0" }]] },
  "pack-actions:readKitComments": { blocked: () => ["ziffr/saas-metrics", 1] },
  "pack-actions:installSolutionFromTheMarketplace": { nothing: "the Marketplace connection is off here, so nothing is fetched to install", blocked: () => ["ziffr/saas-metrics", "1.0.0", {}] },
  "pack-actions:installFromTheMarketplace": { nothing: "the Marketplace connection is off here, so nothing is fetched to install", blocked: () => ["ziffr/saas-metrics", "1.0.0", { assistantTexts: true }] },
  "pack-actions:addLookedAtFromTheMarketplace": { nothing: "the Marketplace connection is off here, so nothing is fetched to install", blocked: () => ["ziffr/saas-metrics", "1.0.0", { assistantTexts: true, fileMark: "0".repeat(64) }] },
  "pack-actions:readMarketplaceUpdatePlan": { nothing: "the demo has no Pack installed to update", blocked: () => [1, "1.0.0"] },
  "pack-actions:updateFromTheMarketplace": { nothing: "the demo has no Pack installed to update", blocked: () => [1, "1.0.0", { assistantTexts: true }] },
  "pack-actions:readIncludedPackFile": { blocked: () => ["ziffr/sales"] },
  "pack-actions:installIncludedPackFile": { blocked: () => ["ziffr/sales", { assistantTexts: true }] },
  "settings/usage/actions:setUpUsageFigures": { blocked: () => ["workspace"] },
  "pack-actions:readIncludedUpdatePlan": { nothing: "the demo has no Pack installed to update", blocked: () => [1] },
  "pack-actions:updateIncludedPackFile": { nothing: "the demo has no Pack installed to update", blocked: () => [1, { assistantTexts: true }] },
  "pack-actions:takeOffer": { nothing: "the demo has no new version of a Pack's item waiting", blocked: () => ["templates", 1] },
  "pack-setup-actions:packSetup": { blocked: () => [1] },
  "pack-setup-actions:planSetUp": { blocked: () => [1, { metrics: ["orders"] }] },
  "pack-setup-actions:lineStart": { blocked: () => [1, "site"] },
  "pack-setup-actions:fillMadeUpNumbers": { blocked: () => [1, 0] },
  "pack-setup-actions:setUpPack": { nothing: "the demo has no installed Pack to set up from", blocked: () => [1, { metrics: ["orders"] }] },
  "pack-setup-actions:pickMetrics": { nothing: "the demo has no installed Pack to pick from", blocked: () => [1, ["orders"]] },
  "value-note-actions:writeNote": { blocked: (i) => [i.ownMetric, "2026-01-01", "A visitor's words"] },
  "value-note-actions:saveFormNote": { nothing: "the demo asks for no note, so no form of it holds a code to save one with", blocked: () => ["x".repeat(43), "A visitor's words"] },
  "series-actions:setAskNoteForMetrics": { blocked: (i) => [[i.ownMetric], "never"] },
  "value-note-actions:correctNote": { blocked: () => [1, "A visitor's words"] },
  "value-note-actions:removeNote": { blocked: () => [1] },
  "value-note-actions:deleteNoteForGood": { blocked: () => [1] },
  "total-actions:createTotal": { blocked: (i) => [{ name: "All", parts: [i.ownMetric] }] },
  "total-actions:addTotalPart": { blocked: (i) => [i.ownMetric, i.ownMetric, "2026-01-01"] },
  "total-actions:setTotalPartPeriods": { blocked: (i) => [i.ownMetric, i.ownMetric, "2026-01-01"] },
  "total-actions:removeTotalPart": { blocked: (i) => [i.ownMetric, i.ownMetric] },
  "total-actions:setTotalTargets": { blocked: (i) => [i.ownMetric, "parts"] },
  "total-actions:previewTotalOpening": { blocked: (i) => [i.ownMetric] },
  "total-actions:openTotal": { blocked: (i) => [i.ownMetric, "shown"] },
  "total-actions:closeTotal": { blocked: (i) => [i.ownMetric] },
  "retention-actions:previewRetention": { blocked: (i) => [i.ownMetric, { keep_months: 25, then: "delete" }] },
  "retention-actions:setMetricRetention": { blocked: (i) => [i.ownMetric, { keep_months: 25, then: "delete" }, "shown"] },
  "retention-actions:cancelMetricRetention": { blocked: (i) => [i.ownMetric] },
  "retention-actions:setWorkspaceRetention": { blocked: () => [{ keep_months: 25, then: "delete" }] },
  "retention-actions:previewRetentionForAll": { blocked: () => [{ keep_months: 25, then: "delete" }] },
  "retention-actions:applyRetentionToAll": { blocked: () => [{ keep_months: 25, then: "delete" }, "shown", "delete"] },
  "search-actions:searchEverything": { reads: () => ["churn march 2026"] },
  "search-actions:searchStart": { reads: () => [] },
  "series-actions:sameNamedMetrics": { reads: () => ["Revenue"] },
  "series-actions:saveSeriesRows": { open: (i) => [i.metric, "target", [{ period: i.period, value: 10 }], "Visitor target"] },
  "series-actions:removeSeriesRows": { open: (i) => [i.targetMetric, "target", [i.targetPeriod]] },
  "metric-delete-actions:previewMetricDelete": { reads: (i) => [[i.ownMetric], { dashboards: false, decks: false, viewLinks: false }] },
  "metric-delete-actions:deleteMetrics": { blocked: (i) => [[i.ownMetric], { dashboards: true, decks: true, viewLinks: true }, i.ownMetricName, ""] },
  "metric-delete-actions:archiveInstead": { blocked: (i) => [[i.ownMetric]] },
  "metric-file-actions:previewMetricFile": { blocked: () => ["Name\nA Metric"] },
  "metric-file-actions:createMetricsFromMetricFile": { blocked: () => ["Name\nA Metric", "key"] },
  "hierarchy-actions:previewTree": { blocked: () => [{ name: "Sales", from: "2026-01", file: "Item,Parent,Owner email\nGroup,," }] },
  "hierarchy-actions:createTree": { blocked: () => [{ name: "Sales", from: "2026-01", file: "Item,Parent,Owner email\nGroup,,", previewKey: "key" }] },
  "hierarchy-actions:changeTree": { blocked: () => [{ change: "add", hierarchyId: "x", version: 1, from: "2026-01", name: "North", parentId: "" }] },
  "hierarchy-actions:addNumber": { blocked: () => [{ hierarchyId: "x", name: "Revenue", rule: "own", period: "month", aggregation: "sum", unit: "" }] },
  "hierarchy-actions:changeNumber": { blocked: () => [{ hierarchyId: "x", numberId: "x", name: "Revenue", rule: "own", period: "month", unit: "" }] },
  "hierarchy-actions:dropNumber": { blocked: () => [{ hierarchyId: "x", numberId: "x" }] },
  "hierarchy-actions:bringBackNumber": { blocked: () => [{ hierarchyId: "x", numberId: "x" }] },
  "hierarchy-actions:changeRollUp": { blocked: () => [{ hierarchyId: "x", numberId: "x", ownCounts: true, from: "2026-01-01" }] },
  "hierarchy-values-actions:previewValues": { blocked: () => [{ hierarchyId: "x", file: "Item,Number,Period,Value" }] },
  "hierarchy-values-actions:recordValues": { blocked: () => [{ hierarchyId: "x", file: "Item,Number,Period,Value", expected: {} }] },
  "hierarchy-values-actions:templateFile": { blocked: () => ["x"] },
  "hierarchy-actions:changeTellLeads": { blocked: () => [{ hierarchyId: "x", numberId: "x", on: true }] },
  "hierarchy-actions:previewSubmitters": { blocked: () => [{ hierarchyId: "x", personIds: ["x"], remove: false }] },
  "hierarchy-actions:changeSubmitters": { blocked: () => [{ hierarchyId: "x", personIds: ["x"], remove: false }] },
  "hierarchy-actions:changeItemAccess": { blocked: () => [{ hierarchyId: "x", itemId: "x", personId: "x" }] },
  "hierarchy-remind-actions:remindCell": { blocked: () => [{ itemId: "x", numberId: "x", period: "2026-01-01" }] },
  "kit-unlock-actions:enterKitCode": { blocked: () => ["a-kit", "a-code"] },
  "series-actions:handOverMetricTo": { blocked: (i) => [i.ownMetric, "t-nobody"] },
  "series-actions:archiveMetric": { open: (i) => [i.ownMetric] },
  // Every Metric of the demo is shared or drawn, where switching on is refused in words before any write, so the closed-setting check has no sentence to meet; a visitor's own free Metric is hidden in demo-open-metrics.db.test.ts.
  "series-actions:setMetricHidden": { open: (i) => [i.ownMetric, true], nothing: "hiding is refused in words for the demo's shared Metrics" },
  "series-actions:restoreMetric": { nothing: "no Metric of the demo is archived", open: (i) => [i.ownMetric] },
  "tag-actions:addTags": { open: (i) => [i.ownMetric, ["visitor"]] },
  "tag-actions:removeTag": { open: (i) => [i.ownMetric, "visitor"] },
  "tag-actions:tagImpact": { reads: () => ["00000000-0000-4000-8000-000000000000"] },
  "tag-actions:renameTag": { open: () => ["00000000-0000-4000-8000-000000000000", "Visitors"] },
  "tag-actions:mergeTags": { open: () => ["00000000-0000-4000-8000-000000000000", "00000000-0000-4000-8000-000000000001"] },
  "tag-actions:deleteTag": { open: () => ["00000000-0000-4000-8000-000000000000"] },
  "usage-actions:archiveUnused": { blocked: (i) => [[i.ownMetric]] },
  "content/actions:revokeTickedLinks": { blocked: () => [[1]] },
  "content/actions:handOverTicked": { blocked: () => [[[{ kind: "dashboard", id: 1 }], "someone", true]] },
  "content/actions:archiveTicked": { blocked: () => [[[{ kind: "dashboard", id: 1 }], true]] },
  "content/actions:archiveEverything": { blocked: () => [["someone", true]] },
  "content/actions:createTickedLinks": { blocked: () => [[[{ kind: "dashboard", id: 1 }]]] },
  "content/actions:previewContentDeleteAction": { reads: () => [[{ kind: "deck", id: 1 }], false] },
  "content/actions:deleteContentAction": { blocked: () => [[{ kind: "deck", id: 1 }], true, "x", "y"] },
  "content/actions:handOverEverything": { blocked: () => [["someone", "someone-else", true]] },
  "size-actions:archiveForRoom": { blocked: (i) => [[i.ownMetric]] },
  // The demo takes no value this way and keeps no message or choice, so there is nothing to refuse.
  "send/actions:sendQuickValue": { nothing: "Quick add is off in the demo", blocked: () => ["Revenue 42"] },
  "send/actions:finishKept": { nothing: "the demo keeps no message", blocked: () => ["00000000-0000-4000-8000-000000000000"] },
  "send/actions:createOffered": { nothing: "the demo keeps no message and offers no Metric", blocked: () => ["00000000-0000-4000-8000-000000000000", { part: 0, words: "Weight 75" }] },
  "send/actions:discardKept": { nothing: "the demo keeps no message", blocked: () => ["00000000-0000-4000-8000-000000000000"] },
  "send/actions:forgetChoice": { nothing: "the demo remembers no choice", blocked: () => ["00000000-0000-4000-8000-000000000000"] },
  "series-actions:setMetricSources": { open: (i) => [i.ownMetric, ["web_form", "slack"]] },
  "series-actions:updateMetricDetails": { open: (i) => [i.ownMetric, { description: "Changed by a visitor" }] },
  "series-actions:askMeNow": { open: (i) => [i.ownMetric] },
  "series-actions:recordValue": { open: (i) => [i.ownMetric, { value: "42" }] },
  "series-actions:recordCheckIn": { nothing: "the demo seeds no Rating, so a check-in on a Metric that is none is refused before any write", open: (i) => [i.ownMetric, { step: 1 }] },
  // The demo keeps no record of what was sent (value_recordings is closed to it), so it offers no Undo and refuses one.
  "series-actions:undoRecordedValue": { blocked: (i) => ["revenue", i.period, 1] },
  "metrics/[slug]/consolidate-actions:consolidateReadings": { blocked: (i) => [1, i.period, "1:1"] },
  "series-actions:undoRecordedValues": { blocked: (i) => ["revenue", [{ period: i.period, recording: 1 }]] },
  "settings-actions:updateMyProfile": { blocked: () => [{ name: "Not Sara" }] },
  "settings-actions:setMyBusinessFunction": { blocked: () => ["sales"] },
  "settings-actions:requestAccountDeletion": { blocked: () => [] },
  "settings-actions:confirmAccountDeletion": { blocked: () => ["123456"] },
  "settings-actions:keepMyAccount": { blocked: () => [] },
  "settings-actions:loadAdminSuccessors": { reads: () => ["someone-else"] },
  "settings-actions:appointAdminSuccessor": { blocked: () => ["someone-else", "someone"] },
  "settings-actions:requestWorkspaceDeletion": { blocked: () => ["Visitor company"] },
  "settings-actions:cancelWorkspaceDeletion": { blocked: () => [] },
  "settings-actions:deleteWorkspaceNow": { blocked: () => ["Visitor company"] },
  "settings-actions:setAppLookChoice": { outside: "in the demo nothing is stored: the action skips the core call" },
  "settings-actions:addWorkspaceAppLook": { blocked: () => ["Mine", { light: {}, dark: {} }] },
  "settings-actions:saveWorkspaceAppLook": { blocked: () => ["00000000-0000-0000-0000-000000000000", { light: {}, dark: {} }] },
  "settings-actions:renameWorkspaceAppLook": { blocked: () => ["00000000-0000-0000-0000-000000000000", "Mine"] },
  "settings-actions:applyWorkspaceAppLook": { blocked: () => [null] },
  "settings-actions:deleteWorkspaceAppLook": { blocked: () => ["00000000-0000-0000-0000-000000000000"] },
  "settings-actions:setAppearance": { outside: "in the demo the choice is a cookie of the visitor's browser, no row" },
  "settings-actions:renameWorkspace": { blocked: () => ["Visitor's company"] },
  "settings-actions:setYearStart": { blocked: () => [4] },
  "settings-actions:setMyQuietHours": { blocked: () => [{ fromHour: 19, toHour: 7, days: [0, 6], timeZone: null }] },
  "settings-actions:setWorkspaceQuietHours": { blocked: () => [{ fromHour: 19, toHour: 7, days: [] }] },
  "settings-actions:setNumberStyle": { blocked: () => ["1.234,5"] },
  "settings-actions:setAnswerLanguages": { blocked: () => [["en", "de"]] },
  "settings-actions:setAttainmentMethod": { blocked: () => ["distance"] },
  "settings-actions:setWorkspaceStage": { blocked: () => ["test"] },
  "settings-actions:setHoldWhatGoesOut": { blocked: () => [true] },
  "settings-actions:whatWouldBeSent": { blocked: () => [] },
  "settings-actions:setTesters": { blocked: () => [[]] },
  "settings-actions:fillMadeUpValues": { blocked: () => [[1]] },
  "settings-actions:removeMadeUpValues": { blocked: () => [[1]] },
  "settings-actions:setQuickAdd": { blocked: () => [false] },
  "settings-actions:setAssistantsActAfterYes": { blocked: () => [false] },
  "settings-actions:setAcceptsOffers": { blocked: () => [true] },
  "ask-ziffr-actions:saveAskKey": { blocked: () => [{ provider: "anthropic", key: "sk-ant-demo", privacyAcknowledged: true }] },
  "ask-ziffr-actions:replaceAskKey": { blocked: () => [{ provider: "anthropic", key: "sk-ant-demo", privacyAcknowledged: true }] },
  "ask-ziffr-actions:removeAskKey": { blocked: () => [] },
  "ask-ziffr-actions:setAskEnabled": { blocked: () => [false] },
  "ask-ziffr-actions:setAskChatWrites": { blocked: () => [false] },
  "ask-ziffr-actions:setAskLimits": { blocked: () => [5, 50] },
  "ask-ziffr-actions:setAskMemoryChoice": { blocked: () => ["24h"] },
  "ask-ziffr-actions:setAskQualityChoice": { blocked: () => ["better"] },
  "settings-actions:renameOrganisation": { blocked: () => ["org-id", "Name"] },
  "organisation/people/actions:makeOrganisationAdmin": { blocked: () => ["person-id"] },
  "organisation/people/actions:stepDownAsOrganisationAdmin": { blocked: () => [] },
  "organisation/people/actions:blockOrganisationPerson": { blocked: () => ["person-id"] },
  "organisation/people/actions:unblockOrganisationPerson": { blocked: () => ["person-id"] },
  "organisation/people/actions:unblockDeletedOrganisationAccount": { blocked: () => ["00000000-0000-4000-8000-000000000000"] },
  "organisation/billing/actions:offerBilling": { blocked: () => ["person-id"] },
  "organisation/billing/actions:withdrawBillingOffer": { blocked: () => [] },
  "organisation/billing/actions:acceptBillingOffer": { blocked: () => ["organisation-id"] },
  "organisation/billing/actions:declineBillingOffer": { blocked: () => ["organisation-id"] },
  "organisation/moves/actions:acceptTransfer": { blocked: () => ["d3e00000-0000-4000-8000-000000000001", "organisation-id"] },
  "organisation/moves/actions:declineTransfer": { blocked: () => ["d3e00000-0000-4000-8000-000000000001", "organisation-id"] },
  "settings/workspace/transfer-actions:offerTransfer": { blocked: () => ["a@example.com"] },
  "settings/workspace/transfer-actions:withdrawTransfer": { blocked: () => [] },
  "paused/actions:askToLookAgain": { blocked: () => ["organisation-id"] },
  "paused/actions:confirmDeletion": { blocked: () => ["000000"] },
  "paused/actions:keepPausedAccount": { blocked: () => [] },
  "paused/actions:sendDeletionCode": { blocked: () => [] },
  "organisation/people/actions:fileRemovalRequest": { blocked: () => ["person-id", ["workspace-id"], false] },
  "settings/organisation-requests/actions:approveRemoval": { blocked: () => [1, "person-id"] },
  "organisation/requests/actions:fileAddRequest": { blocked: () => ["a@example.com", "workspace-id", "member"] },
  "organisation/requests/actions:withdrawRequest": { blocked: () => [1] },
  "settings/organisation-requests/actions:approveRequest": { blocked: () => [1] },
  "settings/organisation-requests/actions:declineRequest": { blocked: () => [1] },
  "settings/organisation-requests/actions:setAddWithoutAskingSwitch": { blocked: () => [true] },
  "offer-actions:makeOffer": { blocked: (i) => [i.ownMetric, "d3e00000-0000-4000-8000-000000000002"] },
  "offer-actions:withdrawOffer": { blocked: () => ["d3e00000-0000-4000-8000-000000000003"] },
  "offer-actions:setOfferBeyond": { blocked: () => ["d3e00000-0000-4000-8000-000000000003", true] },
  "offer-actions:setOfferCalculations": { blocked: () => ["d3e00000-0000-4000-8000-000000000003", true] },
  "offer-actions:setOfferAnonymous": { blocked: () => ["d3e00000-0000-4000-8000-000000000003", true] },
  "anonymous-view-actions:publishView": { blocked: () => [{ companyMetricId: 1, peers: [1, 2, 3, 4, 5], minPeers: 5 }] },
  "anonymous-view-actions:withdrawView": { blocked: () => ["d3e00000-0000-4000-8000-000000000003"] },
  "offer-actions:resumeCalculation": { blocked: () => [1] },
  "settings-actions:createQuickAddAddress": { blocked: () => [] },
  "settings-actions:removeQuickAddAddress": { blocked: () => [] },
  "settings-actions:setWorkspaceSettableLimit": { blocked: () => ["viewLinkDays", 30] },
  "settings-actions:createWorkspaceAnnouncement": { blocked: () => [{ text: "Hello" }] },
  "settings-actions:updateWorkspaceAnnouncement": { blocked: () => ["00000000-0000-4000-8000-000000000000", { text: "Hello" }] },
  "settings-actions:setWorkspaceAnnouncementActive": { blocked: () => ["00000000-0000-4000-8000-000000000000", false] },
  "settings-actions:deleteWorkspaceAnnouncement": { blocked: () => ["00000000-0000-4000-8000-000000000000"] },
  "settings-actions:setMySettableLimit": { blocked: () => ["overdueDaysBack", 14] },
  "settings-actions:setWorkspaceProfile": { blocked: () => [{ industry: "retail", segment: null, country: "DE", currency: "EUR", employeeBand: null, revenueBand: null }] },
  "settings-actions:setEmailReminders": { blocked: () => [false] },
  "worth-a-look-actions:dismissWorthALook": { blocked: () => ["t:1:2026-01-01"] },
  "home-stuck-actions:askAgain": { blocked: () => [1, "t-nobody"] },
  "overdue-board-actions:askAgainOnBoard": { blocked: () => [1, "2026-10-01"] },
  "heads-up-actions:markHeadsUpNotUseful": { blocked: () => ["moving-together:1:2"] },
  "heads-up-actions:muteHeadsUpMetric": { blocked: () => [1] },
  "heads-up-actions:unmuteHeadsUpMetric": { blocked: () => [1] },
  "heads-up-actions:setHeadsUpChoices": { blocked: () => [{ byMessage: true }] },
  "tip-actions:chooseTips": { blocked: () => [true, "home"] },
  "settings-actions:setUsageDigestOn": { blocked: () => [false] },
  "snapshot-actions:snapshotChoices": { reads: (i) => [i.dashboard] },
  "snapshot-actions:takeSnapshot": { open: (i) => [i.dashboard, "month", i.lastMonth] },
  "snapshot-actions:setAutoSnapshots": { blocked: (i) => [i.dashboard, "month", 2] },
  "snapshot-actions:closePeriodNow": { blocked: (i) => [i.dashboard, "month", i.lastMonth] },
  "snapshot-actions:editSnapshotWords": { nothing: "words for none of its widgets change nothing", open: (i) => [i.snapshot, { summary: "Changed" }] },
  "snapshot-actions:showSnapshot": { nothing: "the demo's Snapshots are shown already", open: (i) => [i.snapshot] },
  "snapshot-actions:deleteSnapshot": { open: (i) => [i.snapshot, i.snapshotDashboard] },
  "team-actions:createGroup": { open: () => ["Visitors"] },
  "team-actions:renameGroup": { open: (i) => [i.group, "Renamed group"] },
  "team-actions:deleteGroup": { open: (i) => [i.group] },
  "team-actions:setMember": { open: (i) => [i.group, "anna", true] },
  "team-actions:addContact": { blocked: () => [{ name: "Ann Other", email: "ann@contact.test" }] },
  "team-actions:removeContact": { nothing: "the demo has no Contacts", blocked: () => ["nobody"] },
  "team-actions:inviteGateNow": { reads: () => [] },
  "team-actions:inviteAndShare": { blocked: () => [{ email: "someone@invite.test", role: "member", type: "metric", id: 1, access: "viewer" }] },
  "team-actions:withdrawPendingShare": { nothing: "the demo has no pending Shares: nobody is invited there", blocked: () => [1] },
  "access-actions:pendingShares": { reads: (i) => ["dashboard", i.dashboard] },
  "team-actions:inviteMember": { blocked: () => [{ email: "someone@invite.test", role: "member" }] },
  "team-actions:setWorkspaceClock": { blocked: () => [{ timeZone: "Europe/Berlin", runHour: 7, weekStart: 0 }] },
  "team-actions:resendInvitation": { blocked: () => [1] },
  "team-actions:inviteEveryone": { blocked: () => [] },
  "team-actions:setHeldRole": { nothing: "the demo holds no invitation from an imported file", blocked: () => [1, "member"] },
  "team-actions:createInviteLink": { blocked: () => ["member"] },
  "team-actions:revokeInvitation": { nothing: "the demo has no Invitations", blocked: () => [1] },
  "team-actions:changeRole": { blocked: () => ["ben", "admin"] },
  "team-actions:setDomainJoining": { nothing: "it needs the Owner's own signed-in address, which a demo visit has not", blocked: () => [true] },
  "team-actions:decideJoin": { nothing: "the demo has no requests to join", blocked: () => [1, true] },
  "team-actions:removeMemberWithHandover": { blocked: () => ["ben", "anna"] },
  "team-actions:transferOwnership": { blocked: () => ["ben"] },
  "template-actions:saveTemplate": { open: (i) => [{ widgetId: i.widget, name: "Visitor template", description: "", labels: [], choices: {} }] },
  "template-actions:renameTemplate": { open: (i) => [i.template, "Renamed", ""] },
  "template-actions:deleteTemplate": { open: (i) => [i.template] },
  "theme-actions:saveTheme": { open: (i) => [i.theme, "Renamed theme", i.themeTokens, i.themeSlides] },
  "theme-actions:saveThemeLogo": { open: (i) => [i.theme, null, null] },
  "theme-actions:duplicateTheme": { open: (i) => [i.theme] },
  "theme-actions:addStandardTheme": { open: () => ["oslo"] },
  "theme-actions:newTheme": { open: () => [] },
  "theme-actions:importTheme": { blocked: () => [JSON.stringify(themeToFile("Our look", STANDARD_THEMES[0].tokens, STANDARD_THEMES[0].slides))] },
  "theme-actions:themeLogoSource": { reads: (i) => [i.theme] },
  "theme-actions:deleteTheme": { open: (i) => [i.otherTheme] },
  "theme-actions:setDefaultTheme": { blocked: (i) => [i.theme] },
  "theme-actions:setDefaultFontSet": { blocked: () => ["editorial"] },
  "theme-actions:setDashboardFontSet": { open: (i) => [i.dashboard, "editorial"] },
  "theme-actions:setDashboardTheme": { open: (i) => [i.dashboard, i.theme] },
  "theme-actions:setDeckFontSet": { open: (i) => [i.deck, "editorial"] },
  "setup/actions:saveAboutYou": { blocked: () => [{ profile: { industry: "retail" }, clock: { timeZone: "Europe/Berlin", runHour: 7, weekStart: 0 }, yearStart: 4 }] },
  "setup/actions:skipStep": { blocked: () => ["about"] },
  "setup/actions:hideSetup": { blocked: () => [] },
  "setup/reminder-actions:setupReminderShown": { nothing: "the reminder is never shown in the demo, and the core refuses a demo actor", blocked: () => [] },
  "setup/reminder-actions:stopSetupReminders": { blocked: () => [] },
  "schedule/actions:askOnRhythm": { blocked: () => [1] },
  "scheduled-export-actions:confirmExportHostKey": { blocked: () => ["00000000-0000-4000-8000-000000000001", "SHA256:visitor"] },
  "scheduled-export-actions:createScheduledExport": { blocked: () => [{ name: "Visitor export", metricIds: [], tagIds: [], format: "csv", frequency: "day", at: "06:00", timeZone: "UTC" }] },
  "scheduled-export-actions:deleteScheduledExport": { blocked: () => ["00000000-0000-4000-8000-000000000001"] },
  "scheduled-export-actions:removeExportDestination": { blocked: () => ["00000000-0000-4000-8000-000000000001"] },
  "scheduled-export-actions:runExportNow": { blocked: () => ["00000000-0000-4000-8000-000000000001"] },
  "scheduled-export-actions:setExportDestination": { blocked: () => ["00000000-0000-4000-8000-000000000001", { kind: "s3" }] },
  "scheduled-export-actions:testExportDestination": { blocked: () => ["00000000-0000-4000-8000-000000000001"] },
  "scheduled-export-actions:updateScheduledExport": { blocked: () => ["00000000-0000-4000-8000-000000000001", { name: "Renamed" }] },
  "scheduled-export-actions:estimateScheduledExport": { blocked: () => [{ metricIds: [], tagIds: [], format: "csv" }] },
  "setup/actions:reopenSetup": { blocked: () => [] },
  "setup/actions:readSetupSteps": { reads: () => [] },
  "setup/ways-actions:saveAskMeBy": { blocked: () => [["email"]] },
  "submitter-actions:addSubmitter": { blocked: (i) => [i.metric, "ben", true] },
  "submitter-actions:askToGetEmailsAgain": { blocked: (i) => [i.metric, "ben"] },
  "submitter-actions:removeSubmitter": { blocked: (i) => [i.metric, "ben"] },
  "try/n8n/actions:makeN8nKey": { outside: "a Trial Workspace's key for n8n, never the demo" },
  "version-actions:listVersions": { reads: (i) => ["dashboard", i.dashboard] },
  "version-actions:nameVersion": { nothing: "the demo has no Versions", open: () => [1, "Named"] },
  "version-actions:restoreVersion": { nothing: "the demo has no Versions", open: () => [1] },
  "version-actions:saveNamedVersion": { open: (i) => ["dashboard", i.dashboard, "A visitor's version"] },
  "view-link-actions:deletedInLink": { reads: (i) => [i.dashboard, 1] },
  "view-link-actions:emptyInLink": { reads: (i) => ["dashboard", i.dashboard, null] },
  "view-link-actions:offeredInLink": { reads: (i) => ["dashboard", i.dashboard] },
  "metrics/[slug]/where-used-actions:showStructure": { reads: (i) => [i.ownMetric] },
  "view-link-actions:listViewLinks": { reads: (i) => ["dashboard", i.dashboard] },
  "view-link-actions:createViewLink": { blocked: (i) => ["dashboard", i.dashboard, { label: "For the board", expires: day(7), frozen: false }] },
  "view-link-actions:shownSnapshots": { reads: (i) => [i.snapshotDashboard] },
  "deck-mail-actions:pressSend": { nothing: "the demo has no Deck Mails", blocked: () => [1, false] },
  "deck-mail-actions:declineMail": { nothing: "the demo has no Deck Mails", blocked: () => [1] },
  "deck-mail-actions:removeAddress": { nothing: "the demo has no approved addresses", blocked: () => [1] },
  "share-proposal-actions:confirmProposal": { nothing: "the demo has no Share Proposals", blocked: () => [1, ""] },
  "share-proposal-actions:declineProposal": { nothing: "the demo has no Share Proposals", blocked: () => [1] },
  "view-link-actions:tagListsToFix": { reads: (i) => [i.dashboard] },
  "view-link-actions:fixListsForLink": { nothing: "the demo has no View Links, so no list needs fixing", blocked: () => [1] },
  "view-link-actions:setViewLinkNames": { nothing: "the demo has no View Links", blocked: () => [1, true] },
  "view-link-actions:setViewLinkNotes": { nothing: "the demo has no View Links", blocked: () => [1, true] },
  "view-link-actions:revokeViewLink": { nothing: "the demo has no View Links", blocked: () => [1] },
  "view-link-actions:revokeWorkspaceViewLink": { nothing: "the demo has no View Links", blocked: () => [1] },
  "workflow-actions:saveWorkflow": { blocked: (i) => [i.workflow, "Renamed workflow", i.workflowConfig] },
  "workflow-actions:deleteWorkflow": { blocked: (i) => [i.workflow] },
  "workflow-actions:duplicateWorkflow": { blocked: (i) => [i.workflow] },
  "workflow-actions:setMetricApproval": { blocked: (i) => [i.ownMetric, null] },
  "workflow-actions:separateWorkflow": { blocked: (i) => [i.ownMetric, i.workflow] },
  "workflow-actions:setMetricWorkflow": { blocked: (i) => [i.ownMetric, null] },
  "workflow-actions:runWorkflowsNow": { open: () => [day()] },
  "workflow-actions:setWorkflowStartWebhooks": { blocked: (i) => [i.workflow, []] },
  "workflow-actions:runTodayNow": { blocked: () => [] },
  "workflow-actions:approveValue": { nothing: "no Approval in the demo waits for Sara", open: (i) => [i.approval] },
  "workflow-actions:sendValueBack": { nothing: "no Approval in the demo waits for Sara", open: (i) => [i.approval, "Please check"] },
  "workflow-actions:decideHeldGroup": { nothing: "no held value in the demo waits for Sara", open: (i) => [[i.approval], "approve", ""] },
  "workflow-actions:proposeValueCorrection": { open: (i) => [i.action, 1, "Please check"] },
  "workflow-actions:confirmOwnValue": { nothing: "no Self-check in the demo waits for Sara", open: (i) => [i.approval] },
  "workflow-actions:correctOwnValue": { nothing: "no Self-check in the demo waits for Sara", open: (i) => [i.approval, 1] },
  "workflow-actions:lockPeriod": { open: (i) => [i.ownMetric, i.twoMonthsAgo, false, "Reopening"] },
  "workflow-actions:closeWorkflowPeriod": { open: (i) => [i.workflow, day()] },
  "workflow-actions:sendSnapshotNow": { blocked: (i) => [i.workflow, i.lastMonth] },
  "workflow-actions:remindMissing": { blocked: (i) => [i.workflow, i.lastMonth] },
  "workflow-actions:setStandIn": { nothing: "Ben submits none of Sara's first Metric", open: (i) => [i.ownMetric, "ben", "anna"] },
  "workflow-actions:setAway": { open: () => ["sara", day(1), day(5)] },
};

let before: Record<string, string>;
beforeAll(async () => {
  // The baseline is the demo as a full Demo Reset makes it (the SQL seed alone lacks Snapshots, the close and the Outbox).
  await demoFullSeed();
  ids = (await demoWalkIds()) as Ids;
  before = await demoFingerprint();
}, 120_000); // A full seed makes every role's Deck, close to the default 10 s on a busy runner.

afterAll(async () => {
  // Whatever any action did, the demo is as it was.
  // Two full seeds differ in what holds times or chance (Snapshots, Heads-up pairs, periods' states, the Audit Log): the rest is the seed.
  const timed = ["audit_events", "dashboard_snapshots", "heads_up_pairs", "period_states"];
  const without = (f: Record<string, string>) => Object.fromEntries(Object.entries(f).filter(([k]) => !timed.includes(k)));
  expect(without(await demoFingerprint())).toEqual(without(before));
});

const exportsOf = async (file: string) => Object.entries(await import(file)).filter(([, v]) => typeof v === "function") as [string, (...a: unknown[]) => Promise<unknown>][];
const keyOf = (file: string, name: string) => `${relative(APP, file).replace(/\.tsx?$/, "")}:${name}`;

describe("every server action in the demo", () => {
  it("is in the table", async () => {
    const all = (await Promise.all(files.map(async (f) => (await exportsOf(f)).map(([n]) => keyOf(f, n))))).flat().sort();
    expect(all.filter((k) => !(k in CASES))).toEqual([]);
    expect(Object.keys(CASES).filter((k) => !all.includes(k))).toEqual([]);
  });

  it("is classified in demo-changes.ts as the table says, and nothing is allowed yet", () => {
    const wrong: string[] = [];
    for (const [key, c] of Object.entries(CASES)) {
      const said = demoClassOf(key)?.class;
      const want = "outside" in c ? "outside" : "reads" in c ? "reads" : "open" in c ? ["open", "limited"] : "blocked";
      if (!([want].flat() as (string | undefined)[]).includes(said)) wrong.push(`${key}: the table says ${[want].flat().join(" or ")}, demo-changes.ts says ${said}`);
      // With the setting in effect, an action is allowed exactly when it is open or limited there.
      const allowed = demoAllows(key, { ZIFFR_DEMO_ONLY: "1", ZIFFR_DEMO_CHANGES: "1" });
      if (allowed !== (said === "open" || said === "limited")) wrong.push(`${key}: demoAllows disagrees with its class`);
    }
    expect(wrong).toEqual([]);
  });

  it("refuses a change with the one sentence and saves nothing, the open ones too while the setting is off", async () => {
    const sentence = demoReadOnlyWords();
    const wrong: string[] = [];
    for (const file of files) {
      for (const [name, fn] of await exportsOf(file)) {
        const c = CASES[keyOf(file, name)];
        if (!c || "outside" in c) continue;
        let answer: unknown;
        let thrown: unknown;
        try {
          answer = await fn(...("reads" in c ? c.reads(ids) : "open" in c ? c.open(ids) : c.blocked(ids)));
        } catch (e) {
          thrown = e;
        }
        const words = thrown instanceof Error ? thrown.message : (answer as { error?: unknown } | undefined)?.error;
        // The setting is off here, so an open action is refused as a blocked one is: nothing opens without it (the next test opens it).
        if (("blocked" in c || "open" in c) && !("nothing" in c) && words !== sentence) wrong.push(`${keyOf(file, name)}: ${thrown ? `threw ${String(words)}` : `answered ${JSON.stringify(answer)?.slice(0, 160)}`}`);
        // A read or a preview never meets the sentence: it changes nothing to be refused.
        if ("reads" in c && words === sentence) wrong.push(`${keyOf(file, name)}: a read refused as a change`);
      }
    }
    expect(wrong).toEqual([]);
  });
});

// With the setting in effect (a demo-only Installation, the Installation setting on, the reset job having opened the demo)
// the actions the demo opens succeed for a visit and change the demo: the visitor's own dashboards, widgets, the Pool, Themes,
// Versions and templates (spec 0051, ticket 9). Last in the file: a Demo Reset follows, so the ids above are gone, and the
// demo is then as its seed was (the fingerprint test of afterAll).
describe("with the setting in effect, a visit", () => {
  const VISIT = "0123456789abcdef0123456789abcdef";
  const ENV = ["ZIFFR_DEMO_ONLY", "ZIFFR_DEMO_CHANGES", "ZIFFR_DEMO_ADDRESS_KEY", "ZIFFR_PROXY_HOPS"] as const;
  const savedEnv: Record<string, string | undefined> = {};
  const call = async (key: string, ...args: unknown[]): Promise<unknown> => {
    const [file, name] = key.split(":");
    const fn = (await import(join(APP, file)))[name] as (...a: unknown[]) => Promise<unknown>;
    try { return await fn(...args); } catch (e) {
      // `redirect` ends a plain form's action by throwing: that is how it succeeds.
      if (String((e as { digest?: unknown })?.digest ?? "").startsWith("NEXT_REDIRECT")) return "redirected";
      throw e;
    }
  };
  /** An answer that is a refusal, not a success. */
  const refused = (r: unknown) => typeof r === "object" && r !== null && "error" in r;

  beforeAll(async () => {
    for (const n of ENV) savedEnv[n] = process.env[n];
    Object.assign(process.env, { ZIFFR_DEMO_ONLY: "1", ZIFFR_DEMO_CHANGES: "1", ZIFFR_DEMO_ADDRESS_KEY: "k".repeat(40), ZIFFR_PROXY_HOPS: "1" });
    await assertDemoIsOnlyWorkspace();
    await demoOpenForVisitors();
    ids = (await demoWalkIds()) as Ids;
    jar["ziffr-demo"] = { value: VISIT };
    jar["ziffr-demo-gen"] = { value: String(await demoGeneration()) };
  }, 180_000);

  afterAll(async () => {
    for (const n of ENV) { if (savedEnv[n] === undefined) delete process.env[n]; else process.env[n] = savedEnv[n]; }
    jar["ziffr-demo"] = { value: "1" };
    delete jar["ziffr-demo-gen"];
    await demoBackToSeed();
  }, 180_000);

  it("makes, changes and removes its own dashboards, widgets, Pool, Themes, Versions and templates, as one made-up person", async () => {
    const wrong: string[] = [];
    const ok = async (key: string, ...args: unknown[]) => {
      const r = await call(key, ...args);
      if (refused(r)) wrong.push(`${key}: ${JSON.stringify(r)}`);
      return r;
    };
    const m = ids.metric;
    const dash = (await ok("canvas-actions:createDashboardNamed", "Visitor dashboard")) as number;
    await ok("dashboard-template-actions:createFromDashboardTemplate", "overview", "From a template", [[m], [m], [m], [m]]);
    await ok("canvas-actions:placeWidget", dash, { type: "metric", id: m });
    const widget = await demoLatestId("widgets", { dashboard_id: dash });
    await ok("canvas-actions:updateWidget", widget, { title: "Retitled" });
    await ok("canvas-actions:saveLayout", dash, [{ i: String(widget), x: 0, y: 0, w: 4, h: 3 }]);
    await ok("canvas-actions:saveDashboardText", dash, { name: "Renamed by a visitor", intro: "A plain note." });
    await ok("canvas-actions:saveToPool", { type: "widget", id: widget }, "Pooled");
    const saved = await demoLatestId("widgets", { saved: true });
    await ok("template-actions:saveTemplate", { widgetId: widget, name: "Visitor template", description: "", labels: [], choices: {} });
    const template = await demoLatestId("team_templates", { kind: "widget" });
    await ok("template-actions:renameTemplate", template, "Renamed", "");
    await ok("canvas-actions:applyTemplate", widget, template, [[m]]);
    await ok("dashboard-template-actions:saveAsDashboardTemplate", { dashboardId: dash, name: "Visitor dashboard template", description: "", labels: [] });
    await ok("template-actions:deleteTemplate", await demoLatestId("team_templates", { kind: "dashboard" }));
    await ok("template-actions:deleteTemplate", template);
    await ok("canvas-actions:deleteSavedWidget", saved);
    await ok("version-actions:saveNamedVersion", "dashboard", dash, "A visitor's version");
    const version = await demoLatestId("versions", { object_type: "dashboard", object_id: dash });
    await ok("version-actions:nameVersion", version, "Named again");
    await ok("version-actions:restoreVersion", version);
    await ok("theme-actions:duplicateTheme", ids.otherTheme);
    const theme = await demoLatestId("themes", {});
    await ok("theme-actions:saveTheme", theme, "My look", ids.otherThemeTokens, ids.otherThemeSlides);
    await ok("theme-actions:saveThemeLogo", theme, null, null);
    await ok("theme-actions:setDashboardTheme", dash, theme);
    await ok("theme-actions:setDashboardFontSet", dash, "editorial");
    await ok("theme-actions:addStandardTheme", "oslo");
    await ok("theme-actions:newTheme");
    await ok("theme-actions:deleteTheme", theme);
    await ok("canvas-actions:removeWidget", await demoLatestId("widgets", { dashboard_id: dash }));
    expect(wrong).toEqual([]);
  }, 180_000);

  // Spec 0051, ticket 10. Decks and Snapshots, as one made-up person: every opened action once, each on the visitor's own.
  it("makes, writes, versions and removes its own decks and Snapshots, and takes the Snapshot's turn and gives it back", async () => {
    // Another visit: one visit may change 30 things a minute, and the test above has used much of it.
    jar["ziffr-demo"] = { value: "1123456789abcdef0123456789abcdef" };
    const wrong: string[] = [];
    const ok = async (key: string, ...args: unknown[]) => {
      const r = await call(key, ...args);
      if (refused(r)) wrong.push(`${key}: ${JSON.stringify(r)}`);
      return r;
    };
    await ok("convert-actions:makeDeck", ids.dashboard);
    const deck = await demoLatestId("decks", {});
    await ok("theme-actions:setDeckFontSet", deck, "editorial");
    await ok("version-actions:saveNamedVersion", "deck", deck, "A deck version");
    await ok("version-actions:restoreVersion", await demoLatestId("versions", { object_type: "deck", object_id: deck }));
    await ok("convert-actions:addToDeck", ids.widget, deck);
    await ok("convert-actions:addSnapshotToDeck", ids.snapshot, deck);
    await ok("convert-actions:addToDeck", ids.widget, null);
    await ok("convert-actions:makeDeckFromSnapshot", ids.snapshot);
    await ok("deck-actions:deleteDeck", deck);
    // A Snapshot of a dashboard of its own, written up, shown and deleted.
    const dash = (await ok("canvas-actions:createDashboardNamed", "Snapshot dashboard")) as number;
    await ok("canvas-actions:placeWidget", dash, { type: "metric", id: ids.metric });
    await ok("snapshot-actions:takeSnapshot", dash, "month", ids.lastMonth);
    const snapshot = await demoLatestId("dashboard_snapshots", { dashboard_id: dash });
    await ok("snapshot-actions:editSnapshotWords", snapshot, { intro: "A plain note." });
    await ok("snapshot-actions:showSnapshot", snapshot);
    await ok("snapshot-actions:deleteSnapshot", snapshot, dash);
    expect(wrong).toEqual([]);
    // The turn was given back: a second Snapshot of the same dashboard is not refused as busy.
    const again = (await call("snapshot-actions:takeSnapshot", dash, "month", ids.lastMonth)) as { error?: string };
    expect(again?.error ?? "").not.toMatch(/Another visitor/);
  }, 180_000);

  it("refuses, in the demo's words and before anything is written, what would change what the seed made or break the demo's rules", async () => {
    jar["ziffr-demo"] = { value: "2123456789abcdef0123456789abcdef" };
    const asked =async (key: string, ...args: unknown[]) => ((await call(key, ...args).catch((e: unknown) => ({ error: e instanceof Error ? e.message : String(e) }))) as { error?: string })?.error;
    const kept = "Everyone sees this one as it is. Make your own to change it.";
    // The seed's deck and Snapshots, and a Snapshot of a showcase dashboard.
    expect(await asked("convert-actions:addToDeck", ids.widget, ids.deck)).toBe(kept);
    expect(await asked("convert-actions:addSnapshotToDeck", ids.snapshot, ids.deck)).toBe(kept);
    expect(await asked("deck-actions:deleteDeck", ids.deck)).toBe(kept);
    expect(await asked("snapshot-actions:deleteSnapshot", ids.snapshot, ids.snapshotDashboard)).toBe(kept);
    expect(await asked("snapshot-actions:takeSnapshot", ids.dashboard, "month", ids.lastMonth)).toBe(kept);
    // Words that fail the text rules, and what comes from outside the demo.
    await call("convert-actions:makeDeck", ids.dashboard).catch(() => undefined);
    const own = await demoLatestId("decks", {});
    // Kept blocked: nothing that shares, links, sends or runs on its own.
    const sentence = demoReadOnlyWords();
    for (const [key, args] of [["snapshot-actions:setAutoSnapshots", [ids.dashboard, "month", 2]], ["series-actions:handOverMetricTo", [ids.ownMetric, "t-nobody"]], ["view-link-actions:createViewLink", ["deck", own, { label: "For the board", expires: day(7), frozen: false }]]] as [string, unknown[]][]) {
      expect(await asked(key, ...args), key).toBe(sentence);
    }
    await call("deck-actions:deleteDeck", own);
  }, 180_000);

  // Ticket 8: the work around a value. Not refused with the demo's own words, some row changes, and nothing leaves the Outbox.
  it("lets the work around a value through, and sends nothing outside", async () => {
    const mine = Object.keys(CASES).filter((k) => /^(actions:(submitWebForm|decideCorrection|recordSimulated)|connector-actions:(askForMissing|sendDue|recordSimulated)|fill-in-actions:|home-waiting-actions:giveAllValues|paste-actions:recordPaste|series-actions:(askMeNow|recordValue)|workflow-actions:)/.test(k) && "open" in CASES[k]);
    // The walk's rows are the seed's: a Lock changes a seeded period's note, and the first Prompt's Delivery is the showcase's, so those two kinds of
    // refusal ("everyone sees this one as it is") are the protection working. Everything else of the demo's words is a failure.
    const demoWords = [demoReadOnlyWords(), DEMO_STALE, DEMO_BUSY, DEMO_BUDGET_USED, DEMO_GOING_FAST, DEMO_VALUE_WORDS.run];
    const outboundAtStart = await demoWalkOutbound();
    const fingerprintAtStart = await demoFingerprint();
    const wrong: string[] = [];
    for (const key of mine) {
      await demoWalkClearCounts();
      const r = await call(key, ...(CASES[key] as { open: (i: Ids) => unknown[] }).open(ids)).catch((e: unknown) => ({ error: e instanceof Error ? e.message : String(e) })) as { error?: string } | undefined;
      if (typeof r?.error === "string" && demoWords.includes(r.error)) wrong.push(`${key}: refused with the demo's words: ${r.error}`);
    }
    expect(wrong).toEqual([]);
    expect(await demoFingerprint(), "the open actions changed nothing").not.toEqual(fingerprintAtStart);
    expect(await demoWalkOutbound()).toEqual(outboundAtStart);
    expect(outboundAtStart).toEqual({ notInOutbox: 0, webhooks: 0, webhookSends: 0 });
  }, 300_000);

  // Ticket 11: Metrics, Targets and Projections, Tags, Questions and Tasks, Shares and Groups among the made-up people, the preferred
  // channel. A Metric of the visit's own is made first, so the changes below are to what a visitor made; the seed's Metric, Group and
  // dashboard are refused in the demo's own words; nothing leaves the Outbox.
  it("makes and changes a Metric of its own, asks and replies, shares and groups among the made-up people, and sends nothing outside", async () => {
    const wrong: string[] = [];
    const ok = async (key: string, ...args: unknown[]) => {
      // One visit changes at most 30 things a minute: the walk counts each from zero, as the other passes do.
      await demoWalkClearCounts();
      const r = await call(key, ...args);
      if (refused(r)) wrong.push(`${key}: ${JSON.stringify(r)}`);
      return r;
    };
    /** The words a refusal says, whether it is answered or thrown. */
    const words = async (key: string, ...args: unknown[]) => {
      await demoWalkClearCounts();
      const r = await call(key, ...args).catch((e: unknown) => ({ error: e instanceof Error ? e.message : String(e) })) as { error?: string };
      return r?.error;
    };
    const viewAs = (who: string) => { jar["ziffr-viewer"] = { value: who }; };
    await demoWalkClearCounts();
    const outboundAtStart = await demoWalkOutbound();
    try {
      // A Metric, as the new-Metric form makes it (the form redirects when it works), asking Ben for its values; and one nobody sees yet.
      const base = { period: "month", format: "number", submission_rule: "overwrite", polarity: "higher", aggregation: "sum", decimals: "0", sources: "web_form" };
      await ok("actions:createMetric", form({ ...base, name: "Visitor metric", submitters: "ben" }));
      const mine = await demoLatestRow("metrics", "id, slug");
      const id = mine.id as number;
      await ok("actions:createMetric", form({ ...base, name: "Private metric" }));
      // A Rating of the visitor's own, and a copy of it with another Scale: both write the Step labels as the visitor's words (spec 0122).
      await ok("metrics/new/rating/actions:createRatingAction", { name: "Visitor rating", description: "", period: "month", polarity: "higher", scalePreset: "1-5", steps: [] });
      const rating = (await demoLatestRow("metrics", "id")).id as number;
      await ok("metrics/new/rating/actions:copyRatingWithScaleAction", rating, { name: "Visitor rating copy", scalePreset: "1-5", steps: [] });
      await ok("actions:createDerivedMetric", null, form({ name: "Visitor calculation", formula: `{${mine.slug}} * 2` }));
      await ok("series-actions:updateMetricDetails", id, { description: "A plain description.", targetMin: 1, targetMax: 100 });
      await ok("series-actions:setMetricSources", id, ["web_form", "slack"]);
      await ok("series-actions:saveSeriesRows", id, "target", [{ period: ids.period, value: 10 }, { period: ids.lastMonth, value: 9 }], "Visitor target");
      await ok("series-actions:saveSeriesRows", id, "projection", [{ period: ids.period, value: 12 }], "Visitor projection");
      await ok("series-actions:removeSeriesRows", id, "target", [ids.lastMonth]);
      // Tags: put on, renamed, merged, deleted, put on and taken off.
      await ok("tag-actions:addTags", id, ["visitor", "second"]);
      const visitorTag = (await demoLatestRow("tags", "id", { name: "visitor" })).id as string;
      const secondTag = (await demoLatestRow("tags", "id", { name: "second" })).id as string;
      await ok("tag-actions:renameTag", visitorTag, "visitors");
      await ok("tag-actions:mergeTags", secondTag, visitorTag);
      await ok("tag-actions:deleteTag", visitorTag);
      await ok("tag-actions:addTags", id, ["again"]);
      await ok("tag-actions:removeTag", id, "again");
      // A Group of its own, who is in it, a Share with it and with Ben, and taking them away again.
      await ok("team-actions:createGroup", "Visitor group");
      const group = (await demoLatestRow("groups", "id", { name: "Visitor group" })).id as number;
      await ok("team-actions:renameGroup", group, "Visitor group 2");
      await ok("team-actions:setMember", group, "anna", true);
      await ok("canvas-actions:setGroupShare", "metric", id, group, "viewer");
      await ok("canvas-actions:setShare", "metric", id, "ben", "editor");
      await ok("canvas-actions:setShare", "metric", id, "ben", null);
      await ok("canvas-actions:setGroupShare", "metric", id, group, null);
      await ok("team-actions:setMember", group, "anna", false);
      await ok("team-actions:deleteGroup", group);
      // A Question to Ben, his reply, closing it; a Task for him, done. The words are written as the person each one is.
      const question = (await ok("canvas-actions:assignInPlace", { metricId: id, period: ids.period, assigneeId: "ben", kind: "question", text: "Why this value?" })) as number;
      const task = (await ok("canvas-actions:assignInPlace", { metricId: id, period: ids.period, assigneeId: "ben", kind: "task", text: "Check this", due: day(3) })) as number;
      viewAs("ben");
      await ok("actions:replyToAction", question, form({ body: "Because of the move." }));
      await ok("canvas-actions:markTaskDone", task, undefined, form({ body: "Checked." }));
      viewAs("sara");
      await ok("actions:setActionStatus", question, "closed");
      // Ben asks for a dashboard nobody has shared with him (a Metric is never asked for, #3390), and Sara, its owner, grants it.
      const priv = (await ok("canvas-actions:createDashboardNamed", "Private dashboard")) as number;
      viewAs("ben");
      await ok("access-actions:requestAccess", "dashboard", priv);
      viewAs("sara");
      await ok("access-actions:decideAccess", (await demoLatestRow("access_requests", "id")).id, true);
      // A made-up person's preferred channel, and archiving a Metric of one's own and bringing it back.
      await ok("connector-actions:setPreference", "sara", "question", "slack");
      await ok("series-actions:archiveMetric", id);
      await ok("series-actions:restoreMetric", id);
      expect(wrong).toEqual([]);
      expect(await demoCountRows("shares", { object_id: id })).toBe(0);

      // What the seed made is everyone's: its Metric is not archived or shared, its Group is not changed, and its words stay.
      expect([await words("series-actions:archiveMetric", ids.ownMetric), await words("canvas-actions:setShare", "dashboard", ids.dashboard, "ben", "editor"), await words("team-actions:setMember", ids.group, "anna", true), await words("team-actions:deleteGroup", ids.group)]
        .every((w) => w === DEMO_SHOWCASE || w === DEMO_SEEDED_WORDS)).toBe(true);
      expect([DEMO_SHOWCASE, DEMO_SEEDED_WORDS]).toContain(await words("team-actions:renameGroup", ids.group, "Renamed group"));
      // Words, formulas, numbers and rows are held to the demo's rules, with its own words, and before anything is written.
      expect(await words("team-actions:createGroup", "see www.example.com")).toMatch(/link|address/i);
      expect(await words("actions:createDerivedMetric", null, form({ name: "Too many", formula: "{a}+{b}+{c}+{d}+{e}+{f}" }))).toBe(DEMO_METRIC_WORDS.formula);
      expect(await words("series-actions:saveSeriesRows", id, "target", [{ period: ids.period, value: 1e15 }], "")).toBe(DEMO_METRIC_WORDS.number);
      expect(await words("series-actions:saveSeriesRows", id, "target", Array.from({ length: 61 }, () => ({ period: ids.period, value: 1 })), "")).toBe(DEMO_METRIC_WORDS.rows);
      expect(await words("canvas-actions:assignInPlace", { metricId: id, period: ids.period, assigneeId: "ben", kind: "task", text: "Soon", due: day(900) })).toBe(DEMO_METRIC_WORDS.due);
      expect(await words("actions:createMetric", form({ ...base, name: "A Metric with a link: www.example.com" }))).toMatch(/link|address/i);
      // A Contact or a hand-over stays outside, with the sentence.
      expect(await words("team-actions:addContact", { name: "Ann Other", email: "ann@contact.test" })).toBe(demoReadOnlyWords());
      expect(await words("series-actions:handOverMetricTo", id, "ben")).toBe(demoReadOnlyWords());
    } finally {
      viewAs("sara");
    }
    expect(await demoWalkOutbound()).toEqual(outboundAtStart);
    expect(outboundAtStart).toEqual({ notInOutbox: 0, webhooks: 0, webhookSends: 0 });
  }, 300_000);

  it("is refused, with the sentence, what the demo keeps blocked, and with the words of the demo what it protects", async () => {
    const sentence = demoReadOnlyWords();
    for (const [key, args] of [
      ["theme-actions:setDefaultTheme", [ids.otherTheme]], ["theme-actions:setDefaultFontSet", ["editorial"]], ["theme-actions:importTheme", [JSON.stringify(themeToFile("Our look", STANDARD_THEMES[0].tokens, STANDARD_THEMES[0].slides))]],
      ["design-actions:addViewDesign", [JSON.stringify(BUILT_IN_DESIGNS.number)]], ["series-actions:handOverMetricTo", [ids.ownMetric, "t-nobody"]], ["team-actions:addContact", [{ name: "Ann Other", email: "ann@contact.test" }]],
      ["view-link-actions:createViewLink", ["dashboard", ids.dashboard, { label: "For the board", expires: day(7), frozen: false }]],
    ] as [string, unknown[]][]) {
      // A refusal is answered as words, or thrown by an action that does not catch it: the sentence either way.
      const r = await call(key, ...args).catch((e: unknown) => ({ error: e instanceof Error ? e.message : String(e) })) as { error?: string };
      expect(r?.error, key).toBe(sentence);
    }
    // The showcase and the seed's words: a refusal in the demo's own words, never a change.
    await demoWalkClearCounts();
    const showcase = (await call("canvas-actions:placeWidget", ids.dashboard, { type: "metric", id: ids.metric })) as { error?: string };
    expect(showcase?.error).toBe("Everyone sees this one as it is. Make your own to change it.");
    const text = (await call("canvas-actions:createDashboardNamed", "see www.example.com")) as { error?: string };
    expect(text?.error).toMatch(/link|address/i);
  }, 180_000);
});
