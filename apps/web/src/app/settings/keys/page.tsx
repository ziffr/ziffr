// Access Keys in the workspace settings (spec 0006, ticket #96; GLOSSARY: Access Key, Access Log), moved from the
// Team page: a person's own keys, and for Owners and Admins every key of the workspace who has a Calendar Link, and the Workspace's Spreadsheet
// Links with the Owner's switch (spec 0092).
import { redirect } from "next/navigation";
import { currentActor } from "@/lib/viewer";
import { isDemo } from "@/lib/auth";
import { getProfiles } from "@/lib/data";
import { listAccessKeys } from "@ziffr/core/access-keys";
import { accessLog } from "@ziffr/core/access-log";
import { FormPage } from "@/components/page-templates";
import { AccessKeys } from "./keys";
import { listCalendarLinks } from "@ziffr/core/calendar-links";
import { CalendarLinks } from "./calendar-links";
import { listSpreadsheetLinks, spreadsheetLinksOn } from "@ziffr/core/spreadsheet-links";
import { SpreadsheetLinks } from "./spreadsheet-links";

export default async function KeysPage() {
  const actor = await currentActor();
  // A Guest sees only what is shared with them: the menus offer them no Workspace pages, so the page refuses them too,
  // unless they hold Access Keys from before they became a Guest: then they may still see them and read their log.
  if (actor.role === "guest" && (await listAccessKeys(actor)).length === 0) redirect("/metrics");
  // The demo has no Access Keys: a key there would act as a made-up person for anyone.
  if (await isDemo()) {
    return (
      <FormPage title="Access Keys">
        <p className="text-sm text-muted-foreground">The demo has no Access Keys: a key there would act as a made-up person for anyone.</p>
      </FormPage>
    );
  }
  const admin = actor.role === "owner" || actor.role === "admin";
  // Who has a Calendar Link, for Owners and Admins only (spec 0027).
  const [keys, people, calendarLinks] = await Promise.all([listAccessKeys(actor), getProfiles(), admin ? listCalendarLinks(actor) : Promise.resolve(null)]);
  const spreadsheets = admin ? await Promise.all([spreadsheetLinksOn(actor), listSpreadsheetLinks(actor)]) : null;
  // Each key's recent calls, for the same people who see the key (its creator, Owners and Admins): the Access Log.
  const logs = Object.fromEntries(await Promise.all(keys.map(async (k) => [k.id, await accessLog(actor, k.id, 20)] as const)));
  return (
    <FormPage title="Access Keys">
      <AccessKeys keys={keys} logs={logs} people={Object.fromEntries(people.map((p) => [p.id, p.name]))} viewer={actor.personId} isOwner={actor.role === "owner"} canCreate={actor.role !== "guest"} canReadUsage={actor.role === "owner" || actor.role === "admin"} role={actor.role} />
      {calendarLinks && <CalendarLinks links={calendarLinks} />}
      {spreadsheets && <SpreadsheetLinks on={spreadsheets[0]} links={spreadsheets[1]} isOwner={actor.role === "owner"} />}
    </FormPage>
  );
}
