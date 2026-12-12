"use client";
// The upload form of the Showcase Partner's screen (GLOSSARY: Showcase File, Showcase Builder): choose a Showcase and a file, check
// it or check and build it, read each mistake with its path, then follow the build until it is done. Everything the server sends
// back is shown as text, never as HTML.
import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { jobStateAction, uploadShowcaseAction, type JobState, type UploadState } from "./actions";

/** The most bytes the browser may send; the same as the cap in actions.ts (a "use server" file may export only functions). */
const MOST_BYTES = 3_900_000;
const WORDS: Record<string, string> = { queued: "Waiting its turn", running: "Building", done: "Done", failed: "Failed", cancelled: "Cancelled" };

/** Follows one job every three seconds until it is no longer waiting or running. */
function JobFollow({ partner, id, showcase }: { partner: string; id: string; showcase: string }) {
  const [job, setJob] = useState<JobState | null>(null);
  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      const next = await jobStateAction(partner, id);
      if (stop) return;
      setJob(next);
      if ("failure" in next || (next.state !== "queued" && next.state !== "running")) return;
      timer = setTimeout(tick, 3000);
    };
    void tick();
    return () => { stop = true; clearTimeout(timer); };
  }, [partner, id]);
  if (!job) return <p className="text-sm text-muted-foreground">Starting…</p>;
  if ("failure" in job) return <p className="text-sm text-destructive">{job.failure}</p>;
  return (
    <div className="space-y-1 text-sm" role="status" aria-live="polite" data-testid="job-state">
      <p className="font-medium">{WORDS[job.state] ?? job.state}: {job.step}</p>
      {(job.state === "queued" || job.state === "running") && <p className="text-muted-foreground">{job.done} of {job.total}</p>}
      {job.error && <p className="text-destructive">{job.error}</p>}
      {job.state === "done" && <Link href={`/showcase/partner?${new URLSearchParams({ partner, showcase })}`} className="inline-flex min-h-11 items-center underline underline-offset-2 md:min-h-8">Open {showcase}: words and visits</Link>}
    </div>
  );
}

/** The form: a Showcase, a file, two buttons, the mistakes and the build. */
export function UploadForm({ partner, showcases }: { partner: string; showcases: string[] }) {
  const [state, act, pending] = useActionState<UploadState, FormData>(uploadShowcaseAction, {});
  const [big, setBig] = useState(false);
  return (
    <form action={act} className="space-y-3">
      <input type="hidden" name="partner" value={partner} />
      <label className="block text-sm"><span className="mb-1 block font-medium">Showcase</span>
        <NativeSelect name="name" required className="w-full [&_select]:h-11 md:[&_select]:h-9">
          {showcases.map((n) => <NativeSelectOption key={n} value={n}>{n}</NativeSelectOption>)}
        </NativeSelect>
      </label>
      <label className="block text-sm"><span className="mb-1 block font-medium">Showcase File (a zip of your folder, or a JSON bundle)</span>
        <input type="file" name="file" required accept=".zip,.json,application/zip,application/json" onChange={(e) => setBig((e.target.files?.[0]?.size ?? 0) > MOST_BYTES)} className="block min-h-11 w-full text-base" />
      </label>
      {big && <p className="text-sm text-destructive">That file is too big for the browser (3.9 MB). Send it with the Showcase command, which takes up to 5 MB.</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" name="intent" value="check" variant="outline" disabled={pending || big} className="min-h-11 md:min-h-8">{pending ? "Working…" : "Check only"}</Button>
        <Button type="submit" name="intent" value="build" disabled={pending || big} className="min-h-11 md:min-h-8">{pending ? "Working…" : "Check and build"}</Button>
      </div>
      <div role="status" aria-live="polite" className="space-y-2">
        {state.error && <p className="text-sm text-destructive">{state.error}</p>}
        {state.message && <p className="text-sm text-muted-foreground">{state.message}</p>}
        {state.lines && state.lines.length > 0 && (
          <ul className="space-y-2" data-testid="mistakes">
            {state.lines.map((l, i) => (
              <li key={i} className="rounded-[var(--radius-card)] border border-border p-3 text-sm [overflow-wrap:anywhere]">
                <p className="font-mono">{l.path}</p>
                <p className="mt-0.5">{l.message}</p>
                {l.allowed && <p className="mt-0.5 text-muted-foreground">Allowed: {l.allowed}</p>}
                <p className="mt-0.5 text-muted-foreground">{l.fix}</p>
              </li>
            ))}
          </ul>
        )}
        {state.more ? <p className="text-sm text-muted-foreground">And {state.more} more. Fix these first and check again.</p> : null}
      </div>
      {state.job && <JobFollow key={state.job.id} partner={partner} id={state.job.id} showcase={state.job.showcase} />}
    </form>
  );
}
