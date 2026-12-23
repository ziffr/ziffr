"use client";
// Automation Templates beside the send screen (spec 0043, GLOSSARY: Automation Template, Feed, Feed Key): a right-hand slide-in
// listing the ready n8n workflows and the Make blueprint, each with a Download button, plus the Zapier copy blocks (a switch picks the tool). The person picks the Metrics
// and the Feed by name here; the download itself is the existing server action (the core checks who may and that the
// Metrics are theirs to change). A new Feed Key made on the way is shown once, never written into the file. Owners and Admins only.
import { useState, useTransition } from "react";
import Link from "next/link";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { CopyButton } from "@/components/copy-button";
import { TemplateNextSteps } from "@/components/template-next-steps";
import { FillFromZapier } from "@/components/fill-from-zapier";
import { save, type Made } from "@/components/fill-from-n8n";
import { TemplateWhereFields } from "@/components/template-where-fields";
import type { TemplateAsk } from "@ziffr/core/feed-template-where";
import { downloadFeedTemplate } from "@/app/feed-template-actions";

/** What the list of templates shows of one (from the core's `feedTemplates`). */
export type TemplateInfo = { id: string; label: string; reads: string; needs: string; rows: boolean; asks?: TemplateAsk[] };

/** The tools the panel switches between. */
type Tool = "n8n" | "make" | "zapier";
const TOOLS: { id: Tool; label: string }[] = [{ id: "n8n", label: "n8n" }, { id: "make", label: "Make" }, { id: "zapier", label: "Zapier" }];

/** Why a download cannot start yet, in plain words, or null when it can: no mute disabled button. */
export function downloadBlocker({ ticked, feed, newName }: { ticked: number; feed: string; newName: string }): string | null {
  if (ticked === 0) return "Tick at least one Metric.";
  if (!feed && !newName.trim()) return "Name the new Feed.";
  return null;
}

/** The slide-in. `currentMetricId` is the Metric picked on the page: it is ticked until the person ticks others. */
export function TemplatesPanel({ open, onOpenChange, metrics, feeds, templates, makeTemplates, currentMetricId, defaultFeedId }: { open: boolean; onOpenChange: (open: boolean) => void; metrics: { id: number; name: string }[]; feeds: { id: string; name: string }[]; templates: TemplateInfo[]; makeTemplates: TemplateInfo[]; currentMetricId: number | null; defaultFeedId: string | null }) {
  const [ticked, setTicked] = useState<number[] | null>(null);
  const [feed, setFeed] = useState(defaultFeedId ?? feeds[0]?.id ?? "");
  const [newName, setNewName] = useState("");
  const [makeKey, setMakeKey] = useState(false);
  const [done, setDone] = useState<(Made & { template: string; tool: Tool; metricIds: number[] }) | null>(null);
  const [pending, start] = useTransition();
  const [tool, setTool] = useState<Tool>("n8n");
  const [where, setWhere] = useState<Record<string, Record<string, string>>>({});
  // A fast start: until the person ticks, the page's Metric (else the first one) is ticked.
  const first = metrics.find((m) => m.id === currentMetricId)?.id ?? metrics[0]?.id;
  const ids = ticked ?? (first === undefined ? [] : [first]);
  const blocker = downloadBlocker({ ticked: ids.length, feed, newName });
  const list = tool === "make" ? makeTemplates : templates;
  const chosen = metrics.filter((m) => ids.includes(m.id));
  const toggle = (id: number, on: boolean) => setTicked(on ? [...ids, id] : ids.filter((i) => i !== id));
  const download = (template: string) => start(async () => {
    try {
      const r = unwrap(await downloadFeedTemplate({ template, tool: tool === "make" ? "make" : "n8n", metrics: ids, feedId: feed || null, newFeedName: newName, makeKey, where: tool === "make" ? null : where[template] ?? null })) as Made;
      save(r.fileName, r.workflow, "application/json");
      setDone({ ...r, template, tool: tool === "make" ? "make" : "n8n", metricIds: ids });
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
        {(
          <>
            <fieldset className="space-y-1 text-sm">
              <legend className="mb-1 text-xs font-medium">Metrics</legend>
              {metrics.length === 0 && <p className="text-muted-foreground">You have no Metric yet to send values to. <Link href="/metrics/new" className={buttonVariants({ variant: "link", size: "sm" })}>Create one</Link>, then download.</p>}
              <ul className="max-h-48 space-y-1 overflow-y-auto">
                {metrics.map((m) => (
                  <li key={m.id}><label className="flex min-h-11 items-center gap-2"><Checkbox checked={ids.includes(m.id)} onCheckedChange={(v) => toggle(m.id, v === true)} /> <span className="min-w-0 break-words">{m.name}</span></label></li>
                ))}
              </ul>
              {metrics.length > 0 && ids.length === 0 && <p className="text-xs text-muted-foreground" role="status">Tick at least one Metric.</p>}
            </fieldset>
            <label className="grid gap-1 text-sm"><span className="text-xs font-medium">Feed</span>
              <NativeSelect value={feed} onChange={(e) => setFeed(e.target.value)} aria-label="Feed" className="w-full">
                {feeds.map((f) => <NativeSelectOption key={f.id} value={f.id}>{f.name}</NativeSelectOption>)}
                <NativeSelectOption value="">A new Feed…</NativeSelectOption>
              </NativeSelect>
            </label>
            {!feed && <Input value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={120} placeholder="Name of the new Feed" aria-label="Name of the new Feed" className="h-11 text-base md:h-9 md:text-sm" />}
            <label className="flex min-h-11 items-start gap-2 text-sm"><Checkbox checked={makeKey} onCheckedChange={(v) => setMakeKey(v === true)} className="mt-0.5" /> Make a new Feed Key and show it once</label>
            {done && (
              <div className="space-y-2 rounded-[var(--radius-control)] bg-muted p-3 text-xs" aria-live="polite">
                <p className="font-medium">Downloaded <code>{done.fileName}</code> for the Feed &ldquo;{done.feed.name}&rdquo;.</p>
                {done.whereMissing && done.whereMissing.length > 0 && <p className="text-foreground font-medium" role="status">Still open in the file: {done.whereMissing.join(", ").toLowerCase()}. Fill {done.whereMissing.length === 1 ? "it" : "them"} in the Settings node in n8n (marked REPLACE-WITH), or download again with {done.whereMissing.length === 1 ? "it" : "them"} filled in.</p>}
                <TemplateNextSteps next={done.next} mail={{ tool: done.tool, template: done.template, metrics: done.metricIds, feedId: done.feed.id }} />
                {tool !== "make" && done.credential && (
                  <ol className="list-decimal space-y-1 pl-5" aria-label="What is left to do">
                    <li>Open the credential <strong className="break-words">{done.credential}</strong>, choose Create new credential, and paste your Feed Key as Bearer, a space and the key.</li>
                    <li>Connect the other system: choose or create its login.</li>
                    <li>Press Execute workflow, then switch it on.</li>
                  </ol>
                )}
                {done.key && (
                  <div className="space-y-1">
                    <p>Your new Feed Key, shown this once (not in the file):</p>
                    <code className="fig break-all">{done.key.secret}</code>
                    <div><CopyButton text={done.key.secret} what="the Feed Key" className="max-md:h-11" /></div>
                  </div>
                )}
              </div>
            )}
            {tool !== "zapier" && (
              <>
            <ul className="divide-y divide-border">
              {list.map((t) => (
                <li key={t.id} className="space-y-2 py-2 text-sm">
                  <div className="flex items-center gap-3">
                    <span className="min-w-0 flex-1"><span className="font-medium">{t.label}</span><span className="block text-xs text-muted-foreground">{t.reads}</span></span>
                    <Button size="sm" variant="outline" className="max-md:h-11" disabled={pending || blocker !== null} onClick={() => download(t.id)} aria-label={`Download ${t.label}`}><Download aria-hidden /> Download</Button>
                  </div>
                  {tool === "n8n" && <TemplateWhereFields asks={t.asks ?? []} value={where[t.id] ?? {}} onChange={(v) => setWhere((w) => ({ ...w, [t.id]: v }))} idPrefix={`where-${t.id}`} />}
                </li>
              ))}
            </ul>
              {blocker && metrics.length > 0 && <p className="text-xs text-muted-foreground" role="status">{blocker} Then download.</p>}
              </>
            )}
            {tool === "zapier" && <FillFromZapier metrics={chosen} feeds={feeds} />}
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
