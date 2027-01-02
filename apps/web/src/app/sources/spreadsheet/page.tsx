// Numbers where they are (spec 0147; GLOSSARY: Spreadsheet Source): choose a spreadsheet and send its numbers, and the
// person's own Spreadsheet Sources. The mail about held figures links here with `?source=<id>`.
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { isDemo } from "@/lib/auth";
import { getNumberStyle } from "@/lib/data";
import { currentActor } from "@/lib/viewer";
import { loadSpreadsheet } from "./load";
import { SourceActions } from "./source-row";
import { SpreadsheetScreen } from "./spreadsheet-screen";

/** The page. */
export default async function SpreadsheetPage({ searchParams }: { searchParams: Promise<{ source?: string }> }) {
  const [actor, { source }] = await Promise.all([currentActor(), searchParams]);
  const title = <PageHeader title="Numbers from your spreadsheet" sub="Show us once where your numbers are. After that, just choose the new file." />;
  if (await isDemo()) return <div className="layout-reading">{title}<p>The demo does not take files. Sign up to try it with your own spreadsheet.</p></div>;
  const [{ metrics, summaries, sources }, numberStyle] = await Promise.all([loadSpreadsheet(actor), getNumberStyle()]);
  // Only the person's own: any other number in the address is ignored.
  if (source && summaries.some((s) => String(s.id) === source)) redirect(`/sources/spreadsheet/${source}`);
  return (
    <div className="layout-reading flex min-w-0 flex-col gap-6">
      <div>
        {title}
        <SpreadsheetScreen key={actor.workspaceId} metrics={metrics} sources={sources} numberStyle={numberStyle} />
      </div>
      {summaries.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">Your spreadsheets</h2>
          <ul className="flex flex-col gap-3">
            {summaries.map((s) => (
              <li key={s.id} data-testid="spreadsheet-source" data-source={s.id} className="flex min-w-0 flex-col gap-2 rounded-[var(--radius-card)] border border-border bg-card p-4">
                <Link href={`/sources/spreadsheet/${s.id}`} className="inline-flex min-h-11 items-center self-start font-medium underline [overflow-wrap:anywhere]">{s.name}</Link>
                <p className="text-sm text-muted-foreground">{s.places === 1 ? "1 number" : `${s.places} numbers`}</p>
                <SourceActions id={s.id} name={s.name} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
