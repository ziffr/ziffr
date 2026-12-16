// The check and download screen of an Own PowerPoint (spec 0118, ticket 8; GLOSSARY: Filled Copy): for a chosen period,
// every place that changes, what reads n/a and what stays as typed and why, then the download. Desktop-first. Switched off
// until ticket 10. The core answers only the uploader, with figures they may see; all text of the file is shown as text.
import Link from "next/link";
import { notFound } from "next/navigation";
import { checkFilledCopy, mayHaveOwnPowerpoints, type CopyCheck } from "@ziffr/ee-own-powerpoint";
import { workspaceYearStart } from "@ziffr/core/fiscal-year";
import { workspaceToday } from "@ziffr/core/workspace-clock";
import type { FillWarning } from "@ziffr/core/pptx/places";
import { DesktopOnly } from "@/components/desktop-only";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { forPeople } from "@/lib/action-result";
import { isDemo } from "@/lib/auth";
import { endedPeriods, periodOf } from "@/lib/own-powerpoint-period";
import { ownPowerpointOn } from "@/lib/own-powerpoint-switch";
import { currentActor } from "@/lib/viewer";

const WARNINGS: Record<FillWarning | "names-kept", string> = {
  longer: "Longer than before: check that it still fits.",
  "mixed-format": "The old text had more than one look, the new one has one.",
  "label-made-automatic": "A label that was typed or read from cells is now the automatic one.",
  "pivot-link-removed": "The chart's link to a pivot table is removed.",
  "chart-cleared": "A figure is missing, so the whole chart is cleared and its title says n/a.",
  "workbook-link-removed": "The chart's link to an outside workbook is removed.",
  "outside-axis": "A figure lies outside the chart's fixed axis.",
  "names-kept": "The names under the chart stay as they are.",
};

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function Slide({ slide, check }: { slide: number; check: CopyCheck }) {
  const changes = check.lines.filter((l) => l.slide === slide && !l.stays);
  const kept = [...check.lines.flatMap((l) => (l.slide === slide && l.stays ? [{ name: l.name, old: l.old, why: l.stays }] : [])), ...check.kept.filter((k) => k.slide === slide)];
  return (
    <section className="mb-6">
      <h2 className="mb-2 text-lg">Slide {slide}</h2>
      {changes.length > 0 && (
        <ul className="stock divide-y rounded-[var(--radius-card)]">
          {changes.map((l, i) => (
            <li key={i} className="p-3 [overflow-wrap:anywhere]">
              <p className="text-sm text-muted-foreground">{l.name}</p>
              <p><span className="text-muted-foreground">{l.old}</span> <span aria-label="becomes">→</span> <strong>{l.new}</strong></p>
              {l.noValue && <p className="text-sm">There is no value you can use, so it reads n/a.</p>}
              {l.warnings.map((w) => <p key={w} className="text-sm">{WARNINGS[w as keyof typeof WARNINGS] ?? w}</p>)}
            </li>
          ))}
        </ul>
      )}
      {check.unlinked.includes(slide) && <p className="mt-2 text-sm">A chart on this slide was linked to a workbook outside the file. The link is removed.</p>}
      {kept.length > 0 && (
        <div className="mt-2 text-sm">
          <h3 className="font-medium">Stays as typed</h3>
          <ul className="list-disc pl-5">
            {kept.map((k, i) => <li key={i} className="[overflow-wrap:anywhere]">{[k.name, k.old].filter(Boolean).join(", ")}{k.name || k.old ? ". " : ""}{k.why}</li>)}
          </ul>
        </div>
      )}
    </section>
  );
}

export default async function CheckPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ period?: string | string[] }> }) {
  if (!ownPowerpointOn() || (await isDemo())) notFound();
  const actor = await currentActor();
  if (!mayHaveOwnPowerpoints(actor)) notFound();
  const { id } = await params;
  const groups = endedPeriods(await workspaceToday(actor.workspaceId), await workspaceYearStart(actor));
  const asked = (await searchParams).period;
  const period = typeof asked === "string" ? asked : groups[0].periods[0].value;
  const read = await checkFilledCopy(actor, id, periodOf(period)).then(
    (check) => ({ check, words: "" }),
    (error: unknown) => {
      const words = forPeople(error);
      if (words === null) throw error;
      return { check: null, words };
    },
  );
  const { check } = read;
  const changes = check?.lines.filter((l) => !l.stays) ?? [];
  const slides = check ? [...new Set([...check.lines, ...check.kept].map((l) => l.slide).concat(check.unlinked))].sort((a, b) => a - b) : [];
  return (
    <>
      <PageHeader title={check?.name ?? "Your PowerPoint"} sub="Check what changes, then download. The file you uploaded stays as it is.">
        <Link href={`/decks/own-powerpoint/${encodeURIComponent(id)}`} className="text-sm underline">Change choices</Link>
      </PageHeader>
      <DesktopOnly path={`/decks/own-powerpoint/${id}/check`} />
      <div className="layout-reading">
        <form method="get" className="mb-4 flex flex-wrap items-end gap-2">
          <label className="grid gap-1 text-sm font-medium">
            Period
            <NativeSelect name="period" defaultValue={period} key={period}>
              {groups.map((g) => (
                <optgroup key={g.label} label={g.label}>
                  {g.periods.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                </optgroup>
              ))}
            </NativeSelect>
          </label>
          <Button type="submit" variant="outline">Show</Button>
        </form>
        {!check ? <p role="alert">{read.words}</p> : (
          <>
            <p className="mb-4">
              {count(changes.length, "place is filled", "places are filled")}{changes.some((l) => l.noValue) ? `, ${changes.filter((l) => l.noValue).length} of them with n/a` : ""}.{" "}
              {check.lines.length - changes.length + check.kept.length + check.keptMore > 0 && `${count(check.lines.length - changes.length + check.kept.length + check.keptMore, "thing stays", "things stay")} as typed.`}
            </p>
            {slides.map((s) => <Slide key={s} slide={s} check={check} />)}
            {check.unlinkedElsewhere && <p className="mb-4 text-sm">A chart on a slide layout, master or notes page was linked to a workbook outside the file. The link is removed.</p>}
            {check.keptMore > 0 && <p className="mb-4 text-sm">{check.keptMore} more stay as typed and are not listed.</p>}
            <p className="mb-4 text-sm text-muted-foreground">Speaker notes and the text of slide layouts stay as typed. Colours and arrows are not changed to fit the new figures.</p>
            <form method="post" action={`/api/own-powerpoint/${encodeURIComponent(id)}`} className="border-t py-3">
              <input type="hidden" name="period" value={period} />
              <p className="mb-2 text-sm">Once downloaded, the file is outside Ziffr. Whoever gets it sees everything in it, also workbook figures that no chart shows.</p>
              <Button type="submit">Download</Button>
            </form>
          </>
        )}
      </div>
    </>
  );
}
