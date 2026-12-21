"use client";
// "Who sends it" on the New metric page (GLOSSARY: Submitter, Feed): a first choice between people and a Feed. People are
// chips with a searchable picker (works with 5 or 500); a Feed is chosen from the Workspace's own. Posts one `submitters`
// field per chosen person and one `feeds` field per chosen Feed; the core checks both again.
import Link from "next/link";
import { useState } from "react";
import { Plus, X } from "lucide-react";
import { FoldGroup } from "@/components/fold-group";
import { Button, buttonVariants } from "@/components/ui/button";
import { MetricsSidePanel } from "@/components/metrics-side-panel";
import { NativeSelect } from "@/components/ui/native-select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Label } from "@/components/ui/label";

/** A person who may be a Submitter: name, role and colour only. */
export type Sender = { id: string; name: string; role: string; color: string };
type Mode = "people" | "feed";

/** The "Who sends it" card: People or A Feed, chips and a picker, hidden fields for the form. `children` are extra rows (a copied Workflow). */
export function WhoSendsIt({ people, initial, viewer, feeds, mayCreateFeeds, children }: { people: Sender[]; initial: string[]; viewer: string; feeds: { id: string; name: string }[]; mayCreateFeeds: boolean; children?: React.ReactNode }) {
  const [mode, setMode] = useState<Mode>("people");
  const [chosen, setChosen] = useState<string[]>(initial);
  const [feed, setFeed] = useState("");
  const [open, setOpen] = useState(false);
  const byId = new Map(people.map((p) => [p.id, p]));
  const label = (p: Sender) => (p.id === viewer ? "You" : p.name);
  const feedName = feeds.find((f) => f.id === feed)?.name;
  const parts = [
    chosen.length === 1 && chosen[0] === viewer ? "You" : chosen.length ? `${chosen.length} ${chosen.length === 1 ? "person" : "people"}` : "",
    feedName ? `Feed: ${feedName}` : "",
  ].filter(Boolean);
  const left = people.filter((p) => !chosen.includes(p.id));

  return (
    <FoldGroup title="Who sends it" summary={parts.length ? parts.join(", ") : "Nobody yet"}>
      <div className="grid gap-4">
        {chosen.map((id) => <input key={id} type="hidden" name="submitters" value={id} />)}
        {feed && <input type="hidden" name="feeds" value={feed} />}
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
          {feeds.length ? (
            <>
              <Label htmlFor="new-feed">Values from a Feed</Label>
              <NativeSelect id="new-feed" value={feed} onChange={(e) => setFeed(e.target.value)} className="w-full">
                <option value="">No Feed</option>
                {feeds.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </NativeSelect>
              <p className="text-xs text-muted-foreground">A Feed sends through the API, which this turns on. It is never asked for a value.{chosen.length ? ` The ${chosen.length === 1 ? "person" : "people"} chosen under People send too.` : ""}</p>
            </>
          ) : (
            <div className="rounded-[var(--radius-card)] border border-border p-4 text-sm">
              <p className="font-medium">No Feed yet.</p>
              <p className="mt-1 text-muted-foreground">A Feed is a program that sends values in, such as n8n or a data warehouse.</p>
              {mayCreateFeeds ? (
                <>
                  <Link href="/connectors/coming-in/feeds" className={buttonVariants({ className: "mt-3 max-sm:min-h-11" })}>Set up a Feed</Link>
                  <p className="mt-3 text-muted-foreground">Start from a template: <Link href="/connectors/coming-in/send" className="inline-flex min-h-11 items-center underline sm:min-h-0">n8n or Zapier</Link>. Their files come once the Metric exists.</p>
                </>
              ) : (
                <p className="mt-2 text-muted-foreground">An Owner or Admin must set one up.</p>
              )}
            </div>
          )}
        </div>
        {children}
      </div>
    </FoldGroup>
  );
}
