"use client";
// Choosing a Feed (GLOSSARY: Feed) as a Metric's Submitter, for its owner and Editors (spec 0012). Choosing one turns
// the Metric's API Source on; the core checks who may and that the Feed is this workspace's.
import { joinedWords } from "@ziffr/core/pack-join-words";
import type { MakeTemplateInfo } from "@ziffr/core/make-blueprint";
import { NativeSelect } from "@/components/ui/native-select";
import { shown, unwrap } from "@/lib/action-error";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { addFeedToMetric, createFeed, removeFeedFromMetric, setFeedFigure } from "@/app/feed-actions";
import Link from "next/link";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { PHONE_BUTTON_SM } from "@/app/setup/phone";
import type { StartKind } from "./submitter-controls";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/confirm-dialog";
import { Workflow } from "lucide-react";
import { periodReason, TemplatePicker } from "@/components/template-picker";
import { TemplatesPanel, type TemplateInfo } from "@/app/connectors/send/templates-panel";

/** The templates an Owner or Admin is offered here, and what the address asked to open (after a Metric was made with one). */
export type TemplateOffer = { templates: TemplateInfo[]; makeTemplates: MakeTemplateInfo[]; initial?: { template: string; feedId: string; onlyThisMetric?: boolean } };

/** "Create a Feed…": names a new Feed here, adds it as a Submitter of this Metric, and points to where its key is made. */
function CreateFeed({ metricId, period, primary, templates, onTemplate }: { metricId: number; period?: string; primary: boolean; templates: TemplateInfo[]; onTemplate: (template: string, feedId: string) => void }) {
  const [template, setTemplate] = useState("");
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const make = () => start(async () => {
    try {
      const id = unwrap(await createFeed(name)) as string;
      try {
        const joined = unwrap(await addFeedToMetric(metricId, id)) as string | null | undefined;
        const next = template ? "Now download its template." : "Make its key under Connections, Coming in, Feeds, so it can send.";
        toast.success(`${name.trim()} added`, joined ? { description: `${next} ${joinedWords([joined], true)}`, duration: 15000 } : { description: next });
        if (template) onTemplate(template, id);
      } catch (err) {
        toast.error("Made, but not added to this Metric", { description: shown(err) });
      }
      setOpen(false); setName(""); setTemplate("");
      router.refresh();
    } catch (err) {
      toast.error("Not made", { description: shown(err) });
    }
  });
  return (
    <>
      <Button size="sm" variant={primary ? "default" : "outline"} className={PHONE_BUTTON_SM} onClick={() => setOpen(true)}>Create a Feed…</Button>
      <Dialog open={open} onOpenChange={(o) => { if (!o && !pending) setOpen(false); }}>
        <DialogContent showCloseButton={false}>
          <DialogTitle>Create a Feed</DialogTitle>
          <form className="space-y-3 text-sm" onSubmit={(e) => { e.preventDefault(); if (name.trim()) make(); }}>
            <p>A Feed sends values from another system, without anyone typing. It is added to this Metric at once. {template ? "Its template comes next, and makes its key." : <>Its key comes next, under <Link href="/connectors/coming-in/feeds" className="underline">Connections, Coming in, Feeds</Link>.</>}</p>
            <label className="block font-medium" htmlFor={`new-feed-${metricId}`}>Name</label>
            <Input id={`new-feed-${metricId}`} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. HubSpot" maxLength={80} className="text-base" />
            {templates.length > 0 && (
              <TemplatePicker id={`new-feed-template-${metricId}`} value={template} onChange={setTemplate} templates={templates} why={(t) => periodReason(t, period)} />
            )}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" className={PHONE_BUTTON_SM} disabled={pending} onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" className={PHONE_BUTTON_SM} disabled={pending || !name.trim()}>{pending ? "Creating…" : "Create and add"}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** A select of the workspace's Feeds not yet submitting to this Metric, with an Add button, and a way to make a new one. */
function FeedPicker({ metricId, period, choices, make, templates, onTemplate }: { metricId: number; period?: string; choices: { id: string; name: string }[]; make: StartKind; templates: TemplateInfo[]; onTemplate: (template: string, feedId: string) => void }) {
  const [feed, setFeed] = useState(choices[0]?.id ?? "");
  const [pending, start] = useTransition();
  const router = useRouter();
  const none = !choices.length;
  const words = make === "may" ? null : make === "ask" ? "Ask an Owner or Admin to make a Feed." : "A Feed cannot be made here: nothing is connected from this Workspace.";
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
      {none ? (
        <p className="text-xs text-muted-foreground">Values from a Feed: no Feed left to add.{words ? ` ${words}` : ""}</p>
      ) : (
        <>
          <label className="text-xs text-muted-foreground" htmlFor={`feed-${metricId}`}>Values from a Feed</label>
          <NativeSelect size="sm" id={`feed-${metricId}`} value={feed} onChange={(e) => setFeed(e.target.value)}>
            {choices.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </NativeSelect>
          <Button size="sm" variant="outline" disabled={pending || !feed} onClick={() => start(async () => {
            try {
              const joined = unwrap(await addFeedToMetric(metricId, feed)) as string | null | undefined;
              toast.success("Feed added", joined ? { description: `Its values arrive through the API. ${joinedWords([joined], true)}`, duration: 15000 } : { description: "Its values arrive through the API." });
              router.refresh();
            } catch (err) {
              toast.error("Not added", { description: shown(err) });
            }
          })}>Add</Button>
          {words && <p className="basis-full text-xs text-muted-foreground">{words}</p>}
        </>
      )}
      {make === "may" && <CreateFeed metricId={metricId} period={period} primary={none} templates={templates} onTemplate={onTemplate} />}
    </div>
  );
}

/** Under Who submits, for the Metric's owner and Editors: the Feed picker, and for Owners and Admins (`offer`) the templates. */
export function FeedControls({ metric, choices, taken, make = "ask", offer }: { metric: { id: number; name: string; period?: string }; choices: { id: string; name: string }[]; taken: string[]; make?: StartKind; offer?: TemplateOffer }) {
  const may = make === "may" && offer ? offer : undefined;
  // What the panel opens with; null while it is shut.
  // `fresh`: the Feed it opens with has no other Metric than this one.
  const [panel, setPanel] = useState<{ template?: string; feedId: string | null; fresh?: boolean } | null>(may?.initial ? { ...may.initial, fresh: may.initial.onlyThisMetric } : null);
  return (
    <>
      <FeedPicker metricId={metric.id} period={metric.period} choices={choices.filter((c) => !taken.includes(c.id))} make={make} templates={may?.templates ?? []} onTemplate={(template, feedId) => setPanel({ template, feedId, fresh: true })} />
      {may && (
        <>
          <Button size="sm" variant="outline" className={`mt-2 ${PHONE_BUTTON_SM}`} onClick={() => setPanel({ feedId: choices.find((c) => taken.includes(c.id))?.id ?? null })}><Workflow aria-hidden /> Templates</Button>
          {panel && <TemplatesPanel open onOpenChange={(o) => { if (!o) setPanel(null); }} metrics={[{ id: metric.id, name: metric.name, period: metric.period ?? "" }]} feeds={choices} templates={may.templates} makeTemplates={may.makeTemplates} currentMetricId={metric.id} defaultFeedId={panel.feedId} initialTemplate={panel.template} knownFeed={panel.fresh && panel.feedId ? { id: panel.feedId, metricIds: [metric.id] } : undefined} />}
        </>
      )}
    </>
  );
}

/** Stops a Feed submitting to the Metric, after asking; its earlier values stay. */
export function RemoveFeed({ metricId, feedId, name }: { metricId: number; feedId: string; name: string }) {
  const { confirm, dialog } = useConfirm();
  const [pending, start] = useTransition();
  const router = useRouter();
  const remove = async () => {
    if (!(await confirm({ title: `Stop values from ${name}?`, description: "What this Feed sends for the Metric is refused from now on. The values it already sent stay.", confirmLabel: "Remove" }))) return;
    start(async () => {
      try {
        unwrap(await removeFeedFromMetric(metricId, feedId));
        router.refresh();
      } catch (err) {
        toast.error("Not removed", { description: shown(err) });
      }
    });
  };
  return (
    <>
      <Button type="button" variant="link" size="text" disabled={pending} className="text-xs underline max-md:min-h-11 max-md:min-w-11" aria-label={`Stop values from ${name}`} onClick={remove}>Remove</Button>
      {dialog}
    </>
  );
}

/** What a figure may be, as the core checks it again: 1 to 80 characters of a-z A-Z 0-9 : = . _ - . */
const FIGURE_OK = /^[a-zA-Z0-9:=._-]{1,80}$/;

/** The Feed's "Figure" under Who submits (GLOSSARY: Feed figure): which figure of the other system this Feed brings in for the Metric, such as `closed`. Empty clears it. A lookup key only. */
export function FeedFigure({ metricId, feedId, name, figure, canNarrow }: { metricId: number; feedId: string; name: string; figure: string | null; canNarrow: boolean }) {
  const [text, setText] = useState(figure ?? "");
  const [pending, start] = useTransition();
  const router = useRouter();
  const clean = text.trim();
  const bad = clean !== "" && !FIGURE_OK.test(clean);
  const same = clean === (figure ?? "");
  // A figure that names a person or a question (`owner=...`, `avg:salary`) is for an Admin; the core refuses it too, this only says so before Save.
  const needsAdmin = !canNarrow && (clean.includes("=") || clean.includes(":"));
  const id = `figure-${metricId}-${feedId}`;
  return (
    <form className="mt-1 basis-full space-y-1" onSubmit={(e) => {
      e.preventDefault();
      if (bad || same || needsAdmin) return;
      start(async () => {
        try {
          unwrap(await setFeedFigure(metricId, feedId, clean));
          toast.success(clean ? "Figure saved" : "Figure cleared");
          router.refresh();
        } catch (err) {
          toast.error("Figure not saved", { description: shown(err) });
        }
      });
    }}>
      <label className="block text-xs text-muted-foreground" htmlFor={id}>Figure for {name}</label>
      <div className="flex flex-wrap items-center gap-2">
        <Input id={id} value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. closed or closed:owner=1234567" maxLength={80} autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-invalid={bad || needsAdmin} aria-describedby={`${id}-help`} className="min-w-0 flex-1 text-base md:text-sm" />
        <Button type="submit" size="sm" variant="outline" className={PHONE_BUTTON_SM} disabled={pending || bad || same || needsAdmin}>{pending ? "Saving…" : "Save"}</Button>
      </div>
      <p id={`${id}-help`} className={bad || needsAdmin ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
        {bad ? "Letters, digits and : = . _ - only, up to 80 characters." : needsAdmin ? "Only an Admin can choose a figure for one person." : "Which figure of the other system this Feed brings in for this Metric. Leave empty for none."}
      </p>
    </form>
  );
}
