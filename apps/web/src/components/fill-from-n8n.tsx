"use client";
// Fill from n8n (spec 0043, ticket 5; GLOSSARY: Automation Template, Feed, Feed Key): an Owner or Admin picks a template
// and a Feed for some Metrics and downloads the n8n workflow with this Ziffr's address already in it, a starter sheet
// naming the Metrics, and, if they ask, a new Feed Key, written into the file and shown once. The core checks who may
// and that the Metrics are theirs to change; Ziffr never runs the workflow or holds the other system's login.
import { useState, useTransition } from "react";
import { Copy, Download, Workflow } from "lucide-react";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { save } from "@/lib/save-file";
import { StarterSheetLinks } from "@/components/starter-sheet-links";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { TemplateNextSteps } from "@/components/template-next-steps";
import { TemplateSheetFields, SheetStillOpen, NO_SHEET } from "@/components/template-sheet-fields";
import type { TemplateSteps } from "@ziffr/core/template-steps";
import { downloadFeedTemplate } from "@/app/feed-template-actions";

type Template = { id: string; label: string; reads: string; needs: string; rows: boolean; sheet?: boolean };
export type Made = { fileName: string; workflow: string; startSheet: string | null; feed: { id: string; name: string }; key: { secret: string; expiresOn: string } | null; metrics: { slug: string; name: string }[]; next: TemplateSteps; scheduleNote: string | null; whereMissing?: string[]; credential?: string | null; automationUrl?: string | null; changeAddress?: string | null; joined?: string[] };

/** Where this Ziffr's own Automation is, after an n8n download; nothing when the self-install has none. */
export function AutomationHere({ url, change }: { url?: string | null; change?: string | null }) {
  return url || change ? (
    <div className="text-xs">
      {change && <p className="mb-1 break-all">To run it when something changes, the source system calls {change}. How: the note “How it updates” in the file.</p>}
      {url && <>
      <p>This Ziffr has its own Automation (it runs on n8n). Import the file there.</p>
      <a href={url} target="_blank" rel="noreferrer" className="inline-block font-medium break-all underline max-md:inline-flex max-md:min-h-11 max-md:items-center pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center">{url}</a>
      </>}
    </div>
  ) : null;
}

/** The button and the form that opens: for these Metrics, one of the templates and one of the Workspace's Feeds. */
export function FillFromN8n({ metrics, feeds, templates }: { metrics: { id: number; name: string }[]; feeds: { id: string; name: string }[]; templates: Template[] }) {
  const [open, setOpen] = useState(false);
  const [template, setTemplate] = useState(templates[0]?.id ?? "");
  // Never an existing Feed unasked: a key made for it would work for all its Metrics.
  const [feed, setFeed] = useState("");
  // The Feed the last download used, kept in the list until the page brings it.
  const [madeFeed, setMadeFeed] = useState<{ id: string; name: string } | null>(null);
  const [newName, setNewName] = useState("");
  const [sheet, setSheet] = useState(NO_SHEET);
  const [makeKey, setMakeKey] = useState(true);
  const [made, setMade] = useState<Made | null>(null);
  const [pending, start] = useTransition();
  if (!templates.length || !metrics.length) return null;
  const choices = madeFeed && !feeds.some((f) => f.id === madeFeed.id) ? [...feeds, madeFeed] : feeds;
  const chosen = templates.find((t) => t.id === template) ?? templates[0];
  if (!open) return <Button variant="outline" size="sm" className="mt-3" onClick={() => setOpen(true)}><Workflow aria-hidden /> Fill from n8n</Button>;

  const make = () => start(async () => {
    try {
      const r = unwrap(await downloadFeedTemplate({ template, metrics: metrics.map((m) => m.id), feedId: feed || null, newFeedName: newName, makeKey, ...(chosen.sheet ? { sheet } : {}) })) as Made;
      setMade(r);
      // A repeat download uses the same Feed and leaves no second live key, unless the person ticks the box again.
      setMadeFeed(r.feed);
      setFeed(r.feed.id);
      setMakeKey(false);
      save(r.fileName, r.workflow, "application/json");
    } catch (e) {
      toast.error("Nothing was made", { description: shown(e) });
    }
  });

  if (made) {
    return (
      <div className="mt-3 space-y-2 rounded-[var(--radius-control)] border border-input p-3 text-sm" aria-live="polite">
        <p className="font-medium">The n8n workflow for {chosen.label} is downloaded</p>
        <p className="text-xs text-muted-foreground">It is the Feed “{made.feed.name}” that sends the values, and it now takes values for {made.metrics.map((m) => m.name).join(", ")}.</p>
        <p className="text-xs text-muted-foreground">{made.scheduleNote ? `It runs: ${made.scheduleNote}. Change that on the Feed’s page, then download the file again.` : "This template runs on its own timing. The Feed’s schedule applies only to templates marked as using it."}</p>
        <SheetStillOpen missing={made.whereMissing} />
        {chosen.rows && made.startSheet && <StarterSheetLinks startSheet={made.startSheet} slugs={made.metrics.map((m) => m.slug)} />}
        <AutomationHere url={made.automationUrl} change={made.changeAddress} />
        <TemplateNextSteps next={made.next} joined={made.joined} mail={{ tool: "n8n", template, metrics: metrics.map((m) => m.id), feedId: made.feed.id, keyInFile: !!made.key }} />
        {made.key && (
          <div className="rounded-[var(--radius-control)] bg-muted p-2 text-xs">
            <p className="font-medium">Your Feed Key, shown once (works until {made.key.expiresOn})</p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <code className="fig break-all">{made.key.secret}</code>
              <Button size="sm" variant="outline" onClick={() => { void navigator.clipboard?.writeText(made.key!.secret).then(() => toast.success("Copied"), () => toast.error("Not copied", { description: "Select it and copy by hand." })); }}><Copy aria-hidden /> Copy</Button>
            </div>
            <p className="mt-1 text-muted-foreground">It is written into the file: whoever has the file can send values for this Feed&rsquo;s Metrics until you revoke the key under Connections → Coming in → Feeds.</p>
          </div>
        )}
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => save(made.fileName, made.workflow, "application/json")}><Download aria-hidden /> Download the workflow again</Button>
          <Button size="sm" variant="ghost" onClick={() => { setMade(null); setOpen(false); }}>Done</Button>
        </div>
      </div>
    );
  }
  return (
    <div className="mt-3 space-y-3 rounded-[var(--radius-control)] border border-input p-3 text-sm">
      <div>
        <p className="font-medium">Fill {metrics.length === 1 ? metrics[0].name : `${metrics.length} Metrics`} from n8n</p>
        <p className="text-xs text-muted-foreground">Downloads a ready n8n workflow with your Ziffr&rsquo;s address in it. You add the other system&rsquo;s login in n8n; Ziffr never sees it and never runs the workflow. The Feed you pick becomes a Submitter of {metrics.length === 1 ? "this Metric" : "these Metrics"}; a Feed Key works for every Metric its Feed submits to, so a new Feed keeps a key to these only.</p>
      </div>
      <label className="flex flex-wrap items-center gap-2">
        <span className="w-24 text-xs font-medium">Read from</span>
        <NativeSelect size="sm" value={template} onChange={(e) => { setTemplate(e.target.value); setSheet(NO_SHEET); }} aria-label="Template">
          {templates.map((t) => <NativeSelectOption key={t.id} value={t.id}>{t.label}</NativeSelectOption>)}
        </NativeSelect>
        <span className="text-xs text-muted-foreground">{chosen.reads}</span>
      </label>
      {chosen.sheet && <TemplateSheetFields templateId={chosen.id} value={sheet} onChange={setSheet} metrics={metrics} />}
      <label className="flex flex-wrap items-center gap-2">
        <span className="w-24 text-xs font-medium">Sent by</span>
        <NativeSelect size="sm" value={feed} onChange={(e) => setFeed(e.target.value)} aria-label="Feed">
          {choices.map((f) => <NativeSelectOption key={f.id} value={f.id}>{f.name}</NativeSelectOption>)}
          <NativeSelectOption value="">A new Feed…</NativeSelectOption>
        </NativeSelect>
        {!feed && <Input value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={120} placeholder={chosen.label} aria-label="Name of the new Feed" className="h-8 w-56 max-w-full" />}
      </label>
      <label className="flex items-start gap-2 max-md:min-h-11 pointer-coarse:min-h-11"><Checkbox checked={makeKey} onCheckedChange={(v) => setMakeKey(v === true)} className="mt-0.5" /> Make a new Feed Key and write it into the file (also shown once; it ends within a year)</label>
      {makeKey && feed ? <p className="text-xs font-medium" role="status">The key works for all Metrics of this Feed, not only these. Choose A new Feed… to keep it to these.</p>
        : !makeKey && <p className="text-xs text-muted-foreground">An existing key cannot be read back, so the file has none: you paste yours in yourself.</p>}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
        <Button disabled={pending} onClick={make}>Download the workflow</Button>
      </div>
    </div>
  );
}
