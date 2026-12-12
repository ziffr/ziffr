"use client";
// What a Pack Draft holds (spec 0073, ticket 3; GLOSSARY: Pack Draft), with "Take it again" for an item that was taken
// from the Workspace, which shows what would change and saves only that, once confirmed, and "Remove", which says what
// else goes before anything does. The browser gets keys, names and what would change in the viewer's own draft.
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { previewRemoval, previewRetake, removeDraftItem, takeItAgain } from "@/app/pack-draft-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { shown, unwrap } from "@/lib/action-error";
import type { PackDraftRetake } from "@ziffr/core/pack-draft-items";
import type { PackDraftRemoval } from "@ziffr/core/pack-draft-remove";

/** An item as the page lists it. */
export type ListedItem = { key: string; kind: string; name: string; detail: string | null; canRetake: boolean };

const KINDS: [string, string][] = [["dashboards", "Dashboards"], ["decks", "Decks"], ["workflows", "Workflows"], ["widgets", "Widgets"], ["themes", "Themes"], ["metrics", "Metrics"], ["views", "View Designs"], ["analyses", "Analyses"]];

// A widget is often called like its Metric, so words about one say what it is and how it is drawn.
const said = (i: ListedItem) => (i.kind === "widgets" ? `the widget ${i.name}${i.detail ? ` (${i.detail})` : ""}` : i.name);

/** The items of one draft, by kind. */
export function DraftItems({ draftId, items }: { draftId: string; items: ListedItem[] }) {
  const [asked, setAsked] = useState<{ key: string; preview: PackDraftRetake } | null>(null);
  const [removing, setRemoving] = useState<{ key: string; preview: PackDraftRemoval } | { key: string; refused: string } | null>(null);
  const [problem, setProblem] = useState<{ key: string; text: string } | null>(null);
  const [pending, start] = useTransition();
  const named = (key: string, name: string) => said({ ...items.find((i) => i.key === key)!, name });
  const lookRemoval = (key: string) => start(async () => {
    setProblem(null);
    try {
      setRemoving({ key, preview: unwrap(await previewRemoval(draftId, key)) });
    } catch (e) {
      setRemoving({ key, refused: shown(e) ?? "It could not be removed." });
    }
  });
  const remove = () => start(async () => {
    if (!removing || !("preview" in removing)) return;
    try {
      const done = unwrap(await removeDraftItem(draftId, removing.key, removing.preview.stamp));
      toast.success(`${named(removing.key, done.name)} was removed from the Starter Kit`);
      setRemoving(null);
    } catch (e) {
      setRemoving({ key: removing.key, refused: shown(e) ?? "It could not be removed." });
    }
  });
  const look = (key: string) => start(async () => {
    setProblem(null);
    try {
      setAsked({ key, preview: unwrap(await previewRetake(draftId, key)) });
    } catch (e) {
      setProblem({ key, text: shown(e) ?? "It could not be taken again." });
    }
  });
  const take = () => start(async () => {
    if (!asked) return;
    try {
      const done = unwrap(await takeItAgain(draftId, asked.key, asked.preview.stamp));
      toast.success(`${named(asked.key, done.name)} was taken again`);
      setAsked(null);
    } catch (e) {
      setAsked(null);
      setProblem({ key: asked.key, text: shown(e) ?? "It could not be taken again." });
    }
  });
  const p = asked?.preview;
  const nothing = p && !p.changes.length && !p.cameAlong.length;
  return (
    <div className="space-y-4">
      {KINDS.filter(([kind]) => items.some((i) => i.kind === kind)).map(([kind, label]) => (
        <section key={kind} aria-labelledby={`in-${kind}`}>
          <h3 id={`in-${kind}`} className="text-sm font-medium">{label}</h3>
          <ul className="divide-y divide-border">
            {items.filter((i) => i.kind === kind).map((i) => (
              <li key={i.key} className="flex min-h-11 flex-wrap items-center justify-between gap-2 py-1 text-sm">
                <span className="min-w-0 [overflow-wrap:anywhere]">{i.name}{i.kind === "widgets" && <span className="text-muted-foreground"> (widget{i.detail ? `, ${i.detail}` : ""})</span>}</span>
                <span className="ml-auto flex flex-wrap justify-end gap-2">
                  {i.canRetake && <Button variant="outline" className="h-11" disabled={pending} aria-label={`Take ${said(i)} again`} onClick={() => look(i.key)}>Take it again</Button>}
                  <Button variant="outline" className="h-11" disabled={pending} aria-label={`Remove ${said(i)}`} onClick={() => lookRemoval(i.key)}>Remove</Button>
                </span>
                {problem?.key === i.key && <p role="alert" className="w-full text-destructive [overflow-wrap:anywhere]">{problem.text}</p>}
              </li>
            ))}
          </ul>
        </section>
      ))}
      <Dialog open={asked !== null} onOpenChange={(open) => { if (!open) setAsked(null); }}>
        {p && (
          <DialogContent className="max-h-[85dvh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="[overflow-wrap:anywhere]">Take {named(asked.key, p.name)} again?</DialogTitle>
              <DialogDescription>{nothing ? "Nothing changed since it was taken." : "This item in the draft is replaced. Everything else in the Starter Kit stays as it is."}</DialogDescription>
            </DialogHeader>
            <ul className="space-y-2 text-sm [overflow-wrap:anywhere]">
              {p.changes.map((c, n) => (
                <li key={n}>
                  <span className="font-medium">{c.what}</span>
                  <span className="block text-muted-foreground">Was: {c.before ?? "not there"}</span>
                  <span className="block">Now: {c.after ?? "not there"}</span>
                </li>
              ))}
              {p.moreChanges > 0 && <li>And {p.moreChanges} more changes.</li>}
              {!!p.cameAlong.length && <li>Metrics that come along: {p.cameAlong.join(", ")}</li>}
              {p.leftOut.map((l, n) => <li key={`out-${n}`}>Left out, {l.name}: {l.why}</li>)}
            </ul>
            <DialogFooter>
              <Button variant="outline" className="h-11" onClick={() => setAsked(null)}>{nothing ? "Close" : "Cancel"}</Button>
              {!nothing && <Button className="h-11" disabled={pending} onClick={take}>Take it again</Button>}
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
      <Dialog open={removing !== null} onOpenChange={(open) => { if (!open) setRemoving(null); }}>
        {removing && ("preview" in removing ? (
          <DialogContent className="max-h-[85dvh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="[overflow-wrap:anywhere]">Remove {named(removing.key, removing.preview.name)} from the Starter Kit?</DialogTitle>
              <DialogDescription>Only the draft changes. Everything in your Workspace stays.</DialogDescription>
            </DialogHeader>
            {removing.preview.alsoGoes.length > 0 && <p className="text-sm [overflow-wrap:anywhere]">Also goes, because nothing else in the Starter Kit needs it: {removing.preview.alsoGoes.join(", ")}</p>}
            <DialogFooter>
              <Button variant="outline" className="h-11" onClick={() => setRemoving(null)}>Cancel</Button>
              <Button variant="destructive" className="h-11" disabled={pending} onClick={remove}>Remove</Button>
            </DialogFooter>
          </DialogContent>
        ) : (
          <DialogContent className="max-h-[85dvh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="[overflow-wrap:anywhere]">Not removed: {named(removing.key, items.find((i) => i.key === removing.key)?.name ?? removing.key)}</DialogTitle>
              <DialogDescription role="alert" className="text-destructive [overflow-wrap:anywhere]">{removing.refused}</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" className="h-11" onClick={() => setRemoving(null)}>Close</Button>
            </DialogFooter>
          </DialogContent>
        ))}
      </Dialog>
    </div>
  );
}
