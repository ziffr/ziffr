// One Spreadsheet Source (spec 0147; GLOSSARY: Spreadsheet Source): send its next file, see where its numbers are, what
// was held from the last fetched file, rename or delete it. Another person's Source is not found.
import Link from "next/link";
import { notFound } from "next/navigation";
import { Forbidden } from "@ziffr/core/actor";
import { PageHeader } from "@/components/page-header";
import { isDemo } from "@/lib/auth";
import { AUTOMATION_URL } from "@/lib/automation";
import { getNumberStyle } from "@/lib/data";
import { currentActor } from "@/lib/viewer";
import { FetchCard } from "../fetch-card";
import { loadSpreadsheet } from "../load";
import { RemovePlace, SourceActions } from "../source-row";
import { SpreadsheetScreen } from "../spreadsheet-screen";

const WHY: Record<string, string> = {
  not_found: "we could not find it in the file any more",
  found_twice: "it is in the file twice",
  period_missing: "we could not see which period it is for",
  period_ambiguous: "it is not clear which period it is for",
  broken: "the file shows an error there",
  not_a_number: "what is there is not a number",
  no_value: "there is no figure there",
  struck_through: "it is crossed out",
  formula_without_result: "the file holds a formula there but no result",
  formula_zero: "a formula shows 0 while the cells it reads are empty",
  single_period_unconfirmed: "please confirm which period it is for",
  single_unchanged_without_date: "it has not changed and carries no date",
  too_complex: "the file is too involved to read safely",
  files_disagree: "two files say different things",
  adds_up: "there is already a figure for that period and this Metric adds figures up",
};

/** The page. */
export default async function SpreadsheetSourcePage({ params }: { params: Promise<{ id: string }> }) {
  const [actor, { id }] = await Promise.all([currentActor(), params]);
  if ((await isDemo()) || !/^\d{1,15}$/.test(id)) notFound();
  let loaded;
  try {
    loaded = await loadSpreadsheet(actor);
  } catch (e) {
    if (e instanceof Forbidden) notFound();
    throw e;
  }
  const { metrics, summaries, sources } = loaded;
  const summary = summaries.find((s) => String(s.id) === id);
  const source = sources.find((s) => String(s.id) === id);
  if (!summary || !source) notFound();
  const nameOf = (metricId: number) => metrics.find((m) => m.id === metricId)?.name ?? "A number";
  return (
    <div className="layout-reading flex min-w-0 flex-col gap-6">
      <div>
        <PageHeader title={summary.name} sub="Choose the newest version of this file to send its numbers." />
        <SpreadsheetScreen key={`${actor.workspaceId}-${summary.id}`} metrics={metrics} sources={sources} fixedSourceId={summary.id} numberStyle={await getNumberStyle()} />
      </div>
      {summary.lastHeld.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">Held from the last file fetched</h2>
          <ul className="flex flex-col gap-1">
            {summary.lastHeld.map((h) => (
              <li key={`${h.metricId}-${h.period}-${h.reason}`} className="[overflow-wrap:anywhere]">{nameOf(h.metricId)}{h.period ? `, ${h.period}` : ""}: {WHY[h.reason] ?? "please look at it"}.</li>
            ))}
          </ul>
          <p className="text-sm">Choose that file above to see it and put it right.</p>
        </section>
      )}
      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">Numbers we find in this file</h2>
        {source.places.length === 0 && <p>None yet. Choose the file above and show us where they are.</p>}
        <ul className="flex flex-col gap-2">
          {source.places.map((p) => (
            <li key={p.metricId} className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2 last:border-0">
              <span className="min-w-0 [overflow-wrap:anywhere]">{nameOf(p.metricId)}</span>
              <RemovePlace id={summary.id} metricId={p.metricId} name={nameOf(p.metricId)} />
            </li>
          ))}
        </ul>
      </section>
      <FetchCard workspaceId={actor.workspaceId} sourceId={summary.id} hasKey={summary.hasKey} keyEndsOn={summary.keyEndsOn} lastFetchedAt={summary.lastFetchedAt} automationUrl={AUTOMATION_URL} />
      <SourceActions id={summary.id} name={summary.name} after="/sources/spreadsheet" />
      <Link href="/sources/spreadsheet" className="inline-flex min-h-11 items-center self-start underline">All your spreadsheets</Link>
    </div>
  );
}
