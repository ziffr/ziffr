"use client";
// Step 1 of making a Pack, "What's in it" (spec 0073, ticket 3; GLOSSARY: Pack Draft): a tab for each kind of thing,
// with the real ones of the Workspace to tick; saving makes the draft, or adds to it, and says what went in, what came
// along and what stayed out. The browser gets names and ids of what the viewer may take and sends ids back; the core
// checks every one again.
import { useState, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { addPickToDraft, createDraftFromPick } from "@/app/pack-draft-actions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { shown, unwrap } from "@/lib/action-error";
import type { PackDraftKind, PackDraftOptions, PackDraftPick, PackDraftTaken } from "@ziffr/core/pack-draft-items";

const TABS: { kind: PackDraftKind; label: string; source: string }[] = [
  { kind: "dashboards", label: "Dashboards", source: "dashboard" },
  { kind: "decks", label: "Decks", source: "deck" },
  { kind: "workflows", label: "Workflows", source: "workflow" },
  { kind: "themes", label: "Themes", source: "theme" },
  { kind: "metrics", label: "Metrics", source: "metric" },
];

/** What a tab says when the viewer has nothing of its kind to take. */
const NONE: Record<PackDraftKind, string> = {
  dashboards: "No dashboard here. A Pack takes a dashboard you may change, when you see every Metric on it.",
  decks: "No deck here. A Pack takes a deck of your own.",
  workflows: "No Workflow in this Workspace yet.",
  themes: "No Theme in this Workspace yet.",
  metrics: "You see no Metric yet.",
};

/** What a save did: what went in, what came along and what stayed out. */
export function Taken({ taken }: { taken: Pick<PackDraftTaken, "added" | "cameAlong" | "leftOut"> }) {
  return (
    <div role="status" className="stock space-y-2 rounded-[var(--radius-card)] p-4 text-sm [overflow-wrap:anywhere]">
      <p><span className="font-medium">In the Pack:</span> {taken.added.length ? taken.added.join(", ") : "nothing new"}</p>
      {!!taken.cameAlong.length && <p><span className="font-medium">Metrics that came along, because they are needed:</span> {taken.cameAlong.join(", ")}</p>}
      {!!taken.leftOut.length && (
        <div>
          <p className="font-medium">Left out</p>
          <ul className="list-disc pl-5">
            {taken.leftOut.map((l, i) => <li key={i}>{l.name}: {l.why}</li>)}
          </ul>
        </div>
      )}
    </div>
  );
}

/** The picker. Without `draftId` it asks for a name and makes a draft; with it, it adds to that draft. `held` names
 * what the draft took already (“deck:5”). */
export function WhatsIn({ options, draftId, held = [] }: { options: PackDraftOptions; draftId?: string; held?: string[] }) {
  const [name, setName] = useState("");
  const [pick, setPick] = useState<PackDraftPick>({});
  const [taken, setTaken] = useState<PackDraftTaken | null>(null);
  const [pending, start] = useTransition();
  const count = Object.values(pick).reduce((n, ids) => n + (ids?.length ?? 0), 0);
  const toggle = (kind: PackDraftKind, id: number, on: boolean) => setPick((p) => ({ ...p, [kind]: on ? [...(p[kind] ?? []), id] : (p[kind] ?? []).filter((x) => x !== id) }));
  const save = () => start(async () => {
    try {
      const done = unwrap(draftId ? await addPickToDraft(draftId, pick) : await createDraftFromPick(name, pick));
      setTaken(done);
      setPick({});
    } catch (e) {
      toast.error("Nothing was saved", { description: shown(e) });
    }
  });

  // A new draft is made once: from here on it is opened, not made again.
  if (taken && !draftId) {
    return (
      <div className="space-y-4">
        <Taken taken={taken} />
        <p className="flex flex-wrap gap-x-4">
          <Link className="inline-flex min-h-11 items-center underline" href={`/settings/packs/drafts/${taken.id}`}>Open the draft</Link>
          <Link className="inline-flex min-h-11 items-center underline" href="/settings/packs">Back to Packs</Link>
        </p>
      </div>
    );
  }
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
      {taken && <Taken taken={taken} />}
      {!draftId && (
        <div className="max-w-md space-y-1.5">
          <Label htmlFor="pack-name">Name of your Pack</Label>
          <Input id="pack-name" className="h-11" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
      )}
      <Tabs defaultValue="dashboards">
        <TabsList className="max-w-full flex-wrap justify-start group-data-horizontal/tabs:h-auto">
          {TABS.map((t) => <TabsTrigger key={t.kind} value={t.kind} className="h-11 flex-none px-3">{t.label}{pick[t.kind]?.length ? ` (${pick[t.kind]!.length})` : ""}</TabsTrigger>)}
        </TabsList>
        {TABS.map((t) => (
          <TabsContent key={t.kind} value={t.kind}>
            {!options[t.kind].length ? <p className="py-2 text-muted-foreground">{NONE[t.kind]}</p> : (
              <ul>
                {options[t.kind].map((o) => {
                  const inIt = held.includes(`${t.source}:${o.id}`);
                  return (
                    <li key={o.id}>
                      <label className="flex min-h-11 items-center gap-3 py-1">
                        <Checkbox disabled={inIt || pending} checked={inIt || (pick[t.kind]?.includes(o.id) ?? false)} onCheckedChange={(on) => toggle(t.kind, o.id, on === true)} />
                        <span className="min-w-0 [overflow-wrap:anywhere]">{o.name}</span>
                        {(inIt || o.detail) && <span className="text-xs text-muted-foreground">{inIt ? "In the Pack" : o.detail}</span>}
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
          </TabsContent>
        ))}
      </Tabs>
      <p className="text-sm text-muted-foreground">One thing is enough. The Metrics a dashboard or deck shows come along. A Pack holds no values and no people.</p>
      <Button type="submit" className="h-11" disabled={pending || !count || (!draftId && !name.trim())}>{draftId ? "Add to the Pack" : "Save the draft"}</Button>
    </form>
  );
}
