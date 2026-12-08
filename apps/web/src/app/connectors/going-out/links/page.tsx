// Connectors → Going out → Links that show data (specs 0027, 0095; GLOSSARY: Calendar Link, Spreadsheet Link): who has one,
// and revoking it. Security: Owners and Admins only, as before; the addresses themselves are never returned.
import { redirect } from "next/navigation";
import { listCalendarLinks } from "@ziffr/core/calendar-links";
import { listSpreadsheetLinks, spreadsheetLinksOn } from "@ziffr/core/spreadsheet-links";
import { CalendarLinks } from "@/app/settings/keys/calendar-links";
import { SpreadsheetLinks } from "@/app/settings/keys/spreadsheet-links";
import { SubPage } from "../../rows";
import { goingOut } from "../data";

export default async function LinksPage() {
  const { actor, admin } = await goingOut();
  if (!admin) redirect("/connectors/going-out");
  const [calendar, on, sheets] = await Promise.all([listCalendarLinks(actor), spreadsheetLinksOn(actor), listSpreadsheetLinks(actor)]);
  return (
    <SubPage tab="going-out">
      <CalendarLinks links={calendar} />
      <SpreadsheetLinks on={on} links={sheets} isOwner={actor.role === "owner"} />
    </SubPage>
  );
}
