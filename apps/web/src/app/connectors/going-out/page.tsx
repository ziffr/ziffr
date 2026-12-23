// Connections → Going out (spec 0095; GLOSSARY: Outbox, Release List, Webhook, Access Key): one card of rows, each with its own page.
// Security: no list of the Workspace's keys, links, Webhooks or Release Lists is read for Members and Guests, so no
// count reaches them. Guests get the Messages row only; a Member also gets the way to their own Personal Webhooks, where
// the core allows them. Release Lists are for an Owner, the rest for Owners and Admins,
// none of it in the demo; the core checks again on every read.
import { featureAccess } from "@ziffr/core/feature-access";
import { listReleaseLists } from "@ziffr/ee-release-lists";
import { listWebhooks } from "@ziffr/core/webhooks";
import { listScheduledExports } from "@ziffr/core/scheduled-exports";
import { listPersonalWebhooksForAdmin } from "@ziffr/core/personal-webhooks";
import { webhookRules } from "@ziffr/core/webhook-trial";
import { personalWebhooksAllowed } from "@ziffr/core/personal-webhook-state";
import { listAccessKeys } from "@ziffr/core/access-keys";
import { listCalendarLinks } from "@ziffr/core/calendar-links";
import { listSpreadsheetLinks } from "@ziffr/core/spreadsheet-links";
import { listWorkspaceViewLinks } from "@ziffr/core/workspace-view-links";
import { count, HowTo, Row, Rows } from "../rows";
import { goingOut } from "./data";

export default async function GoingOutPage() {
  const { actor, demo, admin } = await goingOut();
  const releases = !demo && actor.role === "owner" && (await featureAccess(actor, "release_lists")).value === true ? await listReleaseLists(actor) : null;
  const hooksAllowed = admin && (await webhookRules(actor.workspaceId)).allowed;
  const hooks = hooksAllowed ? [...(await listWebhooks(actor)), ...(await listPersonalWebhooksForAdmin(actor))] : null;
  // A Member's own (spec 0037): never in the demo or to a Guest, and only where the Workspace allows them.
  const own = !demo && actor.role === "member" && (await webhookRules(actor.workspaceId)).allowed && (await personalWebhooksAllowed(actor.workspaceId));
  const exports = admin ? await listScheduledExports(actor) : null;
  const keys = admin ? await listAccessKeys(actor) : null;
  const links = admin ? (await listWorkspaceViewLinks(actor)).length + (await listCalendarLinks(actor)).length + (await listSpreadsheetLinks(actor)).length : null;
  return (
    <div className="space-y-1">
      <Rows>
        <Row href="/connectors/going-out/messages" title="Messages to people" status="Who gets what, and what was sent" />
        {releases && <Row href="/connectors/going-out/release-lists" title="Release Lists" status={releases.length ? count(releases.length, "list") : "None yet"} />}
        {admin && <Row href="/connectors/going-out/webhooks" title="Webhooks" status={!hooks ? "Not available here" : hooks.length ? count(hooks.length, "Webhook") : "None yet"} />}
        {exports && <Row href="/connectors/going-out/exports" title="Scheduled Exports" status={exports.length ? count(exports.length, "Scheduled Export") : "Files of your numbers, on a schedule"} />}
        {own && <Row href="/settings/your-webhooks" title="Your Webhooks" status="Your tasks, Alerts and picked values, to your own tool" />}
        {keys && <Row href="/connectors/going-out/keys" title="Access Keys" status={keys.length ? count(keys.length, "key") : "None yet"} />}
        {links !== null && <Row href="/connectors/going-out/links" title="Links that show data" status={links ? count(links, "link") : "None yet"} />}
      </Rows>
      {/* The Ways in and out page lists every way out; each way's own guide stays linked below it. */}
      <HowTo path="ways/ways-in-and-out/#going-out">How to get numbers out</HowTo>
      {hooks && <HowTo path="webhooks/webhooks/">How to send events out with Webhooks</HowTo>}
      {own && <HowTo path="user-guide/your-settings/#your-webhooks">How to set up your Webhooks</HowTo>}
    </div>
  );
}
