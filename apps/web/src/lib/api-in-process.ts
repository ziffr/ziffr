// The API called from inside the app (spec 0023, GLOSSARY: MCP Server, Access Key): a `fetch` that hands a request
// for /api/v1 to the route handler that answers it over HTTP, in the same process. The remote MCP Server gives this
// to its SDK client, so every tool still goes through the API's key check, limit and Access Log, without a second
// trip through the network or an internal address to configure. Only the endpoints for people's keys are here: a
// Feed's endpoints and the OpenAPI document are not tools.
import * as actions from "@/app/api/v1/actions/route";
import * as action from "@/app/api/v1/actions/[id]/route";
import * as actionDone from "@/app/api/v1/actions/[id]/done/route";
import * as actionReplies from "@/app/api/v1/actions/[id]/replies/route";
import * as actionSelfCheck from "@/app/api/v1/actions/[id]/self-check/route";
import * as alerts from "@/app/api/v1/alerts/route";
import * as alert from "@/app/api/v1/alerts/[id]/route";
import * as analyses from "@/app/api/v1/analyses/route";
import * as analysesRun from "@/app/api/v1/analyses/run/route";
import * as headsUps from "@/app/api/v1/heads-ups/route";
import * as takeaways from "@/app/api/v1/metrics/[slug]/takeaways/route";
import * as metricFlow from "@/app/api/v1/metrics/[slug]/flow/route";
import * as promotions from "@/app/api/v1/promotions/route";
import * as promotionPreview from "@/app/api/v1/promotions/preview/route";
import * as shareProposals from "@/app/api/v1/share-proposals/route";
import * as updateRequestProposals from "@/app/api/v1/update-request-proposals/route";
import * as assistantInvite from "@/app/api/v1/assistant/proposals/invitation/route";
import * as assistantWorkspace from "@/app/api/v1/assistant/proposals/workspace/route";
import * as assistantFigures from "@/app/api/v1/assistant/proposals/figures/route";
import * as assistantDeckMail from "@/app/api/v1/assistant/proposals/deck-mail/route";
import * as assistantConfirm from "@/app/api/v1/assistant/confirm/route";
import * as assistantUndo from "@/app/api/v1/assistant/undo/route";
import * as assistantInvitations from "@/app/api/v1/assistant/invitations/route";
import * as dashboards from "@/app/api/v1/dashboards/route";
import * as dashboard from "@/app/api/v1/dashboards/[id]/route";
import * as decks from "@/app/api/v1/decks/route";
import * as deck from "@/app/api/v1/decks/[id]/route";
import * as deckFile from "@/app/api/v1/decks/[id]/file/route";
import * as deckMails from "@/app/api/v1/deck-mails/route";
import * as deckMailSend from "@/app/api/v1/deck-mails/[id]/send/route";
import * as findings from "@/app/api/v1/dashboards/[id]/findings/route";
import * as finding from "@/app/api/v1/dashboards/[id]/findings/[findingId]/route";
import * as dashboardSnapshots from "@/app/api/v1/dashboards/[id]/snapshots/route";
import * as snapshot from "@/app/api/v1/snapshots/[id]/route";
import * as widgets from "@/app/api/v1/dashboards/[id]/widgets/route";
import * as widget from "@/app/api/v1/dashboards/[id]/widgets/[widgetId]/route";
import * as widgetSettings from "@/app/api/v1/dashboards/[id]/widget-settings/route";
import * as fromTemplate from "@/app/api/v1/dashboards/from-template/route";
import * as feedProposals from "@/app/api/v1/feed-proposals/route";
import * as feedProposal from "@/app/api/v1/feed-proposals/[id]/route";
import * as feedProposalTemplates from "@/app/api/v1/feed-proposals/templates/route";
import * as feeds from "@/app/api/v1/feeds/route";
import * as feed1 from "@/app/api/v1/feeds/[id]/route";
import * as groups from "@/app/api/v1/groups/route";
import * as hierarchies from "@/app/api/v1/hierarchies/route";
import * as hierarchyItem from "@/app/api/v1/hierarchies/items/[itemId]/route";
import * as hierarchyDefinition from "@/app/api/v1/hierarchies/[hierarchyId]/route";
import * as hierarchyChanges from "@/app/api/v1/hierarchies/[hierarchyId]/changes/route";
import * as tags from "@/app/api/v1/tags/route";
import * as dashboardViewLinks from "@/app/api/v1/dashboards/[id]/view-links/route";
import * as viewLink from "@/app/api/v1/view-links/[id]/route";
import * as tagsMerge from "@/app/api/v1/tags/merge/route";
import * as tagsRename from "@/app/api/v1/tags/rename/route";
import * as metricChanges from "@/app/api/v1/metric-changes/route";
import * as metrics from "@/app/api/v1/metrics/route";
import * as metric from "@/app/api/v1/metrics/[slug]/route";
import * as archive from "@/app/api/v1/metrics/[slug]/archive/route";
import * as deletion from "@/app/api/v1/metrics/[slug]/deletion/route";
import * as observations from "@/app/api/v1/metrics/[slug]/observations/route";
import * as undo from "@/app/api/v1/metrics/[slug]/observations/undo/route";
import * as notes from "@/app/api/v1/metrics/[slug]/notes/route";
import * as severalValues from "@/app/api/v1/observations/route";
import * as valueTable from "@/app/api/v1/observations/table/route";
import * as projections from "@/app/api/v1/metrics/[slug]/projections/route";
import * as metricSetup from "@/app/api/v1/metrics/[slug]/setup/route";
import * as restore from "@/app/api/v1/metrics/[slug]/restore/route";
import * as submitters from "@/app/api/v1/metrics/[slug]/submitters/route";
import * as thread from "@/app/api/v1/metrics/[slug]/thread/route";
import * as targetSeries from "@/app/api/v1/metrics/[slug]/target-series/route";
import * as unusualValueCheck from "@/app/api/v1/metrics/[slug]/unusual-value-check/route";
import * as find from "@/app/api/v1/find/route";
import * as metricMatches from "@/app/api/v1/metric-matches/route";
import * as setupsCheck from "@/app/api/v1/setups/check/route";
import * as people from "@/app/api/v1/people/route";
import * as awayRoute from "@/app/api/v1/away/route";
import * as scheduleRoute from "@/app/api/v1/schedule/route";
import * as templates from "@/app/api/v1/templates/route";
import * as themes from "@/app/api/v1/themes/route";
import * as themePictures from "@/app/api/v1/themes/[id]/pictures/route";
import * as metricTotal from "@/app/api/v1/metrics/[slug]/total/route";
import * as totals from "@/app/api/v1/totals/route";
import * as viewDesigns from "@/app/api/v1/view-designs/route";
import * as deckDefinition from "@/app/api/v1/decks/[id]/definition/route";
import * as savedAnalyses from "@/app/api/v1/saved-analyses/route";
import * as savedAnalysis from "@/app/api/v1/saved-analyses/[id]/route";
import * as analysisRecipes from "@/app/api/v1/analysis-recipes/route";
import * as analysisRecipe from "@/app/api/v1/analysis-recipes/[id]/route";
import * as templateFiles from "@/app/api/v1/templates/files/route";
import * as templateFile from "@/app/api/v1/templates/files/[id]/route";
import * as workflowTemplateFiles from "@/app/api/v1/workflow-templates/files/route";
import * as workflowTemplateFile from "@/app/api/v1/workflow-templates/files/[id]/route";
import * as workflows from "@/app/api/v1/workflows/route";
import * as workflowFromTemplate from "@/app/api/v1/workflows/from-template/route";
import * as workflowTemplates from "@/app/api/v1/workflow-templates/route";
import * as workflow from "@/app/api/v1/workflows/[id]/route";
import * as periodStatus from "@/app/api/v1/workflows/[id]/period-status/route";
import * as workflowRun from "@/app/api/v1/workflows/[id]/run/route";
import * as workspace from "@/app/api/v1/workspace/route";
import * as rest from "@/app/api/v1/[...rest]/route";
import { runFromMcp } from "@/lib/mcp-context";

type Handler = (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;
type RouteModule = Partial<Record<"GET" | "POST" | "PATCH" | "DELETE", unknown>>;

/** The routes, as path patterns under /api/v1 (`[name]` is one segment), static ones before the ones they shadow. */
export const ROUTES: [pattern: string, module: RouteModule][] = [
  ["actions", actions],
  ["actions/[id]", action],
  ["actions/[id]/done", actionDone],
  ["actions/[id]/replies", actionReplies],
  ["actions/[id]/self-check", actionSelfCheck],
  ["alerts", alerts],
  ["alerts/[id]", alert],
  ["analyses", analyses],
  ["analyses/run", analysesRun],
  ["heads-ups", headsUps],
  ["metrics/[slug]/takeaways", takeaways],
  ["metrics/[slug]/flow", metricFlow],
  ["promotions", promotions],
  ["promotions/preview", promotionPreview],
  ["share-proposals", shareProposals],
  // Spec 0149: proposes only; there is no route that sends.
  ["update-request-proposals", updateRequestProposals],
  ["assistant/proposals/invitation", assistantInvite],
  ["assistant/proposals/workspace", assistantWorkspace],
  ["assistant/proposals/figures", assistantFigures],
  ["assistant/proposals/deck-mail", assistantDeckMail],
  ["assistant/confirm", assistantConfirm],
  ["assistant/undo", assistantUndo],
  ["assistant/invitations", assistantInvitations],
  ["dashboards", dashboards],
  ["dashboards/from-template", fromTemplate],
  ["dashboards/[id]", dashboard],
  ["dashboards/[id]/findings", findings],
  ["dashboards/[id]/findings/[findingId]", finding],
  ["dashboards/[id]/snapshots", dashboardSnapshots],
  ["dashboards/[id]/widgets", widgets],
  ["dashboards/[id]/widgets/[widgetId]", widget],
  ["dashboards/[id]/widget-settings", widgetSettings],
  ["decks", decks],
  ["decks/[id]", deck],
  ["decks/[id]/file", deckFile],
  ["deck-mails", deckMails],
  ["deck-mails/[id]/send", deckMailSend],
  ["feed-proposals", feedProposals],
  ["feed-proposals/templates", feedProposalTemplates],
  ["feed-proposals/[id]", feedProposal],
  ["feeds", feeds],
  ["feeds/[id]", feed1],
  ["groups", groups],
  ["hierarchies", hierarchies],
  ["hierarchies/items/[itemId]", hierarchyItem],
  ["hierarchies/[hierarchyId]", hierarchyDefinition],
  ["hierarchies/[hierarchyId]/changes", hierarchyChanges],
  ["tags", tags],
  // View Links: only listing and revoking are reachable from inside (spec 0082); making one (POST, which carries a secret) is not.
  ["dashboards/[id]/view-links", { GET: dashboardViewLinks.GET }],
  ["view-links/[id]", { DELETE: viewLink.DELETE }],
  ["tags/merge", tagsMerge],
  ["tags/rename", tagsRename],
  ["metric-changes", metricChanges],
  ["metrics", metrics],
  ["metrics/[slug]", metric],
  ["metrics/[slug]/archive", archive],
  ["metrics/[slug]/deletion", deletion],
  ["metrics/[slug]/notes", notes],
  ["metrics/[slug]/observations", observations],
  ["metrics/[slug]/observations/undo", undo],
  ["observations", severalValues],
  ["observations/table", valueTable],
  ["metrics/[slug]/projections", projections],
  ["metrics/[slug]/setup", metricSetup],
  ["metrics/[slug]/restore", restore],
  ["metrics/[slug]/submitters", submitters],
  ["metrics/[slug]/total", metricTotal],
  ["totals", totals],
  ["metrics/[slug]/target-series", targetSeries],
  ["metrics/[slug]/thread", thread],
  ["metrics/[slug]/unusual-value-check", unusualValueCheck],
  ["find", find],
  ["metric-matches", metricMatches],
  ["setups/check", setupsCheck],
  ["people", people],
  ["snapshots/[id]", snapshot],
  ["schedule", scheduleRoute],
  ["away", awayRoute],
  ["templates", templates],
  // Spec 0142: called through runFromMcp like all of these, so the routes keep an assistant from a Theme's footer and from changing a View Design.
  ["themes", themes],
  // Reading only: setting or removing a Theme's pictures (POST) is not an assistant's, and the core refuses it too.
  ["themes/[id]/pictures", { GET: themePictures.GET }],
  ["view-designs", viewDesigns],
  // Spec 0142: the routes and the core keep an assistant off a deck others see, and from changing or removing a Recipe.
  ["decks/[id]/definition", deckDefinition],
  ["saved-analyses", savedAnalyses],
  ["saved-analyses/[id]", savedAnalysis],
  ["analysis-recipes", analysisRecipes],
  ["analysis-recipes/[id]", analysisRecipe],
  ["templates/files", templateFiles],
  ["templates/files/[id]", templateFile],
  ["workflow-templates/files", workflowTemplateFiles],
  ["workflow-templates/files/[id]", workflowTemplateFile],
  ["workflows", workflows],
  ["workflows/from-template", workflowFromTemplate],
  ["workflow-templates", workflowTemplates],
  ["workflows/[id]", workflow],
  ["workflows/[id]/period-status", periodStatus],
  // Refused for an assistant by the route itself (sensitiveRoute), in words the person can act on (ticket #3636).
  ["workflows/[id]/run", workflowRun],
  ["workspace", workspace],
];

/** Route folders under /api/v1 that are deliberately not reachable from inside: Approvals (a person's check, never an
 * assistant's: ticket #427), making a View Link (it publishes data outside the workspace: ticket #435; only listing and revoking are in ROUTES, spec 0082), the Workspace's usage figures (ticket #370: a program's key only), what a program's own Idempotency-Key recorded (ticket #2370: for the key that sent it), a Feed's own endpoints (the pass for a connected repository's run too), fetching a Scheduled Export's runs (ticket #3517: a program's key only, never an assistant's), creating a Workspace without a spoken yes (spec 0134: a program's key only), what changes who sees what (ticket #434: Shares, Groups' members, people, invitations and join requests; the POST of /groups and /people is refused there too), the public OpenAPI document and the catch-all. Sending a Kit Offer to a client is a program's key only. A test fails when a new route is in neither list. */
export const NOT_IN_PROCESS = ["actions/[id]/approval", "feed", "feed/observations", "feed/github-pass", "feed/run-address", "exports/[id]/runs", "feed-proposals/claim", "exports/[id]/runs/latest", "exports/[id]/runs/[run]/files/[name]", "idempotency/[key]", "installation/usage", "usage", "openapi.json", "[...rest]", "kit-offers", "kit-offers/flows",
  "shares", "shares/requests/[id]", "groups/[id]", "groups/[id]/members", "groups/[id]/members/[personId]", "invitations", "invitations/[id]", "invitations/[id]/resend", "invitations/links", "join-requests", "join-requests/[id]", "people/[id]", "workspaces",
  // A Spreadsheet Source's own upload, taken with that Source's key and never a person's (spec 0147).
  "spreadsheet-files"];

/** The handler and path parameters for a path under /api/v1, or null. Segments are matched as given, never decoded
 * into a pattern, so a crafted path cannot reach another route. */
export function matchRoute(path: string): { mod: RouteModule; params: Record<string, string> } | null {
  const segments = path.split("/");
  for (const [pattern, mod] of ROUTES) {
    const parts = pattern.split("/");
    if (parts.length !== segments.length) continue;
    const params: Record<string, string> = {};
    let ok = true;
    for (let i = 0; ok && i < parts.length; i++) {
      if (!parts[i].startsWith("[")) ok = parts[i] === segments[i];
      else if (!segments[i]) ok = false;
      else {
        // As Next does: a parameter is the segment decoded; one that cannot be decoded matches nothing.
        try { params[parts[i].slice(1, -1)] = decodeURIComponent(segments[i]); } catch { ok = false; }
      }
    }
    if (ok) return { mod, params };
  }
  return null;
}

const METHODS = ["GET", "POST", "PATCH", "DELETE"] as const;

/** A `fetch` for the SDK that answers /api/v1 requests with the app's own route handlers. Anything else is refused
 * as a network error: the remote MCP Server reaches nothing outside the API. */
export const inProcessFetch: typeof fetch = async (input, init) => {
  const req = input instanceof Request ? input : new Request(input, init);
  const m = /^\/api\/v1\/(.+)$/.exec(new URL(req.url).pathname);
  if (!m) throw new TypeError("Only the Ziffr API can be called from inside.");
  const method = METHODS.find((x) => x === req.method.toUpperCase());
  if (!method) throw new TypeError("Only GET, POST, PATCH and DELETE are used.");
  const found = matchRoute(m[1]);
  // A known path without the method is 405, as Next answers; an unknown path goes to the catch-all, which logs it.
  if (found && !found.mod[method]) return new Response(null, { status: 405 });
  const handler = (found ? found.mod[method] : rest[method]) as Handler;
  return runFromMcp(() => handler(req, { params: Promise.resolve(found?.params ?? {}) }));
};
