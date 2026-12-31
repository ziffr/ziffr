"use client";
// Automation Templates beside the send screen (spec 0043, GLOSSARY: Automation Template, Feed, Feed Key): a right-hand slide-in
// where the person chooses one n8n workflow (TemplatePicker) or takes the Make blueprint, answers its questions and downloads it, plus the Zapier copy blocks (a switch picks the tool). The person picks the Metrics
// and the Feed by name here; the download itself is the existing server action (the core checks who may and that the
// Metrics are theirs to change). A new Feed Key made on the way is
// written into the file (and shown once), so the screen says to keep the file private. Owners and Admins only.
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { matching, TickAll } from "@/components/tick-all";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { SheetSetUpRows } from "@/components/sheet-set-up-rows";
import { CopyButton } from "@/components/copy-button";
import { TemplateNextSteps } from "@/components/template-next-steps";
import { FillFromZapier } from "@/components/fill-from-zapier";
import { AutomationHere, type Made } from "@/components/fill-from-n8n";
import { StarterSheetLinks } from "@/components/starter-sheet-links";
import { save } from "@/lib/save-file";
import { TemplatePicker } from "@/components/template-picker";
import { TemplateSheetFields, SheetStillOpen, NO_SHEET } from "@/components/template-sheet-fields";
import type { FeedTemplateInfo } from "@ziffr/core/feed-template-download";
import type { MakeTemplateInfo } from "@ziffr/core/make-blueprint";
import { downloadFeedTemplate } from "@/app/feed-template-actions";

/** What the list of templates shows of one (from the core's `feedTemplates`). */
export type TemplateInfo = FeedTemplateInfo;
/** A Metric the panel can tick, with its period. */
export type PanelMetric = { id: number; name: string; period: string };

/** The tools the panel switches between. */
type Tool = "n8n" | "make" | "zapier";
const TOOLS: { id: Tool; label: string }[] = [{ id: "n8n", label: "n8n" }, { id: "make", label: "Make" }, { id: "zapier", label: "Zapier" }];

/** Why a download cannot start yet, in plain words, or null when it can: no mute disabled button. */
export function downloadBlocker({ ticked, feed, newName }: { ticked: number; feed: string; newName: string }): string | null {
  if (ticked === 0) return "Tick at least one Metric.";
  if (ticked > 200) return `One download takes 200 Metrics: untick ${ticked - 200}.`;
  if (!feed && !newName.trim()) return "Name the new Feed.";
  return null;
}

/** Why this template cannot fill the ticked Metrics, in plain words, or null when it can. */
export function periodBlocker(t: TemplateInfo, chosen: PanelMetric[]): string | null {
  if (t.figures.length > 0) {
    const none = chosen.find((m) => !t.figures.some((f) => !f.period || f.period === m.period));
    if (none) return `Not for “${none.name}”: it needs a ${[...new Set(t.figures.map((f) => f.period))].join(" or ")}ly Metric.`;
    return chosen.length > t.figures.length ? `It fills ${t.figures.length} Metrics at most.` : null;
  }
  const other = t.period && chosen.find((m) => m.period !== t.period);
  return other ? `Not for “${other.name}”: it needs a ${t.period}ly Metric.` : null;
}

/** A name for a new Feed made from here: after the first ticked Metric, numbered when a Feed has that name already. */
function suggestedFeedName(metric: string | undefined, taken: string[]): string {
  const base = `${(metric ?? "Ziffr").slice(0, 100)} Feed`;
  let name = base;
  for (let i = 2; taken.includes(name); i++) name = `${base} ${i}`;
  return name;
}

const FIELD = "h-11 text-base md:h-9 md:text-sm";

/** The slide-in. `currentMetricId` is the Metric picked on the page: it is ticked until the person ticks others.
 * `initialTemplate` is chosen from the start, as after a Metric was made with one. `knownFeed` is a Feed just created,
 * with all the Metrics it has: with only ticked ones there, a new key reaches nothing more. */
export function TemplatesPanel({ open, onOpenChange, metrics, feeds, templates, makeTemplates, currentMetricId, defaultFeedId, initialTemplate, knownFeed }: { open: boolean; onOpenChange: (open: boolean) => void; metrics: PanelMetric[]; feeds: { id: string; name: string; metricCount?: number; hasKey?: boolean }[]; templates: TemplateInfo[]; makeTemplates: MakeTemplateInfo[]; currentMetricId: number | null; defaultFeedId: string | null; initialTemplate?: string; knownFeed?: { id: string; metricIds: number[] } }) {
  const [ticked, setTicked] = useState<number[] | null>(null);
  const [find, setFind] = useState("");
  // Never an existing Feed unasked: a key made for it would work for all its Metrics.
  const [feed, setFeed] = useState(defaultFeedId ?? "");
  const [typedName, setNewName] = useState<string | null>(null);
  // The Feed the last download used, kept in the list until the page brings it.
  const [madeFeed, setMadeFeed] = useState<{ id: string; name: string } | null>(null);
  // Null until the person ticks or unticks: then a key is made only for a Feed that has none, so a repeat download adds no second one.
  const [keyChoice, setMakeKey] = useState<boolean | null>(null);
  const [done, setDone] = useState<(Made & { template: string; tool: Tool; metricIds: number[]; login: string | null; rows: boolean }) | null>(null);
  const [pending, start] = useTransition();
  const [tool, setTool] = useState<Tool>("n8n");
  const [asking, setAsking] = useState(initialTemplate ?? "");
  // A Feed with all the Metrics it has: the one handed in, or one a download here made.
  const [known, setKnown] = useState(knownFeed);
  const [figures, setFigures] = useState<Record<number, string>>({});
  const [sheet, setSheet] = useState(NO_SHEET);
  // The Next steps sit under the Download buttons, and are brought into view when a download is done (they were off screen above the list).
  const stepsRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => { if (done) stepsRef.current?.scrollIntoView?.({ block: "start", behavior: "smooth" }); }, [done]);
  // A fast start: until the person ticks, the page's Metric (else the first one) is ticked.
  const first = metrics.find((m) => m.id === currentMetricId)?.id ?? metrics[0]?.id;
  const ids = ticked ?? (first === undefined ? [] : [first]);
  const choices: { id: string; name: string; metricCount?: number; hasKey?: boolean }[] = madeFeed && !feeds.some((f) => f.id === madeFeed.id) ? [...feeds, madeFeed] : feeds;
  const makeKey = keyChoice ?? !choices.find((f) => f.id === feed)?.hasKey;
  const newName = typedName ?? suggestedFeedName(metrics.find((m) => ids.includes(m.id))?.name, choices.map((f) => f.name));
  const blocker = downloadBlocker({ ticked: ids.length, feed, newName });
  const count = choices.find((f) => f.id === feed)?.metricCount;
  const nothingMore = count === 0 || (known?.id === feed && known.metricIds.every((i) => ids.includes(i)));
  // A Make template reads no system, so it has no figure, period, sheet or login of its own.
  const list: TemplateInfo[] = tool === "make" ? makeTemplates.map((t) => ({ ...t, group: "", period: null, figures: [], sheet: false, login: null })) : templates;
  const chosen = metrics.filter((m) => ids.includes(m.id));
  const toggle = (id: number, on: boolean) => setTicked(on ? [...ids, id] : ids.filter((i) => i !== id));
  const fitting = (t: TemplateInfo, m: PanelMetric) => t.figures.filter((f) => !f.period || f.period === m.period);
  // With one Metric and one figure that fits it there is nothing to choose.
  const figureOf = (t: TemplateInfo, m: PanelMetric) => {
    const fits = fitting(t, m);
    return fits.find((f) => f.setting === figures[m.id])?.setting ?? (chosen.length === 1 && fits.length === 1 ? fits[0].setting : "");
  };
  const download = (t: TemplateInfo) => start(async () => {
    const made = tool === "make" ? "make" : "n8n";
    try {
      const r = unwrap(await downloadFeedTemplate({
        template: t.id, tool: made, metrics: ids, feedId: feed || null, newFeedName: newName, makeKey,
        ...(t.figures.length ? { figures: Object.fromEntries(chosen.map((m) => [m.id, figureOf(t, m)])) } : {}),
        ...(t.sheet ? { sheet } : {}),
      })) as Made;
      save(r.fileName, r.workflow, "application/json");
      setDone({ ...r, template: t.id, tool: made, metricIds: ids, login: t.login, rows: t.rows });
      if (!feed) setKnown({ id: r.feed.id, metricIds: ids });
      else if (known?.id === feed) setKnown({ id: feed, metricIds: [...new Set([...known.metricIds, ...ids])] });
      // A repeat download uses the same Feed and leaves no second live key, unless the person ticks the box again.
      setMadeFeed(r.feed);
      setFeed(r.feed.id);
      setMakeKey(false);
    } catch (e) {
      toast.error("Nothing was made", { description: shown(e) });
    }
  });
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="gap-3 overflow-y-auto p-4">
        <SheetHeader className="p-0 pr-10">
          <SheetTitle>Templates</SheetTitle>
          <SheetDescription>{tool === "n8n" ? "Ready n8n workflows with this Ziffr\u2019s address in them." : tool === "make" ? "A Make scenario to import, with this Ziffr\u2019s address in it." : "Text to copy into a Zapier step, with this Ziffr\u2019s address in it."} Pick the Metrics and the Feed{tool === "zapier" ? ", then fill." : ", then download."}</SheetDescription>
        </SheetHeader>
        <div role="group" aria-label="Tool" className="flex gap-1">
          {TOOLS.map((t) => (
            <Button key={t.id} type="button" size="sm" variant={tool === t.id ? "default" : "outline"} aria-pressed={tool === t.id} className="min-h-11 flex-1" onClick={() => { setTool(t.id); setDone(null); }}>{t.label}</Button>
          ))}
        </div>
        <fieldset className="space-y-1 text-sm">
          <legend className="mb-1 text-xs font-medium">Metrics</legend>
          {metrics.length === 0 && <p className="text-muted-foreground">You have no Metric yet to send values to. <Link href="/metrics/new" className={buttonVariants({ variant: "link", size: "sm" })}>Create one</Link>, then download.</p>}
          {/* The most one download takes (DOWNLOAD_METRICS_MAX). */}
          <TickAll items={metrics} ticked={ids} onChange={setTicked} find={find} onFind={setFind} findLabel="Find a Metric" max={200} />
          <ul className="space-y-1">
            {matching(metrics, find).map((m) => (
              <li key={m.id}><label className="flex min-h-11 items-center gap-2"><Checkbox checked={ids.includes(m.id)} onCheckedChange={(v) => toggle(m.id, v === true)} /> <span className="min-w-0 break-words">{m.name}</span></label></li>
            ))}
          </ul>
          {metrics.length > 0 && ids.length === 0 && <p className="text-xs text-muted-foreground" role="status">Tick at least one Metric.</p>}
        </fieldset>
        {tool !== "zapier" && (
          <>
            <label className="grid gap-1 text-sm"><span className="text-xs font-medium">Feed</span>
              <NativeSelect value={feed} onChange={(e) => setFeed(e.target.value)} aria-label="Feed" className="w-full">
                {choices.map((f) => <NativeSelectOption key={f.id} value={f.id}>{f.name}</NativeSelectOption>)}
                <NativeSelectOption value="">A new Feed…</NativeSelectOption>
              </NativeSelect>
            </label>
            {!feed && <Input value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={120} placeholder="Name of the new Feed" aria-label="Name of the new Feed" className={FIELD} />}
            <div className="text-sm">
              <label className="flex min-h-11 items-center gap-2"><Checkbox checked={makeKey} onCheckedChange={(v) => setMakeKey(v === true)} /> Make a new Feed Key</label>
              <p className="text-xs text-muted-foreground">{makeKey ? "The key is written into the file. Whoever has the file can send values for this Feed\u2019s Metrics until you revoke the key." : "An existing key cannot be read back, so the file has none: you paste yours in yourself."}</p>
              {makeKey && feed && !nothingMore && <p className="text-xs font-medium" role="status">The key works for all Metrics of this Feed{count === undefined ? "" : ` (${count} now)`}, not only those ticked here. Choose A new Feed… to keep it to these.</p>}
            </div>
            {tool === "n8n" && feed && <ul className="divide-y divide-border text-sm"><SheetSetUpRows feedId={feed} /></ul>}
            {tool === "n8n" && <TemplatePicker required id="panel-template" value={asking} onChange={(id) => { setAsking(id); setDone(null); }} templates={templates} why={(t) => periodBlocker(t as TemplateInfo, chosen)} />}
            <ul className="divide-y divide-border">
              {(tool === "n8n" ? list.filter((t) => t.id === asking) : list).map((t) => {
                const not = periodBlocker(t, chosen);
                const asks = t.figures.length > 0 || t.sheet;
                const expanded = tool === "n8n" || (asks && asking === t.id);
                const unchosen = chosen.some((m) => t.figures.length > 0 && !figureOf(t, m));
                return (
                  <li key={t.id} className="py-2 text-sm">
                    <div className="flex items-center gap-3">
                      <span className="min-w-0 flex-1"><span className="font-medium">{t.label}</span><span className="block text-xs text-muted-foreground">{expanded ? t.reads : not ?? t.reads}</span></span>
                      {!expanded && <Button size="sm" variant="outline" className="max-md:h-11" disabled={pending || blocker !== null || not !== null} onClick={() => (asks ? setAsking(t.id) : download(t))} aria-label={`Download ${t.label}`}><Download aria-hidden /> Download</Button>}
                    </div>
                    {expanded && (
                      <div className="mt-2 space-y-2">
                        {t.figures.length > 0 && chosen.map((m) => (
                          <label key={m.id} className="grid gap-1"><span className="text-xs font-medium break-words">What fills {m.name}?</span>
                            <NativeSelect value={figureOf(t, m)} onChange={(e) => setFigures({ ...figures, [m.id]: e.target.value })} aria-label={`Figure for ${m.name}`} className="w-full">
                              <NativeSelectOption value="">Choose a figure…</NativeSelectOption>
                              {fitting(t, m).map((f) => <NativeSelectOption key={f.setting} value={f.setting}>{f.label}</NativeSelectOption>)}
                            </NativeSelect>
                          </label>
                        ))}
                        {t.sheet && <TemplateSheetFields templateId={t.id} value={sheet} onChange={setSheet} metrics={chosen} />}
                        {(not ?? blocker) && <p className="text-xs text-muted-foreground" role="status">{not ?? blocker}</p>}
                        <Button size="sm" className="w-full max-md:h-11" disabled={pending || blocker !== null || not !== null || unchosen} onClick={() => download(t)} aria-label={`Download ${t.label}`}><Download aria-hidden /> Download</Button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            {blocker && metrics.length > 0 && <p className="text-xs text-muted-foreground" role="status">{blocker} Then download.</p>}
          </>
        )}
        {tool === "zapier" && <FillFromZapier metrics={chosen} feeds={feeds} />}
        {done && (
          <div ref={stepsRef} className="scroll-mt-2 space-y-2 rounded-[var(--radius-control)] bg-muted p-3 text-xs" aria-live="polite">
            <p className="font-medium">Downloaded <code className="break-all">{done.fileName}</code> for the Feed &ldquo;{done.feed.name}&rdquo;.</p>
            <AutomationHere url={done.automationUrl} change={done.changeAddress} />
            {done.login && <p>Still to add in n8n: the other system&rsquo;s own login ({done.login}). Ziffr never sees it.</p>}
            <SheetStillOpen missing={done.whereMissing} />
            {done.rows && done.startSheet && <StarterSheetLinks startSheet={done.startSheet} slugs={done.metrics.map((m) => m.slug)} />}
            <TemplateNextSteps next={done.next} joined={done.joined} mail={{ tool: done.tool, template: done.template, metrics: done.metricIds, feedId: done.feed.id, keyInFile: !!done.key }} />
            {done.tool === "n8n" && done.credential && (
              <ol className="list-decimal space-y-1 pl-5" aria-label="What is left to do">
                <li>Open the credential <strong className="break-words">{done.credential}</strong>, choose Create new credential, and paste your Feed Key as Bearer, a space and the key.</li>
                <li>Connect the other system: choose or create its login.</li>
                <li>Press Execute workflow, then switch it on.</li>
              </ol>
            )}
            {done.key && (
              <div className="space-y-1">
                <p>Your new Feed Key is in the file, and shown this once. Do not share the file.</p>
                {done.tool !== "zapier" && <p>If you download again, that second file has no key, unless you tick Make a new Feed Key again.</p>}
                <code className="fig break-all">{done.key.secret}</code>
                <div><CopyButton text={done.key.secret} what="the Feed Key" className="max-md:h-11" /></div>
              </div>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
