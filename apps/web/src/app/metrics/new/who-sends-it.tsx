"use client";
// "Who sends it" on the New metric page (GLOSSARY: Submitter, Feed): a first choice between people and a Feed. People are
// chips with a searchable picker (works with 5 or 500); a Feed is chosen from the Workspace's own, or (Owners and
// Admins) named anew, with an optional Automation Template to download once the Metric exists. Posts one `submitters`
// field per chosen person, `feeds` for a chosen Feed or `new_feed` for a new one, and `template`; the core checks all again.
import { useState } from "react";
import { Plus, X } from "lucide-react";
import { FoldGroup } from "@/components/fold-group";
import { Button } from "@/components/ui/button";
import { MetricsSidePanel } from "@/components/metrics-side-panel";
import { NativeSelect } from "@/components/ui/native-select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { periodReason, TemplatePicker, templatePeriods, type PickerTemplate } from "@/components/template-picker";
import { PERIOD_LABEL } from "@ziffr/core/periods";
import type { Period } from "@ziffr/core/types";
import { useFormPeriod } from "./period";

/** A person who may be a Submitter: name, role and colour only. */
export type Sender = { id: string; name: string; role: string; color: string };
type Mode = "people" | "feed";

/** The "Who sends it" card: People or A Feed, chips and a picker, hidden fields for the form. `children` are extra rows (a copied Workflow). */
export function WhoSendsIt({ people, initial, viewer, feeds, mayCreateFeeds, templates = [], children }: { people: Sender[]; initial: string[]; viewer: string; feeds: { id: string; name: string }[]; mayCreateFeeds: boolean; templates?: PickerTemplate[]; children?: React.ReactNode }) {
  const [mode, setMode] = useState<Mode>("people");
  const [chosen, setChosen] = useState<string[]>(initial);
  const [feed, setFeed] = useState("");
  const [newName, setNewName] = useState("");
  const [template, setTemplate] = useState("");
  // The period the last chosen template set, to say so.
  const [set, setSet] = useState<Period | null>(null);
  const { period, chosen: periodChosen, suggest } = useFormPeriod();
  const [open, setOpen] = useState(false);
  const byId = new Map(people.map((p) => [p.id, p]));
  const label = (p: Sender) => (p.id === viewer ? "You" : p.name);
  const isNew = feed === "new" && mayCreateFeeds;
  const feedName = isNew ? newName.trim() : feeds.find((f) => f.id === feed)?.name;
  const parts = [
    chosen.length === 1 && chosen[0] === viewer ? "You" : chosen.length ? `${chosen.length} ${chosen.length === 1 ? "person" : "people"}` : "",
    feedName ? `Feed: ${feedName}` : "",
  ].filter(Boolean);
  const left = people.filter((p) => !chosen.includes(p.id));
  const picked = templates.find((t) => t.id === template);
  const misfit = picked ? periodReason(picked, period) : null;
  const pick = (id: string) => {
    setTemplate(id);
    const next = templates.find((t) => t.id === id);
    // A period the person chose stays; otherwise it is set to the shortest one the template needs.
    const needed = next && !periodChosen && periodReason(next, period) ? templatePeriods(next)[0] : null;
    if (needed) suggest(needed);
    setSet(needed);
  };

  return (
    <FoldGroup title="Who sends it" summary={parts.length ? parts.join(", ") : "Nobody yet"}>
      <div className="grid gap-4">
        {chosen.map((id) => <input key={id} type="hidden" name="submitters" value={id} />)}
        {feed && !isNew && <input type="hidden" name="feeds" value={feed} />}
        {isNew && newName.trim() && <input type="hidden" name="new_feed" value={newName.trim()} />}
        {template && !misfit && feedName && <input type="hidden" name="template" value={template} />}
        <ToggleGroup aria-label="Who sends the values" value={[mode]} onValueChange={(v) => { if (v[0]) setMode(v[0] as Mode); }} variant="outline" spacing={0}>
          <ToggleGroupItem value="people" className="max-sm:min-h-11">People</ToggleGroupItem>
          <ToggleGroupItem value="feed" className="max-sm:min-h-11">A Feed</ToggleGroupItem>
        </ToggleGroup>

        <div hidden={mode !== "people"} className="grid gap-2">
          <Label>Who submits</Label>
          <div className="flex flex-wrap items-center gap-2">
            {chosen.map((id) => {
              const p = byId.get(id);
              if (!p) return null;
              return (
                <span key={id} className="inline-flex items-center gap-1.5 rounded-full border border-border py-0.5 pl-3 text-sm">
                  <span className="size-2.5 rounded-full" style={{ background: p.color }} aria-hidden />
                  {label(p)}
                  <Button type="button" variant="ghost" size="icon" className="size-8 rounded-full max-sm:size-11" aria-label={`Remove ${p.name}`} onClick={() => setChosen(chosen.filter((c) => c !== id))}>
                    <X className="size-4" aria-hidden />
                  </Button>
                </span>
              );
            })}
            {!chosen.length && <span className="text-sm text-muted-foreground">Nobody yet</span>}
            <Button type="button" variant="outline" size="sm" className="max-sm:min-h-11" disabled={!left.length} onClick={() => setOpen(true)}>
              <Plus className="size-4" aria-hidden /> Add people
            </Button>
            <MetricsSidePanel
              open={open} onOpenChange={setOpen} title="Add people" hint="Tap a name to add it. The panel stays open, so you can add several."
              placeholder="Search people" empty="No one matches."
              items={left.map((p) => ({ key: p.id, name: p.name, detail: p.role }))}
              onPick={(id) => setChosen((c) => (c.includes(id) ? c : [...c, id]))}
            />
          </div>
          <p className="text-xs text-muted-foreground">Each gets a form link for this metric, and a first request for the value by chat or mail.</p>
        </div>

        <div hidden={mode !== "feed"} className="grid gap-2">
          {feeds.length || mayCreateFeeds ? (
            <>
              <Label htmlFor="new-feed">Values from a Feed</Label>
              <NativeSelect id="new-feed" value={feed} onChange={(e) => setFeed(e.target.value)} className="w-full">
                <option value="">No Feed</option>
                {feeds.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                {mayCreateFeeds && <option value="new">A new Feed…</option>}
              </NativeSelect>
              {isNew && (
                <>
                  <Label htmlFor="new-feed-name">Name of the new Feed</Label>
                  <Input id="new-feed-name" value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={80} placeholder="e.g. HubSpot" className="h-11 text-base md:h-9 md:text-sm" />
                </>
              )}
              {mayCreateFeeds && feedName && templates.length > 0 && (
                <>
                  <TemplatePicker id="new-feed-template" value={template} onChange={pick} templates={templates} why={(t) => periodReason(t, periodChosen ? period : null)} />
                  {picked && set === period && !misfit && <p className="text-xs font-medium" role="status">Set to {PERIOD_LABEL[set].toLowerCase()} for {picked.label}.</p>}
                  {misfit && <p className="text-xs text-destructive" role="status">{picked!.label}: {misfit.charAt(0).toLowerCase() + misfit.slice(1)} It is not used.</p>}
                  {picked && !misfit && <p className="text-xs text-muted-foreground">Once the Metric is created, its download is offered at once.</p>}
                </>
              )}
              <p className="text-xs text-muted-foreground">A Feed is a program that sends values in, such as n8n or a data warehouse. It sends through the API, which this turns on, and is never asked for a value.{chosen.length ? ` The ${chosen.length === 1 ? "person" : "people"} chosen under People send too.` : ""}</p>
            </>
          ) : (
            <p className="rounded-[var(--radius-card)] border border-border p-4 text-sm"><span className="font-medium">No Feed yet.</span> An Owner or Admin must set one up.</p>
          )}
        </div>
        {children}
      </div>
    </FoldGroup>
  );
}
