// The History tab of a Metric's page (GLOSSARY: Metric, Observation, Action, Value Note): the latest values with where each
// came from, and the Questions and tasks on the Metric. It reads its own rows, so the page can show its header and tabs
// first and let this stream in (spec 0079). Only a Metric this person sees gets here: the page has refused the rest, and
// each read below checks again. Which program sent a value is shown as the key's name, never the key.
import Link from "next/link";
import { MessageSquare } from "lucide-react";
import { getForecastRows, getLastValues } from "@/lib/data";
import { forecastLines } from "@ziffr/core/value-notes";
import { approvalQuestionForWeb } from "@ziffr/core/approval-question";
import { submittingKeyNames } from "@ziffr/core/access-keys";
import { feedNames } from "@ziffr/core/feeds";
import { pastedValueIds } from "@ziffr/core/paste-values";
import { notRecordedLines } from "@ziffr/core/reply-notices";
import { formatValue, SOURCE_LABEL } from "@ziffr/core/format";
import { periodLabel, type YearStart } from "@ziffr/core/periods";
import type { Actor } from "@ziffr/core/actor";
import type { NumberStyle } from "@ziffr/core/number-style";
import type { Metric, Point, Profile } from "@ziffr/core/types";
import { readableActions } from "@/lib/access";
import { Person } from "@/components/avatar";
import { PageCard } from "@/components/page-templates";
import { ActionThreadRow } from "@/components/action-thread-row";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { NotApprovedMark, SoFarMark } from "@/views/approval-mark";
import { periodRecordUrl } from "@/lib/period-record-url";
import { CalculatedValues, NoteHead, RowWithNote, metricNotes, noteSpan } from "./metric-notes";
import { EnteredBy, ValueMarks } from "./value-marks";
import { PhoneAwareLink } from "@/components/phone-menu";

/** Reads the latest values, who sent them, their Value Notes and which were pasted, and draws the tab. */
export async function HistoryTab({ once, actor, metric, tokens, people: known, actions, points, pending, soFar, yearStart, numberStyle, demo, paste }: {
  /** The page's runner for reads, so who sees the Metric is worked out once for the whole render. */
  once: <T>(reads: () => Promise<T>) => Promise<T>;
  actor: Actor;
  /** The Metric as it is handed to the parts of the page: a formula names only Metrics this person sees (rule 3). */
  metric: Metric;
  tokens: { submitter_id: string }[];
  people: Record<string, Profile>;
  actions: Awaited<ReturnType<typeof readableActions>>;
  points: Point[];
  pending: string[];
  soFar: string[];
  yearStart: YearStart;
  numberStyle: NumberStyle;
  demo: boolean;
  paste: boolean;
}) {
  const obs = [...(await getForecastRows(metric.id)), ...(await getLastValues(metric.id, 12)).reverse()];
  const [pasted, keyNames, feeds, notes, notRecorded, ahead] = await once(() => Promise.all([
    pastedValueIds(actor, metric.id, obs.map((o) => o.id)),
    // Which program sent a value: the names of the Access Keys behind this Metric's values (spec 0002).
    submittingKeyNames(actor, metric.id),
    // Feeds are Submitters but nobody's colleague: the names of those that sent a value shown here.
    feedNames(actor, [...tokens.map((t) => t.submitter_id), ...obs.map((o) => o.submitter_id ?? "")]),
    metricNotes(actor, metric, { history: true, rows: obs, points }),
    // A plain line on a question whose email reply came from another address: only for the person asked and the asker.
    notRecordedLines(actor, actions.map((a) => a.id)),
    // Forecasts: their notes, and what waits for Approval (the core decides who reads either).
    forecastLines(actor, metric.id),
  ]));
  const pastedSet = new Set(pasted);
  const peopleById: Record<string, Profile> = { ...known };
  for (const [id, name] of Object.entries(feeds)) peopleById[id] ??= { id, name, role: "Feed", color: "var(--muted-foreground)", email: "", slack_handle: "" };
  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <CalculatedValues notes={notes} metric={metric} numberStyle={numberStyle} yearStart={yearStart} />
      {!metric.formula && (
        // Paste history is offered to whoever submits for the Metric on the web form; the core checks again when they paste.
        <PageCard title="Latest values" className={noteSpan(notes)} action={<HistoryLinks slug={metric.slug} download={!demo} paste={paste} />}>
          {ahead.filter((f) => f.waiting !== null).map((f) => (
            <p key={f.period} className="mb-2 text-sm">A forecast of <span className="fig">{formatValue(metric, f.waiting, numberStyle)}</span> for <Link href={periodRecordUrl(metric.slug, f.period)} className="underline max-md:inline-flex max-md:min-h-11 max-md:items-center">{periodLabel(f.period, metric.period, yearStart)}</Link> waits for approval.</p>
          ))}
          {obs.length === 0 ? <p className="text-sm text-muted-foreground">No values yet.</p> : (
            <Table>
              <TableHeader>
                <TableRow><TableHead>Period</TableHead><TableHead className="text-right">Value</TableHead><TableHead>From</TableHead><TableHead>Submitted by</TableHead><NoteHead notes={notes} /></TableRow>
              </TableHeader>
              <TableBody>
                {obs.map((o) => (
                  <RowWithNote key={o.id} notes={notes} row={o} metric={metric} numberStyle={numberStyle}>
                    <TableCell><Link href={periodRecordUrl(metric.slug, o.period_start)} className="hover:underline max-md:inline-flex max-md:min-h-11 max-md:items-center">{periodLabel(o.period_start, metric.period, yearStart)}</Link>{o.forecast && <> <span className="rounded-full border border-dashed px-2 py-0.5 text-xs text-muted-foreground">Forecast</span></>}{pending.includes(o.period_start) && <> {soFar.includes(o.period_start) ? <SoFarMark /> : <NotApprovedMark short />}</>}</TableCell>
                    <TableCell className="text-right">
                      <span className="fig">{formatValue(metric, o.value, numberStyle)}</span>
                      {o.original_value !== null && <span className="block text-xs text-muted-foreground"><span className="line-through">{formatValue(metric, o.original_value, numberStyle)}</span> corrected</span>}
                      <ValueMarks pastedBy={pastedSet.has(o.id) ? (peopleById[o.submitter_id ?? ""]?.name ?? "someone") : null} imported={Boolean(o.imported)} />
                      {o.forecast && ahead.filter((f) => f.period === o.period_start && f.waiting === null && f.note).map((f) => <span key={f.period} className="ml-auto block max-w-56 text-xs whitespace-pre-wrap break-words text-muted-foreground">{f.note}</span>)}
                    </TableCell>
                    <TableCell className="text-muted-foreground">{SOURCE_LABEL[o.source as keyof typeof SOURCE_LABEL] ?? o.source}{o.access_key_id && keyNames[o.access_key_id] ? ` · ${keyNames[o.access_key_id]}` : null}</TableCell>
                    <TableCell>{actor.role !== "guest" && !o.submitter_id && o.submitted_by_name ? <span>{o.submitted_by_name} <span className="text-muted-foreground">(imported)</span></span> : <Person p={o.submitter_id ? peopleById[o.submitter_id] : undefined} />}<EnteredBy by={o.entered_by && actor.role !== "guest" ? (peopleById[o.entered_by]?.name ?? "Someone") : null} importedName={o.entered_by_name} guest={actor.role === "guest"} /></TableCell>
                  </RowWithNote>
                ))}
              </TableBody>
            </Table>
          )}
        </PageCard>
      )}
      <PageCard title={<span className="flex items-center gap-2"><MessageSquare aria-hidden className="size-4" /> Questions and tasks</span>}>
        {actions.length === 0 ? <p className="text-sm text-muted-foreground">None yet. Click or tap a point on the chart in Overview to ask about it.</p> : (
          <ul className="divide-y">
            {[...actions].sort((a, b) => a.period_start.localeCompare(b.period_start)).map((a) => (
              <li key={a.id}>
                <ActionThreadRow id={a.id} status={a.status} kind={a.kind}>
                  <span className="min-w-0 flex-1 max-sm:basis-[calc(100%-1.75rem)]">{approvalQuestionForWeb(a.question)}{a.breakdown_label && <span className="ml-1.5 text-xs text-muted-foreground">on {a.breakdown_label}</span>}</span>
                  <span className="text-xs text-muted-foreground max-sm:ml-7">{periodLabel(a.period_start, metric.period, yearStart, true)}</span>
                  <span className="whitespace-nowrap"><Person p={peopleById[a.assignee_id]} /></span>
                </ActionThreadRow>
                {notRecorded[a.id] && <p className="pb-2.5 pl-6 text-xs text-muted-foreground">{notRecorded[a.id]}</p>}
              </li>
            ))}
          </ul>
        )}
      </PageCard>
    </div>
  );
}

/** The links above a Metric's latest values: the download of this Metric's values (spec 0056: the file holds only what
 * this person sees, and the demo does not offer it) and, for who may paste, "Paste history". */
function HistoryLinks({ slug, download, paste }: { slug: string; download: boolean; paste: boolean }) {
  const q = `?${new URLSearchParams({ metric: slug })}`;
  const link = "inline-flex items-center max-md:min-h-11 pointer-coarse:min-h-11";
  // A plain link without `download`: the server names the file, and a refusal is read as a sentence, not saved as one.
  return (
    <span className="flex flex-wrap gap-x-4 text-sm">
      {download && <a href={`/metric-values${q}`} className={link}>Download values</a>}
      {paste && <PhoneAwareLink href={`/paste-values${q}`} className={link}>Paste history</PhoneAwareLink>}
    </span>
  );
}

