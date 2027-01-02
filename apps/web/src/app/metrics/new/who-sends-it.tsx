"use client";
// Who sends the values, in step 3 of "New metric" (GLOSSARY: Submitter, Feed): people, or a Feed from a system. People are
// chips with a searchable picker (works with 5 or 500); a Feed is chosen from the Workspace's own, or (Owners and
// Admins) named anew, with an optional Automation Template to download once the Metric exists. Posts one `submitters`
// field per chosen person, `new_people` for those named by name and address, `feeds` for a chosen Feed or `new_feed` for a new one, and `template`; the core checks all again.
import { useEffect, useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MetricsSidePanel } from "@/components/metrics-side-panel";
import { NativeSelect } from "@/components/ui/native-select";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import Link from "next/link";
import { askMeWords, everyWords, whoIsAsked, type AskMe } from "./ask-me-words";
import { periodReason, TemplatePicker, templatePeriods, type PickerTemplate } from "@/components/template-picker";
import { PERIOD_LABEL } from "@ziffr/core/periods";
import type { Period } from "@ziffr/core/types";
import { useFormPeriod } from "./period";
import { newPersonOutcome, newPersonRole, personWords } from "./person-words";
import type { PeopleOutlook } from "@ziffr/core/waiting-submitters";

/** A person who may be a Submitter: name, role and colour only. */
export type Sender = { id: string; name: string; role: string; color: string };

/** The people picker (`mode` "people") or the Feed choice ("feed"), with the hidden fields for the form; what was chosen
 * stays when the mode changes, and only the Feed mode posts a Feed. `demo` connects no system. */
export function WhoSendsIt({ mode, people, initial, viewer, feeds, mayCreateFeeds, templates = [], demo = false, askMe, outlook, onSends }: { mode: "people" | "feed"; people: Sender[]; initial: string[]; viewer: string; feeds: { id: string; name: string }[]; mayCreateFeeds: boolean; templates?: PickerTemplate[]; demo?: boolean; /** What "Ask me now" says; left out, the choice is not offered. */ askMe?: AskMe; /** What saving does for each person, and whether a new name and address may be added. */ outlook?: PeopleOutlook; /** Told whether saving sends a request to anyone. */ onSends?: (sends: boolean) => void }) {
  const [chosen, setChosen] = useState<string[]>(initial);
  const [feed, setFeed] = useState("");
  const [newName, setNewName] = useState("");
  const [template, setTemplate] = useState("");
  // The period the last chosen template set, to say so.
  const [set, setSet] = useState<Period | null>(null);
  const { period, chosen: periodChosen, suggest } = useFormPeriod();
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(true);
  // A fed Metric asks nobody, so "From a system" offers no "Ask me now".
  const mine = mode === "people" && Boolean(askMe) && chosen.includes(viewer);
  // The Workflow chosen further down the same form (More options, or a duplicate's kept one) wins over "Ask me every …".
  const root = useRef<HTMLDivElement>(null);
  const [workflow, setWorkflow] = useState(askMe?.workflowId ?? "");
  const [added, setAdded] = useState<{ key: number; name: string; email: string }[]>([]);
  const nextKey = useRef(0);
  const change = (key: number, part: Partial<{ name: string; email: string }>) => setAdded((rows) => rows.map((r) => (r.key === key ? { ...r, ...part } : r)));
  const outcomeOf = (id: string) => outlook?.contacts[id] ?? "asked";
  const others = chosen.filter((id) => id !== viewer);
  const newOnes = added.filter((r) => r.name.trim() && r.email.includes("@")).map((r) => ({ ...r, outcome: newPersonOutcome(r.email, outlook), role: newPersonRole(r.email, outlook) }));
  const reaches = (o: string) => o !== "waiting" && o !== "added";
  // With "From a system" chosen, people picked or typed before stay on screen state but are not posted or asked.
  const posted = mode === "people" ? chosen : chosen.filter((id) => id === viewer);
  const byId = new Map(people.map((p) => [p.id, p]));
  const every = !workflow && (mine || (mode === "people" && (others.length > 0 || newOnes.length > 0))) ? askMe?.every?.[period as Period] : undefined;
  const quiet = Boolean(every) && !now;
  const sends = !quiet && mode === "people" && (others.some((id) => reaches(outcomeOf(id))) || newOnes.some((r) => reaches(r.outcome)) || (chosen.includes(viewer) && now));
  const asked = [...(mine ? ["me"] : []), ...(mode === "people" ? [...others.map((id) => byId.get(id)?.name.split(" ")[0] ?? "them"), ...newOnes.map((r) => r.name.trim().split(" ")[0])] : [])];
  useEffect(() => { onSends?.(sends); }, [sends, onSends]);
  useEffect(() => {
    const form = root.current?.closest("form");
    const read = (e: Event) => {
      const t = e.target as HTMLInputElement;
      if (t.matches("[data-workflow-select]")) setWorkflow(t.value);
      else if (t.name === "workflow_id") setWorkflow(t.checked ? t.value : "");
    };
    form?.addEventListener("change", read);
    return () => form?.removeEventListener("change", read);
  }, []);
  const label = (p: Sender) => (p.id === viewer ? "You" : p.name);
  const isNew = feed === "new" && mayCreateFeeds;
  const feedName = isNew ? newName.trim() : feeds.find((f) => f.id === feed)?.name;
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
    <div ref={root} className="grid gap-4">
        {every ? <input type="hidden" name="ask_every" value={now ? "1" : "0"} /> : mine && !now && <input type="hidden" name="ask_me" value="0" />}
        {posted.map((id) => <input key={id} type="hidden" name="submitters" value={id} />)}
        {mode === "people" && added.length > 0 && <input type="hidden" name="new_people" value={JSON.stringify(added.map(({ name, email }) => ({ name, email })))} />}
        {mode === "feed" && !demo && feed && !isNew && <input type="hidden" name="feeds" value={feed} />}
        {mode === "feed" && !demo && isNew && newName.trim() && <input type="hidden" name="new_feed" value={newName.trim()} />}
        {mode === "feed" && !demo && template && !misfit && feedName && <input type="hidden" name="template" value={template} />}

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
            {!chosen.length && !added.length && <span className="text-sm text-muted-foreground">Nobody yet</span>}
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
          {every && (
            <div className="grid gap-1 rounded-[var(--radius-card)] border border-border p-3 text-sm">
              <label className="flex min-h-11 items-start gap-3">
                <NativeCheckbox className="mt-0.5 size-5 sm:size-4" checked={now} onChange={(e) => setNow(e.target.checked)} />
                <span className="grid gap-1">
                  <span className="font-medium [overflow-wrap:anywhere]">Ask {whoIsAsked(asked)} every {period}</span>
                  <span className="text-muted-foreground [overflow-wrap:anywhere]">{now ? everyWords(every, asked.length === 1 && mine) : "Nobody is asked. Values can still be entered on the Metric's page."}</span>
                </span>
              </label>
              {now && <Link href={every.workflowId ? `/workflows/${every.workflowId}` : "/workflows"} target="_blank" className="ml-8 inline-flex min-h-11 items-center justify-self-start underline sm:min-h-0">Change</Link>}
            </div>
          )}
          {!every && mine && askMe && (
            <label className="flex min-h-11 items-start gap-3 rounded-[var(--radius-card)] border border-border p-3">
              <NativeCheckbox className="mt-0.5 size-5 sm:size-4" checked={now} onChange={(e) => setNow(e.target.checked)} />
              <span className="grid gap-1 text-sm">
                <span className="font-medium">Ask me now, when I save</span>
                <span className="text-muted-foreground [overflow-wrap:anywhere]">{askMeWords(askMe, now, workflow)}</span>
              </span>
            </label>
          )}
          {others.length > 0 && (
            <ul className="grid gap-1 text-sm text-muted-foreground [overflow-wrap:anywhere]">
              {others.map((id) => byId.get(id) && (!quiet || outcomeOf(id) !== "asked") && <li key={id}>{personWords(byId.get(id)!.name, outcomeOf(id), outlook?.roles[id], quiet)}</li>)}
            </ul>
          )}
          {added.map((r, i) => {
            const known = newOnes.find((n) => n.key === r.key);
            return (
              <div key={r.key} role="group" aria-label={`New person ${i + 1}`} className="grid gap-2 rounded-[var(--radius-card)] border border-border p-3">
                <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                  <label className="grid gap-1 text-sm">Name
                    <Input value={r.name} onChange={(e) => change(r.key, { name: e.target.value })} maxLength={80} required={mode === "people"} autoComplete="off" className="h-11 text-base md:h-9 md:text-sm" />
                  </label>
                  <label className="grid gap-1 text-sm">Email
                    <Input type="email" value={r.email} onChange={(e) => change(r.key, { email: e.target.value })} maxLength={200} required={mode === "people"} autoComplete="off" className="h-11 text-base md:h-9 md:text-sm" />
                  </label>
                  <Button type="button" variant="ghost" size="icon" className="max-sm:size-11 max-sm:justify-self-end" aria-label={`Remove new person ${i + 1}`} onClick={() => setAdded((rows) => rows.filter((x) => x.key !== r.key))}>
                    <X className="size-4" aria-hidden />
                  </Button>
                </div>
                {known && <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]" role="status">{r.name.trim()} is new. {personWords(r.name.trim(), known.outcome, known.role, quiet)}</p>}
              </div>
            );
          })}
          {outlook?.mayAddNew && added.length < 20 && (
            <Button type="button" variant="outline" size="sm" className="justify-self-start max-sm:min-h-11" onClick={() => setAdded((rows) => [...rows, { key: nextKey.current++, name: "", email: "" }])}>
              <Plus className="size-4" aria-hidden /> Add another person
            </Button>
          )}
        </div>

        <div hidden={mode !== "feed"} className="grid gap-2">
          {demo ? (
            <p className="rounded-[var(--radius-card)] border border-border p-4 text-sm">The demo connects no systems.</p>
          ) : feeds.length || mayCreateFeeds ? (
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
              <p className="text-xs text-muted-foreground">A Feed is a program that sends values in, such as n8n or a data warehouse. It sends through the API, which this turns on, and is never asked for a value.{chosen.length ? ` The ${chosen.length === 1 ? "person" : "people"} chosen under “Someone sends it” ${chosen.length === 1 ? "sends" : "send"} too.` : ""}</p>
            </>
          ) : (
            <p className="rounded-[var(--radius-card)] border border-border p-4 text-sm"><span className="font-medium">No Feed yet.</span> An Owner or Admin must set one up.</p>
          )}
        </div>
    </div>
  );
}
