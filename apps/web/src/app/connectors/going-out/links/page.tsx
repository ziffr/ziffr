// Connections → Going out → Links that show data (specs 0027, 0095; GLOSSARY: View Link, Calendar Link,
// Spreadsheet Link): who has one, and revoking it. Security: Owners and Admins only; the addresses themselves are never
// returned, and a View Link names only what the person may see (the core decides).
import { redirect } from "next/navigation";
import { listCalendarLinks } from "@ziffr/core/calendar-links";
import { listSpreadsheetLinks, spreadsheetLinksOn } from "@ziffr/core/spreadsheet-links";
import { listWorkspaceViewLinks } from "@ziffr/core/workspace-view-links";
import { WorkspaceViewLinks } from "@/app/settings/keys/view-links";
import { CalendarLinks } from "@/app/settings/keys/calendar-links";
import { SpreadsheetLinks } from "@/app/settings/keys/spreadsheet-links";
import { SubPage } from "../../rows";
import { goingOut } from "../data";

export default async function LinksPage() {
  const { actor, admin } = await goingOut();
  if (!admin) redirect("/connectors/going-out");
  const [views, calendar, on, sheets] = await Promise.all([listWorkspaceViewLinks(actor), listCalendarLinks(actor), spreadsheetLinksOn(actor), listSpreadsheetLinks(actor)]);
  return (
    <SubPage tab="going-out">
      <WorkspaceViewLinks links={views} />
      <CalendarLinks links={calendar} />
      <SpreadsheetLinks on={on} links={sheets} isOwner={actor.role === "owner"} />
    </SubPage>
  );
}
