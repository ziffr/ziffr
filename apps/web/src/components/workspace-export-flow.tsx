"use client";
// The Workspace Export in three steps (GLOSSARY: Workspace Export): 1 Choose what goes in, by name; 2 Check what the file holds and what stays
// out and why; 3 Download. What is ticked lives here and in the form that posts it; the core decides again, against what the Owner sees,
// what the file holds (a ticked dashboard brings its Metrics there too). Only names the Owner may see are given to this component.
import { useEffect, useMemo, useState, useTransition } from "react";
import { ChevronRight, Lock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { signInAgainForExport } from "@/app/auth-actions";
import { checkExportSelection } from "@/app/settings/export/actions";
import { agoText, periodText } from "@/lib/export-list";
import { isActionError } from "@/lib/action-error";
import { cn } from "@/lib/utils";
import type { ExportItem, ExportPreview } from "@ziffr/core/workspace-export";

type Kind = ExportItem["kind"];
const KINDS: { kind: Kind; title: string; one: string }[] = [
  { kind: "dashboard", title: "Dashboards", one: "dashboard" },
  { kind: "deck", title: "Decks", one: "deck" },
  { kind: "workflow", title: "Workflows", one: "Workflow" },
  { kind: "metric", title: "Metrics", one: "Metric" },
];
const key = (i: { kind: Kind; id: number }) => `${i.kind}:${i.id}`;
const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en")} ${n === 1 ? one : many}`;
const STORE = "ziffr-export-selection";
// A Tag's list with more rows than this starts folded; a long list shows this many rows at a time.
const FOLD_OVER = 8;
const PAGE = 50;
type Filter = "all" | "data" | "none";
const hasData = (i: ExportItem) => (i.values ?? 0) > 0;

/** The three steps. `signedInRecently` decides whether the last button downloads or first asks for a new sign-in (a rule of the core, unchanged). */
export function WorkspaceExportFlow({ preview, signedInRecently }: { preview: ExportPreview; signedInRecently: boolean }) {
  const items = preview.items;
  const byKey = useMemo(() => new Map(items.map((i) => [key(i), i] as const)), [items]);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(items.map(key)));
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Record<Kind, boolean>>({ dashboard: true, deck: true, workflow: true, metric: false });
  const [filter, setFilter] = useState<Filter>("all");
  const [groupOpen, setGroupOpen] = useState<Record<string, boolean>>({});
  const [limit, setLimit] = useState(PAGE);
  // The time is read in the browser, after the page is shown, so the server's clock never decides what "3 days ago" says.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => setNow(Date.now()), []);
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

  // Which ticked dashboard or deck needs each Metric: such a Metric stays ticked while that one is.
  const neededBy = useMemo(() => {
    const m = new Map<number, string[]>();
    for (const i of items) if ((i.kind === "dashboard" || i.kind === "deck") && chosen.has(key(i))) for (const id of i.uses ?? []) (m.get(id) ?? m.set(id, []).get(id)!).push(i.name);
    return m;
  }, [items, chosen]);

  const tick = (it: ExportItem, on: boolean) => setChosen((prev) => {
    const next = new Set(prev);
    if (on) {
      next.add(key(it));
      for (const id of it.uses ?? []) next.add(`metric:${id}`);
    } else if (!(it.kind === "metric" && neededBy.has(it.id))) next.delete(key(it));
    return next;
  });
  const setMany = (list: ExportItem[], on: boolean) => setChosen((prev) => {
    const next = new Set(prev);
    if (on) for (const it of list) { next.add(key(it)); for (const id of it.uses ?? []) next.add(`metric:${id}`); }
    else {
      for (const it of list) if (it.kind !== "metric") next.delete(key(it));
      // Dashboards and decks first, so the Metrics they needed are free again.
      const needed = new Set<number>();
      for (const i of items) if ((i.kind === "dashboard" || i.kind === "deck") && next.has(key(i))) for (const id of i.uses ?? []) needed.add(id);
      for (const it of list) if (it.kind === "metric" && !needed.has(it.id)) next.delete(key(it));
    }
    return next;
  });

  const text = query.trim().toLowerCase();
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
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" className="min-h-11" onClick={() => setMany(items, true)}>Select all</Button>
              <Button type="button" variant="outline" className="min-h-11" onClick={() => setMany(items, false)}>Select none</Button>
              <Input type="search" aria-label="Find by name" placeholder="Find a Metric or dashboard" value={query} onChange={(e) => { setQuery(e.target.value); setLimit(PAGE); }} className="min-h-11 min-w-48 flex-1 text-base" />
            </div>
            <div className="divide-y divide-border rounded-[var(--radius-card)] border border-border bg-card">
              {KINDS.map(({ kind, title }) => {
                const list = items.filter((i) => i.kind === kind);
                // The chips only narrow what is listed; what is ticked never changes with them.
                const shown = list.filter((i) => (!text || i.name.toLowerCase().includes(text)) && (kind !== "metric" || filter === "all" || (filter === "data") === hasData(i)));
                if (!list.length || (text && !shown.length)) return null;
                const n = list.filter((i) => chosen.has(key(i))).length;
                const groups = kind === "metric" ? [...new Set(shown.map((i) => i.group ?? ""))].sort((a, b) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b))) : [""];
                return (
                  <details key={kind} open={open[kind] || Boolean(text)} onToggle={(e) => { const o = (e.currentTarget as HTMLDetailsElement).open; if (!text) setOpen((p) => (p[kind] === o ? p : { ...p, [kind]: o })); }} className="group/sec">
                    <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-4 py-2 [&::-webkit-details-marker]:hidden">
                      <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground transition-transform group-open/sec:rotate-90" />
                      <h2 className="text-base font-semibold">{title}</h2>
                      <span className="ml-auto whitespace-nowrap text-muted-foreground tabular-nums">{n.toLocaleString("en")} of {list.length.toLocaleString("en")} chosen</span>
                    </summary>
                    <div className="flex gap-1 px-2 pb-1">
                      <Button type="button" variant="ghost" className="min-h-11" onClick={() => setMany(shown, true)}>All {title.toLowerCase()}</Button>
                      <Button type="button" variant="ghost" className="min-h-11" onClick={() => setMany(shown, false)}>None</Button>
                    </div>
                    {kind === "metric" && (
                      <div role="group" aria-label="Show Metrics" className="flex flex-wrap gap-2 px-4 pb-2">
                        {([["all", "All", list.length], ["data", "With data", list.filter(hasData).length], ["none", "No data yet", list.filter((i) => !hasData(i)).length]] as const).map(([f, label, count]) => (
                          <button key={f} type="button" aria-pressed={filter === f} onClick={() => { setFilter(f); setLimit(PAGE); }} className={cn("inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm", filter === f ? "border-foreground bg-foreground text-background" : "border-border bg-card hover:bg-muted")}>{label}<span className="tabular-nums opacity-70">{count.toLocaleString("en")}</span></button>
                        ))}
                      </div>
                    )}
                    {kind === "metric" && !shown.length && <p className="px-4 pb-4 text-muted-foreground">No Metric matches.</p>}
                    {kind === "metric" && shown.length > 0 && <div aria-hidden className="hidden grid-cols-[1.25rem_minmax(0,1fr)_4.5rem_6rem_9rem] gap-3 border-y border-border bg-muted/40 px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground md:grid"><span /><span>Name</span><span className="text-right">Values</span><span>Newest</span><span>Loaded</span></div>}
                    {groups.map((g) => {
                      const inGroup = kind === "metric" ? shown.filter((i) => (i.group ?? "") === g) : shown;
                      const ofGroup = kind === "metric" ? list.filter((i) => (i.group ?? "") === g) : list;
                      // Rows already used by the groups before this one, so a long list shows PAGE rows in all, not PAGE of each Tag.
                      const before = kind === "metric" ? groups.slice(0, groups.indexOf(g)).reduce((sum, h) => sum + shown.filter((i) => (i.group ?? "") === h).length, 0) : 0;
                      const rows = kind === "metric" ? inGroup.slice(0, Math.max(0, limit - before)) : inGroup;
                      const ticked = ofGroup.filter((i) => chosen.has(key(i))).length;
                      const row = (i: ExportItem) => {
                        const by = i.kind === "metric" ? neededBy.get(i.id) : undefined;
                        const loaded = now === null ? null : agoText(i.lastLoadedAt, now);
                        const newest = periodText(i.lastPeriod);
                        return (
                          <label key={key(i)} className="grid min-h-11 cursor-pointer grid-cols-[1.25rem_minmax(0,1fr)] items-start gap-x-3 px-4 py-2 hover:bg-muted/50 md:min-h-10 md:items-center md:py-1.5 md:data-[metric=true]:grid-cols-[1.25rem_minmax(0,1fr)_4.5rem_6rem_9rem]" data-metric={i.kind === "metric"}>
                            <NativeCheckbox checked={chosen.has(key(i))} disabled={Boolean(by)} onChange={(e) => tick(i, e.target.checked)} className="mt-0.5 size-5 md:mt-0" />
                            <span className="min-w-0">
                              <span className="[overflow-wrap:anywhere] font-medium">{i.name}</span>
                              {by && <span className="ml-2 text-sm font-medium text-emerald-700 dark:text-emerald-400">needed by {by.slice(0, 2).join(", ")}{by.length > 2 ? ` and ${by.length - 2} more` : ""}</span>}
                              {(i.kind === "dashboard" || i.kind === "deck") && <span className="block text-sm text-muted-foreground">{(i.uses?.length ?? 0) === 1 ? "1 Metric comes" : `${i.uses?.length ?? 0} Metrics come`} with it</span>}
                              {i.kind === "metric" && (hasData(i)
                                ? <span className="block text-sm text-muted-foreground md:hidden">{plural(i.values ?? 0, "value", "values")}{newest ? ` · last ${newest}` : ""}{loaded ? ` · loaded ${loaded}` : ""}</span>
                                : <span className="block md:hidden"><Badge variant="secondary">No data yet</Badge></span>)}
                            </span>
                            {i.kind === "metric" && (hasData(i)
                              ? <>
                                <span className="hidden text-right tabular-nums md:block">{(i.values ?? 0).toLocaleString("en")}</span>
                                <span className="hidden tabular-nums text-muted-foreground md:block">{newest ?? ""}</span>
                                <span className="hidden truncate text-muted-foreground md:block" title={i.lastLoadedAt ?? undefined}>{loaded ?? ""}</span>
                              </>
                              : <span className="hidden md:col-span-3 md:block"><Badge variant="secondary">No data yet</Badge></span>)}
                          </label>
                        );
                      };
                      if (kind !== "metric") return <div key={g}>{rows.map(row)}</div>;
                      if (!rows.length) return null;
                      const isOpen = groupOpen[g] ?? ofGroup.length <= FOLD_OVER;
                      return (
                        <details key={g} open={isOpen || Boolean(text)} onToggle={(e) => { const o = (e.currentTarget as HTMLDetailsElement).open; if (!text) setGroupOpen((p) => (p[g] ?? ofGroup.length <= FOLD_OVER) === o ? p : { ...p, [g]: o }); }} className="group/tag border-t border-border first:border-t-0">
                          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-4 py-1 [&::-webkit-details-marker]:hidden">
                            <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground transition-transform group-open/tag:rotate-90" />
                            <h3 className="min-w-0 flex-1 truncate text-xs font-semibold uppercase tracking-wide text-muted-foreground">{g || "Without a Tag"}</h3>
                            <span className="whitespace-nowrap text-sm text-muted-foreground tabular-nums">{ticked.toLocaleString("en")} of {ofGroup.length.toLocaleString("en")} chosen</span>
                          </summary>
                          {rows.map(row)}
                        </details>
                      );
                    })}
                    {kind === "metric" && shown.length > limit && (
                      <div className="flex items-center gap-3 border-t border-border px-4 py-2">
                        <Button type="button" variant="outline" className="min-h-11" onClick={() => setLimit((l) => l + PAGE)}>Show {Math.min(PAGE, shown.length - limit)} more</Button>
                        <span className="text-sm text-muted-foreground tabular-nums">{limit.toLocaleString("en")} of {shown.length.toLocaleString("en")} shown</span>
                      </div>
                    )}
                  </details>
                );
              })}
            </div>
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
                    <span className="min-w-0 flex-1 [overflow-wrap:anywhere]"><span className="font-medium">{i.name}</span> <span className="text-muted-foreground">{KINDS.find((k) => k.kind === i.kind)!.one}, you unticked it</span></span>
                    <Button type="button" variant="outline" className="min-h-11" onClick={() => { tick(i, true); setChecked(null); setStep(1); }}>Add it back</Button>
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
