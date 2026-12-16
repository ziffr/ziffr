"use client";
// The Workspace Export in three steps (GLOSSARY: Workspace Export): 1 Choose what goes in, by name; 2 Check what the file holds and what stays
// out and why; 3 Download. What is ticked lives here and in the form that posts it; the core decides again, against what the Owner sees,
// what the file holds (a ticked dashboard brings its Metrics there too). Only names the Owner may see are given to this component.
import { useEffect, useMemo, useState, useTransition } from "react";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ItemChooser, itemKey, tickItem, type ChooserSection } from "@/components/item-chooser";
import { signInAgainForExport } from "@/app/auth-actions";
import { checkExportSelection } from "@/app/settings/export/actions";
import { isActionError } from "@/lib/action-error";
import { cn } from "@/lib/utils";
import type { ExportItem, ExportPreview } from "@ziffr/core/workspace-export";

type Kind = ExportItem["kind"];
const SECTIONS: (ChooserSection & { kind: Kind })[] = [
  { kind: "dashboard", title: "Dashboards", one: "dashboard", open: true },
  { kind: "deck", title: "Decks", one: "deck", open: true },
  { kind: "workflow", title: "Workflows", one: "Workflow", open: true },
  { kind: "metric", title: "Metrics", one: "Metric" },
];
// A ticked dashboard or deck brings the Metrics it uses.
const BRINGERS = ["dashboard", "deck"];
const key = itemKey;
const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en")} ${n === 1 ? one : many}`;
const STORE = "ziffr-export-selection";
/** The three steps. `signedInRecently` decides whether the last button downloads or first asks for a new sign-in (a rule of the core, unchanged). */
export function WorkspaceExportFlow({ preview, signedInRecently }: { preview: ExportPreview; signedInRecently: boolean }) {
  const items = preview.items;
  const byKey = useMemo(() => new Map(items.map((i) => [key(i), i] as const)), [items]);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(items.map(key)));
  const [checked, setChecked] = useState<ExportPreview | null>(null);
  const [problem, setProblem] = useState("");
  const [pending, start] = useTransition();

  // After "Sign in again to download" the page comes back: the earlier ticks are restored, never anything that is no longer there.
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(STORE) ?? "null");
      if (Array.isArray(saved)) setChosen(new Set(saved.filter((k): k is string => typeof k === "string" && byKey.has(k))));
    } catch { /* nothing saved */ }
  }, [byKey]);
  useEffect(() => { try { sessionStorage.setItem(STORE, JSON.stringify([...chosen])); } catch { /* private mode */ } }, [chosen]);

  const left = items.filter((i) => !chosen.has(key(i)));
  const all = chosen.size === items.length;
  const selection = useMemo(() => {
    const ids = (k: Kind) => items.filter((i) => i.kind === k && chosen.has(key(i))).map((i) => i.id);
    return { metrics: ids("metric"), dashboards: ids("dashboard"), decks: ids("deck"), workflows: ids("workflow") };
  }, [items, chosen]);
  // Everything ticked is today's full export: nothing is sent to narrow it.
  const selectionText = all ? "" : JSON.stringify(selection);

  const check = () => start(async () => {
    setProblem("");
    const r = await checkExportSelection(all ? undefined : selection);
    if (isActionError(r) || "error" in r) { setProblem((r as { error: string }).error); return; }
    setChecked(r as ExportPreview);
    setStep(2);
    window.scrollTo({ top: 0 });
  });

  const names = left.slice(0, 4).map((i) => i.name);
  const summary = (
    <div className="space-y-3">
      <div><div className="text-3xl font-semibold tabular-nums">{chosen.size.toLocaleString("en")}</div><div className="text-muted-foreground">of {items.length.toLocaleString("en")} items chosen</div></div>
      <div className="border-t border-border pt-3">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Left out by you</h3>
        {left.length ? <ul className="mt-1">{names.map((n, i) => <li key={i} className="truncate">{n}</li>)}{left.length > names.length && <li className="text-muted-foreground">and {left.length - names.length} more</li>}</ul> : <p className="text-muted-foreground">Nothing so far.</p>}
      </div>
      <p className="text-muted-foreground">Themes and people always go in. What cannot travel is shown in the next step.</p>
    </div>
  );

  const steps = ["Choose", "Check", "Download"];
  return (
    <div className="space-y-5 pb-4">
      <ol className="flex gap-6 border-b border-border" aria-label="Steps">
        {steps.map((t, i) => (
          <li key={t} aria-current={step === i + 1 ? "step" : undefined} className={cn("-mb-px flex items-center gap-2 border-b-2 py-2 text-sm", step === i + 1 ? "border-foreground font-medium text-foreground" : "border-transparent text-muted-foreground")}>
            <span className="tabular-nums font-semibold">{step > i + 1 ? "✓" : i + 1}</span>{t}
          </li>
        ))}
      </ol>

      {step === 1 && (
        <div className="grid gap-8 2xl:grid-cols-[minmax(0,1fr)_18rem]">
          <div className="min-w-0 space-y-4">
            <p className="text-muted-foreground">Choose what goes into the file. Everything is ticked to start. A dashboard brings the Metrics it uses, and says so.</p>
            <ItemChooser items={items} sections={SECTIONS} chosen={chosen} onChange={setChosen} bringers={BRINGERS} searchHint="Find a Metric or dashboard" />
            <p className="text-sm text-muted-foreground">Always in the file: {plural(preview.always.themes.length, "Theme", "Themes")} and {plural(preview.always.people.length, "person", "people")} (as invitations that send nothing).</p>
          </div>
          <aside aria-label="Your file" className="hidden self-start rounded-[var(--radius-card)] border border-border bg-card p-4 2xl:sticky 2xl:top-4 2xl:block">
            <h2 className="mb-3 text-base font-semibold">Your file</h2>
            {summary}
            {problem && <p role="alert" className="mt-3 text-destructive">{problem}</p>}
            <Button type="button" className="mt-4 min-h-11 w-full" disabled={pending || chosen.size === 0} onClick={check}>Check the file</Button>
          </aside>
          <div className="sticky bottom-0 z-20 -mx-4 flex items-center gap-3 border-t border-border bg-card px-4 py-3 max-md:bottom-[calc(3.25rem+1px+env(safe-area-inset-bottom))] 2xl:hidden">
            <div className="min-w-0 flex-1"><b className="tabular-nums">{chosen.size.toLocaleString("en")}</b> of {items.length.toLocaleString("en")} chosen<div className="truncate text-sm text-muted-foreground">{left.length ? `${left.length.toLocaleString("en")} left out by you` : "Everything is in"}</div>{problem && <div role="alert" className="text-sm text-destructive">{problem}</div>}</div>
            <Button type="button" className="min-h-11" disabled={pending || chosen.size === 0} onClick={check}>Check the file</Button>
          </div>
        </div>
      )}

      {step === 2 && checked && (
        <div className="max-w-2xl space-y-5">
          <h2 className="text-lg font-semibold">This is what the file will hold</h2>
          {checked.leftOut.length > 0 && (
            <section aria-labelledby="cannot-h" className="space-y-2">
              <h3 id="cannot-h" className="text-base font-semibold">What cannot travel, and why</h3>
              <ul className="divide-y divide-border rounded-[var(--radius-card)] border border-amber-500/40 bg-amber-500/5">
                {checked.leftOut.map((l, i) => <li key={i} className="px-4 py-3"><span className="font-medium">{l.what}: {l.name}.</span> <span className="text-muted-foreground">{l.why}</span></li>)}
              </ul>
            </section>
          )}
          <section className="space-y-2 rounded-[var(--radius-card)] border border-border bg-card p-4">
            <h3 className="text-base font-semibold">In the file</h3>
            <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
              {([["metric", "Metric", "Metrics"], ["dashboard", "dashboard", "dashboards"], ["deck", "deck", "decks"], ["workflow", "Workflow", "Workflows"], ["theme", "Theme", "Themes"], ["person", "person to invite", "people to invite"], ["group", "Group", "Groups"], ["share", "Share", "Shares"]] as const).map(([k, one, many]) => <li key={k}>{plural(checked.counts[k], one, many)}</li>)}
            </ul>
            <p className="text-muted-foreground">With every value, Target Series point and Projection of those Metrics.</p>
          </section>
          <section className="rounded-[var(--radius-card)] border border-border bg-card">
            <h3 className="p-4 pb-2 text-base font-semibold">{left.length ? `Left out by you (${left.length.toLocaleString("en")})` : "Left out by you"}</h3>
            {left.length === 0 ? <p className="px-4 pb-4 text-muted-foreground">You chose everything.</p> : (
              <ul className="max-h-96 divide-y divide-border overflow-y-auto border-t border-border">
                {left.map((i) => (
                  <li key={key(i)} className="flex min-h-11 items-center gap-3 px-4 py-2">
                    <span className="min-w-0 flex-1 [overflow-wrap:anywhere]"><span className="font-medium">{i.name}</span> <span className="text-muted-foreground">{SECTIONS.find((k) => k.kind === i.kind)!.one}, you unticked it</span></span>
                    <Button type="button" variant="outline" className="min-h-11" onClick={() => { setChosen((p) => tickItem(p, items, BRINGERS, i, true)); setChecked(null); setStep(1); }}>Add it back</Button>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <div className="flex gap-3 rounded-[var(--radius-card)] border border-amber-500/40 bg-amber-500/10 p-4">
            <Lock aria-hidden className="mt-0.5 size-4 shrink-0" />
            <p><strong className="font-medium">Keep the file private.</strong> It holds every value in the clear, as private as the Workspace is. People are in it as invitations that send nothing until the new Owner chooses to. Delete the file once you have used it.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button type="button" variant="outline" className="min-h-11" onClick={() => setStep(1)}>Back</Button>
            <Button type="button" className="min-h-11" onClick={() => { setStep(3); window.scrollTo({ top: 0 }); }}>Continue to the download</Button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="max-w-2xl space-y-5">
          <h2 className="text-lg font-semibold">Download the file</h2>
          <div className="space-y-3 rounded-[var(--radius-card)] border border-border bg-card p-4">
            <p>{checked ? `${plural(checked.counts.metric, "Metric", "Metrics")}, ${plural(checked.counts.dashboard, "dashboard", "dashboards")}, ${plural(checked.counts.deck, "deck", "decks")} and ${plural(checked.counts.workflow, "Workflow", "Workflows")}` : "Your choice"}, with their values. The file is made while you download it and is not kept by Ziffr.</p>
            {signedInRecently
              ? <form method="post" action="/settings/export/download"><input type="hidden" name="selection" value={selectionText} /><Button type="submit" className="min-h-11">Download the Workspace Export</Button></form>
              : <><p className="text-muted-foreground">A Workspace Export asks for a sign-in from the last 10 minutes. Sign in again, and you come back here with your choice kept.</p><form action={signInAgainForExport}><Button type="submit" className="min-h-11">Sign in again to download</Button></form></>}
          </div>
          <div className="space-y-2 rounded-[var(--radius-card)] border border-border bg-card p-4">
            <h3 className="text-base font-semibold">Next: bring it into the other Ziffr</h3>
            <ol className="list-decimal space-y-1 pl-5">
              <li>Open the Ziffr you are moving to and sign in.</li>
              <li>Choose <b>New Workspace</b>, then <b>From a Workspace Export</b>.</li>
              <li>Pick this file. You see what it holds before anything is made.</li>
            </ol>
          </div>
          <div className="space-y-2 rounded-[var(--radius-card)] border border-border bg-card p-4">
            <h3 className="text-base font-semibold">Afterwards, make these again</h3>
            <p className="text-muted-foreground">They cannot be in a file, so nothing stops working by surprise later.</p>
            <ul className="list-disc space-y-1 pl-5"><li>Feed Keys: open each Feed and make a new key where you use it.</li><li>Connector links, such as Slack or Teams: connect them again in Settings.</li><li>Webhooks and Access Keys: make new ones where you need them.</li></ul>
          </div>
          <Button type="button" variant="outline" className="min-h-11" onClick={() => { setChecked(null); setStep(1); }}>Export another selection</Button>
        </div>
      )}
    </div>
  );
}
