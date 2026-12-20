"use client";
// Automation Templates beside the send screen (spec 0043, GLOSSARY: Automation Template, Feed, Feed Key): a right-hand slide-in
// listing the ready n8n workflows, each with a Download button, plus the Zapier copy blocks. The person picks the Metrics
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
import { FillFromZapier } from "@/components/fill-from-zapier";
import { save, type Made } from "@/components/fill-from-n8n";
import { downloadFeedTemplate } from "@/app/feed-template-actions";

/** What the list of templates shows of one (from the core's `feedTemplates`). */
export type TemplateInfo = { id: string; label: string; reads: string; needs: string; rows: boolean };

/** The slide-in. `currentMetricId` is the Metric picked on the page: it is ticked until the person ticks others. */
export function TemplatesPanel({ open, onOpenChange, metrics, feeds, templates, currentMetricId, defaultFeedId }: { open: boolean; onOpenChange: (open: boolean) => void; metrics: { id: number; name: string }[]; feeds: { id: string; name: string }[]; templates: TemplateInfo[]; currentMetricId: number | null; defaultFeedId: string | null }) {
  const [ticked, setTicked] = useState<number[] | null>(null);
  const [feed, setFeed] = useState(defaultFeedId ?? feeds[0]?.id ?? "");
  const [newName, setNewName] = useState("");
  const [makeKey, setMakeKey] = useState(false);
  const [done, setDone] = useState<Made | null>(null);
  const [pending, start] = useTransition();
  const ids = ticked ?? (currentMetricId === null ? [] : [currentMetricId]);
  const chosen = metrics.filter((m) => ids.includes(m.id));
  const toggle = (id: number, on: boolean) => setTicked(on ? [...ids, id] : ids.filter((i) => i !== id));
  const download = (template: string) => start(async () => {
    try {
      const r = unwrap(await downloadFeedTemplate({ template, metrics: ids, feedId: feed || null, newFeedName: newName, makeKey })) as Made;
      save(r.fileName, r.workflow, "application/json");
      setDone(r);
    } catch (e) {
      toast.error("Nothing was made", { description: shown(e) });
    }
  });
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="gap-3 overflow-y-auto p-4">
        <SheetHeader className="p-0 pr-10">
          <SheetTitle>Templates</SheetTitle>
          <SheetDescription>Ready n8n workflows with this Ziffr&rsquo;s address in them. Pick the Metrics and the Feed, then download.</SheetDescription>
        </SheetHeader>
        {metrics.length === 0 ? (
          <div className="space-y-2 text-sm">
            <p className="text-muted-foreground">No Metric takes values from a Feed yet.</p>
            <Link href="/metrics/new" className={buttonVariants({ variant: "outline", size: "sm" })}>Make a Metric take a Feed</Link>
          </div>
        ) : (
          <>
            <fieldset className="space-y-1 text-sm">
              <legend className="mb-1 text-xs font-medium">Metrics</legend>
              <ul className="max-h-48 space-y-1 overflow-y-auto">
                {metrics.map((m) => (
                  <li key={m.id}><label className="flex min-h-11 items-center gap-2"><Checkbox checked={ids.includes(m.id)} onCheckedChange={(v) => toggle(m.id, v === true)} /> <span className="min-w-0 break-words">{m.name}</span></label></li>
                ))}
              </ul>
            </fieldset>
            <label className="grid gap-1 text-sm"><span className="text-xs font-medium">Feed</span>
              <NativeSelect value={feed} onChange={(e) => setFeed(e.target.value)} aria-label="Feed" className="w-full">
                {feeds.map((f) => <NativeSelectOption key={f.id} value={f.id}>{f.name}</NativeSelectOption>)}
                <NativeSelectOption value="">A new Feed…</NativeSelectOption>
              </NativeSelect>
            </label>
            {!feed && <Input value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={120} placeholder="Name of the new Feed" aria-label="Name of the new Feed" className="max-md:h-11" />}
            <label className="flex min-h-11 items-start gap-2 text-sm"><Checkbox checked={makeKey} onCheckedChange={(v) => setMakeKey(v === true)} className="mt-0.5" /> Make a new Feed Key and show it once</label>
            {done && (
              <div className="space-y-2 rounded-[var(--radius-control)] bg-muted p-3 text-xs" aria-live="polite">
                <p className="font-medium">Downloaded <code>{done.fileName}</code> for the Feed &ldquo;{done.feed.name}&rdquo;. In n8n: Workflows, Import from file.</p>
                {done.key && (
                  <div className="space-y-1">
                    <p>Your new Feed Key, shown this once (not in the file):</p>
                    <code className="fig break-all">{done.key.secret}</code>
                    <div><CopyButton text={done.key.secret} what="the Feed Key" className="max-md:h-11" /></div>
                  </div>
                )}
              </div>
            )}
            <ul className="divide-y divide-border">
              {templates.map((t) => (
                <li key={t.id} className="flex items-center gap-3 py-2 text-sm">
                  <span className="min-w-0 flex-1"><span className="font-medium">{t.label}</span><span className="block text-xs text-muted-foreground">{t.reads}</span></span>
                  <Button size="sm" variant="outline" className="max-md:h-11" disabled={pending || chosen.length === 0 || (!feed && !newName.trim())} onClick={() => download(t.id)} aria-label={`Download ${t.label}`}><Download aria-hidden /> Download</Button>
                </li>
              ))}
            </ul>
            <FillFromZapier metrics={chosen} feeds={feeds} />
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
