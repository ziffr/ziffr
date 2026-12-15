// The page of an Offered Metric (GLOSSARY: Offered Metric, Offer; spec 0100 ticket 12): a read-only Metric page for a number another Workspace
// offers this one. Everything on it comes from the core's `offeredMetricPage`, which answers only a member for themselves and says "not available"
// the same way for every refusal; the page only words it. No form here changes the Metric: it may be put on a Dashboard or analysed.
import { targetFor } from "@ziffr/core/compare";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DetailPage, Figure, Figures, PageCard } from "@/components/page-templates";
import { Change, TargetChip } from "@/components/target-chip";
import { LazyMetricChart } from "@/components/lazy-metric-chart";
import { currentActor, viewerId } from "@/lib/viewer";
import { getNumberStyle, getYearStart } from "@/lib/data";
import { visibleDashboards } from "@/lib/access";
import { formatValue, POLARITY_LABEL, targetText } from "@ziffr/core/format";
import { offeredMetricPage, OFFERED_PAGE_CAP, pageMetric } from "@ziffr/core/offered-metric-page";
import { PERIOD_LABEL, periodLabel } from "@ziffr/core/periods";
import { OfferedActions } from "./offered-actions";
import { OfferedNotesCard } from "./offered-notes-card";
import { offeredNotes } from "@ziffr/core/offered-notes";
import { Row, SettingsGroup } from "../../[slug]/settings-rows";

/** A number offered to this Workspace; `notFound` for anything the core does not give this person. */
export default async function OfferedMetricRoute({ params }: { params: Promise<{ id: string }> }) {
  const { id: raw } = await params;
  // Digits only: "1e3", "0x10" and " 5" are not ids.
  if (!/^[1-9][0-9]{0,15}$/.test(raw)) notFound();
  const actor = await currentActor();
  const page = await offeredMetricPage(actor, Number(raw));
  if (!page) notFound();
  // This Workspace's own words about the number (never the source's); null reads as no card.
  const notes = await offeredNotes(actor, page.id);
  const [numberStyle, yearStart, mine] = await Promise.all([getNumberStyle(), getYearStart(), viewerId().then(visibleDashboards)]);
  const metric = pageMetric(page);
  const last = page.series.at(-1);
  const prev = page.series.at(-2);
  // The latest period's target: the carried Target Series, else the range.
  const t = last && targetFor(metric, last.period, page.target_series);
  const aimed = t ? { ...metric, target_min: t.min, target_max: t.max } : metric;
  const change = last && prev && prev.value ? (last.value - prev.value) / Math.abs(prev.value) : null;
  const from = page.source_workspace_name;
  // Only the Dashboards this person may change take a new tile.
  const editable = mine.filter((d) => d.role === "owner" || d.role === "editor").map((d) => ({ id: d.id, name: d.name }));
  const { dashboards, decks, onCanvas } = page.use;
  const used = [dashboards ? `${dashboards} ${dashboards === 1 ? "Dashboard" : "Dashboards"}` : null, decks ? `${decks} ${decks === 1 ? "Deck" : "Decks"}` : null, onCanvas ? "your Analyze canvas" : null].filter(Boolean);
  return (
    <DetailPage
      title={<span className="[overflow-wrap:anywhere]">{page.name}</span>}
      sub={<>This number belongs to {from}. You can read it and use it in your Dashboards, Decks and analyses, but not change it.</>}
      keepOnPhone
      actions={<Badge variant="outline">Offered by {from}</Badge>}
    >
      <Figures label="The latest numbers">
        <Figure label={last ? `Latest, ${periodLabel(last.period, page.period, yearStart)}` : "Latest"} note={last ? <TargetChip numberStyle={numberStyle} metric={aimed} value={last.value} /> : undefined}>
          {last ? formatValue(metric, last.value, numberStyle) : "No values yet"}
        </Figure>
        <Figure label={prev ? `Change vs. ${periodLabel(prev.period, page.period, yearStart)}` : "Change vs. previous period"}>
          <Change numberStyle={numberStyle} pct={change} size="size-6" />
        </Figure>
        <Figure label={`Target, ${POLARITY_LABEL[page.polarity].toLowerCase()}`}>
          <span className="fig">{aimed.target_min === null && aimed.target_max === null ? "None" : targetText(aimed, numberStyle)}</span>
        </Figure>
      </Figures>
      {page.series.length > 0 && (
        <PageCard title="Values">
          <LazyMetricChart metric={metric} points={page.series} yearStart={yearStart} numberStyle={numberStyle} />
          {page.cut > 0 && <p className="mt-2 text-xs text-muted-foreground">Shows the latest {OFFERED_PAGE_CAP} values of {OFFERED_PAGE_CAP + page.cut}.</p>}
          <div className="mt-3 max-h-96 overflow-auto">
            <Table className="w-full text-sm">
              <TableHeader><TableRow><TableHead scope="col">Period</TableHead><TableHead scope="col" className="text-right">Value</TableHead></TableRow></TableHeader>
              <TableBody>
                {[...page.series].reverse().map((p) => (
                  <TableRow key={p.period}><TableCell>{periodLabel(p.period, page.period, yearStart)}</TableCell><TableCell className="fig text-right">{formatValue(metric, p.value, numberStyle)}</TableCell></TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </PageCard>
      )}
      <PageCard title="Use it">
        <OfferedActions id={page.id} dashboards={editable} />
        <p className="mt-3 text-xs text-muted-foreground">{used.length ? `Used in your ${used.join(", ")}.` : "Not used in your Workspace yet."}</p>
      </PageCard>
      {notes && (
        <PageCard title="Notes and questions">
          <div id="notes"><OfferedNotesCard id={page.id} notes={notes} periods={page.series.map((p) => p.period)} period={page.period} yearStart={yearStart} /></div>
        </PageCard>
      )}
      <PageCard title="About this number">
        <SettingsGroup title="Details" first>
          <Row k="Offered by">{from}</Row>
          {page.owner_name && <Row k="Owner">{page.owner_name}</Row>}
          <Row k="Period">{PERIOD_LABEL[page.period]}</Row>
          <Row k="Unit">{page.unit || "None"}</Row>
          <Row k="Better when">{POLARITY_LABEL[page.polarity]}</Row>
        </SettingsGroup>
      </PageCard>
    </DetailPage>
  );
}
