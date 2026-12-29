"use client";
// Fill from Zapier (spec 0043; GLOSSARY: Feed, Feed Key): Zapier has no file to import, so an Owner or Admin picks a
// Feed for some Metrics and gets the Custom Request step's fields to copy, with this Ziffr's address and the Metrics'
// slugs in them and, if they ask, a new Feed Key shown once. The core (zapierBlocksFor) checks who may and writes the
// text; nothing is downloaded or kept.
import { useState, useTransition } from "react";
import { Copy, Zap } from "lucide-react";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { TemplateNextSteps } from "@/components/template-next-steps";
import { makeZapierBlocks } from "@/app/feed-template-actions";
import type { ZapierBlocks } from "@ziffr/core/feed-template-download";

/** One field of the Zapier step: its label, the text to paste and a button that copies it. */
function Block({ label, text }: { label: string; text: string }) {
  const copy = () => navigator.clipboard.writeText(text).then(() => toast.success("Copied"), () => toast.error("Could not copy; select the text instead"));
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium">{label}</span>
        <Button type="button" variant="ghost" size="sm" onClick={copy} aria-label={`Copy ${label}`}><Copy aria-hidden /> Copy</Button>
      </div>
      <pre className="whitespace-pre-wrap break-all rounded-[var(--radius-control)] border border-input p-2 text-xs">{text}</pre>
    </div>
  );
}

/** The button and the form that opens: for these Metrics, one of the Workspace's Feeds, then the blocks. */
export function FillFromZapier({ metrics, feeds }: { metrics: { id: number; name: string }[]; feeds: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const [feed, setFeed] = useState(feeds[0]?.id ?? "");
  const [newName, setNewName] = useState("");
  const [makeKey, setMakeKey] = useState(true);
  const [made, setMade] = useState<ZapierBlocks | null>(null);
  const [pending, start] = useTransition();
  if (!metrics.length) return null;
  if (!open) return <div><Button variant="outline" size="sm" className="mt-3" onClick={() => setOpen(true)}><Zap aria-hidden /> Fill from Zapier</Button></div>;

  const make = () => start(async () => {
    try {
      setMade(unwrap(await makeZapierBlocks({ metrics: metrics.map((m) => m.id), feedId: feed || null, newFeedName: newName, makeKey })) as ZapierBlocks);
    } catch (e) {
      toast.error("Nothing was made", { description: shown(e) });
    }
  });

  if (made) {
    return (
      <div className="mt-3 space-y-3 rounded-[var(--radius-control)] border border-input p-3 text-sm" aria-live="polite">
        <p className="font-medium">Copy these into Zapier</p>
        <p className="text-xs text-muted-foreground">It is the Feed “{made.feed.name}” that sends the values, and it now takes values for {made.metrics.map((m) => m.name).join(", ")}. After the step that gets your number, add <strong>Webhooks by Zapier</strong>, <strong>Custom Request</strong>, with <strong>Method</strong> POST and these fields. Replace what is in square brackets with a field from an earlier step.</p>
        {made.key && <p className="text-xs font-medium">The new Feed Key is in the Authorization header. It is shown only now, ends {made.key.expiresOn}, and must not be in a Zap you share.</p>}
        <p className="text-xs text-muted-foreground">Set the Zap to run: {made.scheduleNote}. It is set under the Feed on its page.</p>
        <Block label="URL" text={made.url} />
        {made.headers.map((h) => <Block key={h.name} label={`Header ${h.name}`} text={h.value} />)}
        <Block label="Data" text={made.data} />
        <p className="text-xs text-muted-foreground">Without a period a value goes to the one running when it arrives. The step can succeed while a value is refused: how to check, and what to do when a send fails, is in the <a className="underline" href="https://docs.ziffr.net/feeds/zapier/" target="_blank" rel="noreferrer">Zapier guide</a>.</p>
        <TemplateNextSteps next={made.next} joined={made.joined} mail={{ tool: "zapier", template: "custom-request", metrics: metrics.map((m) => m.id), feedId: made.feed.id }} />
        <Button size="sm" variant="ghost" onClick={() => { setMade(null); setOpen(false); }}>Done</Button>
      </div>
    );
  }
  return (
    <div className="mt-3 space-y-3 rounded-[var(--radius-control)] border border-input p-3 text-sm">
      <div>
        <p className="font-medium">Fill {metrics.length === 1 ? metrics[0].name : `${metrics.length} Metrics`} from Zapier</p>
        <p className="text-xs text-muted-foreground">Shows the text to paste into Zapier, with your Ziffr&rsquo;s address in it. The Feed you pick becomes a Submitter of {metrics.length === 1 ? "this Metric" : "these Metrics"}; a Feed Key works for every Metric its Feed submits to, so a new Feed keeps a key to these only.</p>
      </div>
      <label className="flex flex-wrap items-center gap-2">
        <span className="w-24 text-xs font-medium">Sent by</span>
        <NativeSelect size="sm" value={feed} onChange={(e) => setFeed(e.target.value)} aria-label="Feed">
          {feeds.map((f) => <NativeSelectOption key={f.id} value={f.id}>{f.name}</NativeSelectOption>)}
          <NativeSelectOption value="">A new Feed…</NativeSelectOption>
        </NativeSelect>
        {!feed && <Input value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={120} placeholder="Zapier" aria-label="Name of the new Feed" className="h-8 w-56 max-w-full" />}
      </label>
      <label className="flex items-start gap-2 max-md:min-h-11 pointer-coarse:min-h-11"><Checkbox checked={makeKey} onCheckedChange={(v) => setMakeKey(v === true)} className="mt-0.5" /> Make a Feed Key for it and show it once (it ends within a year)</label>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
        <Button disabled={pending} onClick={make}>Show the copy blocks</Button>
      </div>
    </div>
  );
}
