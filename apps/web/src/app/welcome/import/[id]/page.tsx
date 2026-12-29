// The progress page of an import (spec 0040, ticket 9; GLOSSARY: Workspace Export): where the job is, what it made, and
// at the end either the new Workspace or the first problem of the file with its line. Only the person who started it.
// Everything shown from the file (the Workspace's name, a problem naming a Metric) is text, escaped by the page.
import { notFound, redirect } from "next/navigation";
import { personFor, sessionUser } from "@/lib/auth";
import { importStatus } from "@ziffr/core/workspace-import";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { openImported } from "@/app/workspace-import-actions";
import { Refresh } from "./refresh";
import { DesktopOnly } from "@/components/desktop-only";

const COUNTS: [string, string][] = [["groups", "Groups"], ["themes", "Themes"], ["looks", "App Looks"], ["people", "People, kept as invitations"], ["metrics", "Metrics"], ["totals", "Totals"], ["values", "Values"], ["targets", "Target Series points"], ["projections", "Projections"], ["dashboards", "Dashboards"], ["decks", "Decks"], ["workflows", "Workflows"], ["shares", "Shares"], ["approvals", "Values waiting for an Approval"], ["valuesKeptOut", "Values left out of every number, as before"], ["decisions", "Decided Approvals"], ["snapshots", "Snapshots"]];

export default async function ImportProgress({ params }: { params: Promise<{ id: string }> }) {
  const user = await sessionUser();
  if (!user) redirect("/login");
  const job = await importStatus(await personFor(user), (await params).id);
  if (!job) notFound();
  const running = job.status !== "done" && job.status !== "failed" && job.status !== "stopped";
  const shown = COUNTS.filter(([k]) => Number((job.counts as Record<string, number>)[k] ?? 0) > 0);
  return (
    <div className="layout-reading md:py-4">
      {running && <Refresh />}
      <PageHeader title={job.status === "done" ? "Your Workspace is ready" : job.status === "failed" ? "The import did not work" : job.status === "stopped" ? "The import stopped" : "Importing a Workspace"} keepOnPhone sub={<>
        {job.status === "failed" ? "Nothing was kept: no Workspace and no key were left behind." : job.status === "done" ? "Everything the file holds is in a new Workspace, sealed under its own key." : `${job.status === "uploading" ? "Receiving the file" : job.status === "checking" ? "Checking the whole file first" : "Writing the Workspace"}. You can leave this page open or come back to it.`}
      </>} />
      <DesktopOnly path={`/welcome/import/${job.id}`} />
      {job.workspaceName && <p className="mb-3 text-sm">Workspace: <strong>{job.workspaceName}</strong></p>}
      {running && (
        <div className="space-y-2 text-sm" aria-live="polite">
          <p>{job.step}</p>
          <progress className="w-full" max={job.recordsTotal ?? undefined} value={job.recordsTotal ? job.recordsDone : undefined} aria-label="Records read">{job.recordsDone}</progress>
          <p className="text-muted-foreground">{job.recordsDone.toLocaleString("en")}{job.recordsTotal ? ` of ${job.recordsTotal.toLocaleString("en")}` : ""} lines read</p>
        </div>
      )}
      {(job.status === "failed" || job.status === "stopped") && <p role="alert" className="rounded-[var(--radius-card)] border border-destructive/40 p-3 text-sm">{job.problem}</p>}
      {job.status === "done" && (
        <div className="space-y-3 text-sm">
          <ul className="space-y-1">{shown.map(([k, label]) => <li key={k}>{Number((job.counts as Record<string, number>)[k]).toLocaleString("en")} {label}</li>)}</ul>
          {(job.counts.derivedValuesSkipped ?? 0) > 0 && <p className="text-muted-foreground">{job.counts.derivedValuesSkipped} values of computed Metrics were not imported: Ziffr computes them again.</p>}
          {(job.counts.futureValuesSkipped ?? 0) > 0 && <p className="text-muted-foreground">{job.counts.futureValuesSkipped} {job.counts.futureValuesSkipped === 1 ? "value" : "values"} of periods that have not begun could not be imported: only forecasts are taken ahead of time, up to 8 periods.</p>}
          {(job.counts.valuesOutsideRange ?? 0) > 0 && <p className="text-muted-foreground">{job.counts.valuesOutsideRange} restored values lie outside the allowed range of their Metric. They were put back as they were.</p>}
          {(job.counts.deckMetricsLeftOut ?? 0) > 0 && <p className="text-muted-foreground">{job.counts.deckMetricsLeftOut} {job.counts.deckMetricsLeftOut === 1 ? "Metric is" : "Metrics are"} not on the slides of an imported deck: a deck has a largest size. The Metrics themselves were imported.</p>}
          {(job.counts.rangesLeftOut ?? 0) > 0 && <p className="text-muted-foreground">{job.counts.rangesLeftOut} allowed {job.counts.rangesLeftOut === 1 ? "range was" : "ranges were"} left off: a Total takes none, or the range did not fit the Metric&apos;s own targets. You can set them again on the Metrics.</p>}
          {(job.counts.ratingTargetsLeftOut ?? 0) > 0 && <p className="text-muted-foreground">{job.counts.ratingTargetsLeftOut} {job.counts.ratingTargetsLeftOut === 1 ? "target" : "targets"} of Ratings could not be kept: a Rating has one Step to reach, not a target for each period. You can set it again on the Rating.</p>}
          {(job.counts.tagsLeftOut ?? 0) > 0 && <p className="text-muted-foreground">{job.counts.tagsLeftOut} Tags did not fit a limit and were left off.</p>}
          {(job.counts.approvalsLeftOut ?? 0) > 0 && <p className="text-muted-foreground">{job.counts.approvalsLeftOut} waiting {job.counts.approvalsLeftOut === 1 ? "Approval was" : "Approvals were"} not brought in because the period is locked: {job.counts.approvalsLeftOut === 1 ? "that value now counts" : "those values now count"}.</p>}
          {(job.counts.figuresLeftOut ?? 0) > 0 && <p className="text-muted-foreground">{job.counts.figuresLeftOut} {job.counts.figuresLeftOut === 1 ? "number of a Total was" : "numbers of Totals were"} left out of Snapshots: the file does not say what {job.counts.figuresLeftOut === 1 ? "it" : "they"} added up, or not every Metric of it is here.</p>}
          {(job.counts.decisionsLeftOut ?? 0) > 0 && <p className="text-muted-foreground">{job.counts.decisionsLeftOut} decided {job.counts.decisionsLeftOut === 1 ? "Approval was" : "Approvals were"} not brought in.</p>}
          {(job.counts.snapshotsLeftOut ?? 0) > 0 && <p className="text-muted-foreground">{job.counts.snapshotsLeftOut} {job.counts.snapshotsLeftOut === 1 ? "Snapshot was" : "Snapshots were"} not brought in: nothing of it belongs to this import, it is too old or too large, or the dashboard keeps no more.</p>}
          <p className="text-muted-foreground">The people of the file are on the Team page as invitations that have not been sent. Metrics are yours; they pass to the people who owned them when those join. Decks are laid out when you first open them.</p>
          <form action={openImported}><input type="hidden" name="id" value={job.id} /><Button type="submit" className="w-full">Open the Workspace</Button></form>
        </div>
      )}
      {job.status === "failed" && <p className="mt-4 text-sm"><Link className="underline" href="/welcome/import">Try another file</Link></p>}
    </div>
  );
}
