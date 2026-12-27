"use client";
// Before a Starter Kit that sets up several Workspaces is installed (GLOSSARY: Kit Solution, Kit Workspace): how many
// Workspaces will be made, what each one is for, who fills each role, the price words and the titles of its Partner Links.
// The core checks every choice again; this sends only ids of Members it was given.
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { UNSIGNED_WARNING } from "@ziffr/core/pack";
import { proposedSolutionShares } from "@ziffr/core/solution-shares";
import type { SolutionChoices, SolutionPreview, SolutionWorkspacePlan } from "@ziffr/core/solutions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { shown } from "@/lib/action-error";

const count = (n: number, one: string) => (n ? `${n} ${one}${n === 1 ? "" : "s"}` : "");

type Position = SolutionWorkspacePlan["positions"][number];
type Line = { repeat: string; name: string; people: Record<string, string[]> };
// Who was picked, per "workspace position", and the lines named, per workspace.
type Picked = Record<string, string[]>;

/** The dialog that says what installing a Kit Solution makes and asks who fills each role. */
export function SolutionDialog({ preview, from, onClose, onInstall }: { preview: SolutionPreview; /** Who offered it, for a Kit Offer. */ from?: string; onClose: () => void; onInstall: (choices: SolutionChoices) => Promise<void> }) {
  const [picked, setPicked] = useState<Picked>({});
  const [lines, setLines] = useState<Record<string, Line[]>>({});
  // Only what the person changed; everything else is as suggested.
  const [shared, setShared] = useState<Record<string, boolean>>({});
  const [unsigned, setUnsigned] = useState(false);
  const [assistant, setAssistant] = useState(false);
  const [pending, start] = useTransition();
  const n = preview.workspaces.length;
  const ready = !preview.blocked && (unsigned || !preview.unsigned) && (assistant || !preview.assistantTexts.length);
  const nameOf = (key: string) => preview.workspaces.find((w) => w.key === key)?.name ?? key;

  const filled = (w: SolutionWorkspacePlan, repeat: string | null, at: (p: Position) => string[]) =>
    w.positions.filter((p) => p.repeat === repeat && at(p).length).map((p) => ({ position: p.key, people: at(p) }));
  const peopleOf = (w: SolutionWorkspacePlan) => filled(w, null, (p) => picked[`${w.key} ${p.key}`] ?? []);
  const linesOf = (w: SolutionWorkspacePlan) => (lines[w.key] ?? []).filter((l) => l.name.trim())
    .map((l) => ({ repeat: l.repeat, name: l.name.trim(), people: filled(w, l.repeat, (p) => l.people[p.key] ?? []) }));
  const sharesOf = (w: SolutionWorkspacePlan) => proposedSolutionShares(w, peopleOf(w), linesOf(w), preview.installer);
  const isTicked = (w: SolutionWorkspacePlan, s: { id: string; suggested: boolean }) => shared[`${w.key} ${s.id}`] ?? s.suggested;
  const personName = (id: string) => preview.people.find((p) => p.id === id)?.name ?? "Someone";

  const install = () => start(async () => {
    try {
      await onInstall({
        unsigned, assistantTexts: assistant,
        people: Object.fromEntries(preview.workspaces.map((w) => [w.key, peopleOf(w)])),
        lines: Object.fromEntries(preview.workspaces.map((w) => [w.key, linesOf(w)])),
        shares: Object.fromEntries(preview.workspaces.map((w) => [w.key, sharesOf(w).filter((s) => isTicked(w, s)).map((s) => s.id)])),
      });
    } catch (e) {
      toast.error("Nothing was added", { description: shown(e) });
    }
  });

  const role = (p: Position, value: string[], set: (next: string[]) => void, id: string) => (
    <div key={p.key} className="space-y-1">
      {p.people === "one" ? (
        <label htmlFor={id} className="block text-sm font-medium">{p.name}</label>
      ) : <p id={id} className="text-sm font-medium">{p.name}</p>}
      {p.hint && <p className="text-xs text-muted-foreground">{p.hint}</p>}
      {p.people === "one" ? (
        <NativeSelect id={id} className="w-full max-sm:[&_select]:h-11 max-sm:[&_select]:text-base" value={value[0] ?? ""} onChange={(e) => set(e.target.value ? [e.target.value] : [])}>
          <NativeSelectOption value="">You (decide later)</NativeSelectOption>
          {preview.people.map((person) => <NativeSelectOption key={person.id} value={person.id}>{person.name}</NativeSelectOption>)}
        </NativeSelect>
      ) : (
        <ul aria-labelledby={id} className="space-y-0.5">
          {preview.people.map((person) => (
            <li key={person.id}>
              <label className="flex min-h-11 items-center gap-2 text-sm sm:min-h-8">
                <NativeCheckbox checked={value.includes(person.id)} onChange={(e) => set(e.target.checked ? [...value, person.id] : value.filter((x) => x !== person.id))} /> {person.name}
              </label>
            </li>
          ))}
          <li className="text-xs text-muted-foreground">Pick none and you hold it.</li>
        </ul>
      )}
    </div>
  );

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !pending) onClose(); }}>
      <DialogContent size="lg" className="[overflow-wrap:anywhere]">
        <DialogHeader>
          <DialogTitle>{preview.name}</DialogTitle>
          <DialogDescription>
            {preview.author}, version {preview.version}.{from ? ` Offered by ${from}.` : ""} This creates {n === 1 ? "one new Workspace" : `${n} new Workspaces`} in your Organisation.
          </DialogDescription>
        </DialogHeader>
        {preview.description && <p className="text-sm">{preview.description}</p>}
        {(preview.price || preview.trialDays !== null) && (
          <p className="text-sm">
            {[preview.price, preview.priceDescription].filter(Boolean).map((t) => String(t).replace(/\.$/, "")).join(". ")}{preview.price || preview.priceDescription ? "." : ""}
            {preview.trialDays !== null && ` Trial: ${preview.trialDays} days.`}
          </p>
        )}
        {preview.links.length > 0 && (
          <section className="text-sm">
            <h3 className="font-medium">Links that come with it</h3>
            <ul className="mt-1 space-y-1">{preview.links.map((l, i) => (
              <li key={i}>{l.title} <span className="text-muted-foreground">({l.host}{l.after ? `, after ${l.after === "trial" ? "the trial" : "unlocking"}` : ""}){l.description ? `. ${l.description}` : ""}</span></li>
            ))}</ul>
          </section>
        )}
        {preview.workspaces.map((w) => (
          <section key={w.key} aria-label={w.name} className="space-y-3 rounded-[var(--radius-card)] border border-border p-3">
            <div>
              <h3 className="font-medium">{w.name}</h3>
              {w.summary && <p className="text-sm">{w.summary}</p>}
              <p className="text-xs text-muted-foreground">{[count(w.metrics, "Metric"), count(w.dashboards, "Dashboard Template"), count(w.workflows, "Workflow Template")].filter(Boolean).join(", ")}</p>
            </div>
            {w.positions.filter((p) => p.repeat === null).map((p) => role(p, picked[`${w.key} ${p.key}`] ?? [], (next) => setPicked((now) => ({ ...now, [`${w.key} ${p.key}`]: next })), `role-${w.key}-${p.key}`))}
            {w.repeats.map((r) => {
              const mine = lines[w.key] ?? [];
              const change = (at: number, next: Partial<Line> | null) => setLines((now) => ({ ...now, [w.key]: (now[w.key] ?? []).flatMap((l, i) => (i !== at ? [l] : next ? [{ ...l, ...next }] : [])) }));
              return (
                <div key={r.key} className="space-y-2">
                  <p className="text-sm font-medium">{r.name}</p>
                  {mine.map((l, i) => l.repeat === r.key && (
                    <div key={i} className="space-y-2 border-l-2 border-border pl-3">
                      <div className="flex gap-2">
                        <Input aria-label={`Name of this ${r.name}`} placeholder="Name" maxLength={60} className="max-sm:h-11 max-sm:text-base" value={l.name} onChange={(e) => change(i, { name: e.target.value })} />
                        <Button type="button" variant="ghost" className="max-sm:h-11" onClick={() => change(i, null)}>Remove</Button>
                      </div>
                      {w.positions.filter((p) => p.repeat === r.key).map((p) => role(p, l.people[p.key] ?? [], (next) => change(i, { people: { ...l.people, [p.key]: next } }), `role-${w.key}-${i}-${p.key}`))}
                    </div>
                  ))}
                  <Button type="button" variant="outline" className="max-sm:h-11" onClick={() => setLines((now) => ({ ...now, [w.key]: [...(now[w.key] ?? []), { repeat: r.key, name: "", people: {} }] }))}>Add {r.name}</Button>
                </div>
              );
            })}
            {sharesOf(w).length > 0 && (
              <fieldset className="space-y-0.5">
                <legend className="text-sm font-medium">Share with them</legend>
                {sharesOf(w).map((s) => (
                  <label key={s.id} className="flex min-h-11 items-center gap-2 text-sm sm:min-h-8">
                    <NativeCheckbox checked={isTicked(w, s)} onChange={(e) => setShared((now) => ({ ...now, [`${w.key} ${s.id}`]: e.target.checked }))} />
                    <span>{personName(s.person)} can {s.role === "editor" ? "edit" : "see"} the {s.object === "metric" ? "Metric" : "dashboard"} &ldquo;{s.item}&rdquo;
                      {s.showsMore && <span className="block text-xs text-muted-foreground">This may show them more than they send themselves.</span>}</span>
                  </label>
                ))}
              </fieldset>
            )}
          </section>
        ))}
        {preview.offers.length > 0 && (
          <section className="text-sm">
            <h3 className="font-medium">Numbers shared between them</h3>
            <ul className="mt-1 space-y-0.5">{preview.offers.map((o, i) => <li key={i}>{o.metric}: from {nameOf(o.from)} to {nameOf(o.to)}</li>)}</ul>
          </section>
        )}
        <p className="text-sm text-muted-foreground">A person you pick joins only the Workspace of their role. You are the Owner of every one.{preview.room !== null ? ` Your Organisation has room for ${preview.room} more.` : ""}</p>
        {preview.unsigned && <label className="flex min-h-11 items-start gap-2 text-sm sm:min-h-0"><NativeCheckbox checked={unsigned} onChange={(e) => setUnsigned(e.target.checked)} className="mt-0.5" /> <span>{UNSIGNED_WARNING} I add it anyway.</span></label>}
        {preview.assistantTexts.length > 0 && (
          <div className="space-y-1 text-sm">
            <ul className="space-y-1 text-xs">{preview.assistantTexts.map((t) => <li key={t.path}><code>{t.path}</code>: &ldquo;{t.text}&rdquo;</li>)}</ul>
            <label className="flex min-h-11 items-start gap-2 sm:min-h-0"><NativeCheckbox checked={assistant} onChange={(e) => setAssistant(e.target.checked)} className="mt-0.5" /> I read the words aimed at assistants.</label>
          </div>
        )}
        {preview.blocked && <p role="alert" className="text-sm text-destructive">{preview.blocked}</p>}
        <DialogFooter>
          <Button variant="outline" className="max-sm:h-11" disabled={pending} onClick={onClose}>Cancel</Button>
          <Button className="max-sm:h-11" disabled={!ready || pending} onClick={install}>{pending ? "Creating..." : n === 1 ? "Create the Workspace" : `Create ${n} Workspaces`}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
