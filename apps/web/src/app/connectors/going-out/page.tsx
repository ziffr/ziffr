// Connectors → Going out (spec 0095; GLOSSARY: Outbox, Release List, Webhook, Access Key): one card of rows, each with its own page.
// Security: Members and Guests get the Messages row only: no list of the Workspace's keys, links, Webhooks or Release
// Lists is read for them, so no count reaches them. Release Lists are for an Owner, the rest for Owners and Admins,
// none of it in the demo; the core checks again on every read.
import { featureAccess } from "@ziffr/core/feature-access";
import { listReleaseLists } from "@ziffr/ee-release-lists";
import { listWebhooks } from "@ziffr/core/webhooks";
import { listPersonalWebhooksForAdmin } from "@ziffr/core/personal-webhooks";
import { webhookRules } from "@ziffr/core/webhook-trial";
import { listAccessKeys } from "@ziffr/core/access-keys";
import { listCalendarLinks } from "@ziffr/core/calendar-links";
import { listSpreadsheetLinks } from "@ziffr/core/spreadsheet-links";
import { count, Row, Rows } from "../rows";
import { goingOut } from "./data";

export default async function GoingOutPage() {
  const { actor, demo, admin } = await goingOut();
  const releases = !demo && actor.role === "owner" && (await featureAccess(actor, "release_lists")).value === true ? await listReleaseLists(actor) : null;
  const hooksAllowed = admin && (await webhookRules(actor.workspaceId)).allowed;
  const hooks = hooksAllowed ? [...(await listWebhooks(actor)), ...(await listPersonalWebhooksForAdmin(actor))] : null;
  const keys = admin ? await listAccessKeys(actor) : null;
  const links = admin ? (await listCalendarLinks(actor)).length + (await listSpreadsheetLinks(actor)).length : null;
  return (
    <Rows>
      <Row href="/connectors/going-out/messages" title="Messages to people" status="Who gets what, and what was sent" />
      {releases && <Row href="/connectors/going-out/release-lists" title="Release Lists" status={releases.length ? count(releases.length, "list") : "None yet"} />}
      {admin && <Row href="/connectors/going-out/webhooks" title="Webhooks" status={!hooks ? "Not available here" : hooks.length ? count(hooks.length, "Webhook") : "None yet"} />}
      {keys && <Row href="/connectors/going-out/keys" title="Access Keys" status={keys.length ? count(keys.length, "key") : "None yet"} />}
      {links !== null && <Row href="/connectors/going-out/links" title="Links that show data" status={links ? count(links, "link") : "None yet"} />}
    </Rows>
  );
}
