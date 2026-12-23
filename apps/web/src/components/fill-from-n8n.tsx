"use client";
// Fill from n8n (spec 0043, ticket 5; GLOSSARY: Automation Template, Feed, Feed Key): an Owner or Admin picks a template
// and a Feed for some Metrics and downloads the n8n workflow with this Ziffr's address already in it, a starter sheet
// naming the Metrics, and, if they ask, a new Feed Key shown once beside the file, never in it. The core checks who may
// and that the Metrics are theirs to change; Ziffr never runs the workflow or holds the other system's login.
import { useState, useTransition } from "react";
import { Copy, Download, Workflow } from "lucide-react";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { csvFile } from "@/lib/csv-file";
import { starterWorkbook, STARTER_SHEET_NAME, STARTER_TABLE_NAME } from "@/lib/starter-workbook";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { TemplateNextSteps } from "@/components/template-next-steps";
import type { TemplateSteps } from "@ziffr/core/template-steps";
import type { TemplateAsk } from "@ziffr/core/feed-template-where";
import { TemplateWhereFields } from "@/components/template-where-fields";
import { downloadFeedTemplate } from "@/app/feed-template-actions";

type Template = { id: string; label: string; reads: string; needs: string; rows: boolean; asks?: TemplateAsk[] };
export type Made = { fileName: string; workflow: string; startSheet: string | null; feed: { id: string; name: string }; key: { secret: string; expiresOn: string } | null; metrics: { slug: string; name: string }[]; next: TemplateSteps; scheduleNote: string | null; credential?: string | null; whereMissing?: string[] };

/** Hands the browser a file to save. */
export function save(name: string, text: string | Uint8Array<ArrayBuffer>, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
}

/** The button and the form that opens: for these Metrics, one of the templates and one of the Workspace's Feeds. */
export function FillFromN8n({ metrics, feeds, templates }: { metrics: { id: number; name: string }[]; feeds: { id: string; name: string }[]; templates: Template[] }) {
  const [open, setOpen] = useState(false);
  const [template, setTemplate] = useState(templates[0]?.id ?? "");
  const [feed, setFeed] = useState(feeds[0]?.id ?? "");
  const [newName, setNewName] = useState("");
  const [makeKey, setMakeKey] = useState(true);
  const [made, setMade] = useState<Made | null>(null);
  const [where, setWhere] = useState<Record<string, Record<string, string>>>({});
  const [pending, start] = useTransition();
  if (!templates.length || !metrics.length) return null;
  const chosen = templates.find((t) => t.id === template) ?? templates[0];
  if (!open) return <Button variant="outline" size="sm" className="mt-3" onClick={() => setOpen(true)}><Workflow aria-hidden /> Fill from n8n</Button>;

  const make = () => start(async () => {
    try {
      const r = unwrap(await downloadFeedTemplate({ template, metrics: metrics.map((m) => m.id), feedId: feed || null, newFeedName: newName, makeKey, where: where[template] ?? null })) as Made;
      setMade(r);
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
        {chosen.rows && made.startSheet && <p className="text-xs">Put the Metrics in your sheet. For Google Sheets: <Button type="button" variant="link" className="h-auto p-0 align-baseline text-xs font-normal text-foreground underline" onClick={() => save("ziffr-metrics.csv", csvFile(made.startSheet!), "text/csv;charset=utf-8")}>download the starter sheet</Button>, then in a new Google Sheet choose File, Import, Upload. For Excel: <Button type="button" variant="link" className="h-auto p-0 align-baseline text-xs font-normal text-foreground underline" onClick={() => save("ziffr-metrics.xlsx", starterWorkbook(made.metrics.map((m) => m.slug)) as Uint8Array<ArrayBuffer>, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")}>download the starter workbook</Button> (sheet <code>{STARTER_SHEET_NAME}</code>, table <code>{STARTER_TABLE_NAME}</code>). Both have a column <code>metric</code> with these slugs, <code>value</code>, and an optional <code>period</code>. They are made here for you and kept nowhere.</p>}
        {made.whereMissing && made.whereMissing.length > 0 && <p className="text-xs text-foreground font-medium" role="status">Still open in the file: {made.whereMissing.join(", ").toLowerCase()}. Fill {made.whereMissing.length === 1 ? "it" : "them"} in the Settings node in n8n (marked REPLACE-WITH), or download again with {made.whereMissing.length === 1 ? "it" : "them"} filled in.</p>}
        <TemplateNextSteps next={made.next} mail={{ tool: "n8n", template, metrics: metrics.map((m) => m.id), feedId: made.feed.id }} />
        {made.key && (
          <div className="rounded-[var(--radius-control)] bg-muted p-2 text-xs">
            <p className="font-medium">Your Feed Key, shown once (works until {made.key.expiresOn})</p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <code className="fig break-all">{made.key.secret}</code>
              <Button size="sm" variant="outline" onClick={() => { void navigator.clipboard?.writeText(made.key!.secret).then(() => toast.success("Copied"), () => toast.error("Not copied", { description: "Select it and copy by hand." })); }}><Copy aria-hidden /> Copy</Button>
            </div>
            <p className="mt-1 text-muted-foreground">It is not in the file. Keep it in n8n&rsquo;s credential. If it leaks, revoke it under Connections → Coming in → Feeds.</p>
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
        <NativeSelect size="sm" value={template} onChange={(e) => setTemplate(e.target.value)} aria-label="Template">
          {templates.map((t) => <NativeSelectOption key={t.id} value={t.id}>{t.label}</NativeSelectOption>)}
        </NativeSelect>
        <span className="text-xs text-muted-foreground">{chosen.reads}</span>
      </label>
      <label className="flex flex-wrap items-center gap-2">
        <span className="w-24 text-xs font-medium">Sent by</span>
        <NativeSelect size="sm" value={feed} onChange={(e) => setFeed(e.target.value)} aria-label="Feed">
          {feeds.map((f) => <NativeSelectOption key={f.id} value={f.id}>{f.name}</NativeSelectOption>)}
          <NativeSelectOption value="">A new Feed…</NativeSelectOption>
        </NativeSelect>
        {!feed && <Input value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={120} placeholder={chosen.label} aria-label="Name of the new Feed" className="h-8 w-56 max-w-full" />}
      </label>
      <TemplateWhereFields asks={chosen.asks ?? []} value={where[template] ?? {}} onChange={(v) => setWhere((w) => ({ ...w, [template]: v }))} idPrefix="fill-where" />
      <label className="flex items-start gap-2 max-md:min-h-11 pointer-coarse:min-h-11"><Checkbox checked={makeKey} onCheckedChange={(v) => setMakeKey(v === true)} className="mt-0.5" /> Make a Feed Key for it and show it once (not written into the file; it ends within a year)</label>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
        <Button disabled={pending} onClick={make}>Download the workflow</Button>
      </div>
    </div>
  );
}
