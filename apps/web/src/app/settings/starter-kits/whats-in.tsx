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

/** A tab lists one kind of thing, or two that go into the Pack alike. `source` is how `held` names one. */
const TABS: { label: string; kinds: { kind: PackDraftKind; source: string }[] }[] = [
  { label: "Dashboards", kinds: [{ kind: "dashboards", source: "dashboard" }] },
  { label: "Decks", kinds: [{ kind: "decks", source: "deck" }] },
  { label: "Workflows", kinds: [{ kind: "workflows", source: "workflow" }] },
  { label: "Widgets", kinds: [{ kind: "savedWidgets", source: "saved-widget" }, { kind: "widgets", source: "widget" }] },
  { label: "Themes", kinds: [{ kind: "themes", source: "theme" }] },
  { label: "App Looks", kinds: [{ kind: "looks", source: "look" }] },
  { label: "Metrics", kinds: [{ kind: "metrics", source: "metric" }] },
];

/** What a tab says when the viewer has nothing of its kind to take. */
const NONE: Record<string, string> = {
  Dashboards: "No dashboard here. A Starter Kit takes a dashboard you may change, when you see every Metric on it.",
  Decks: "No deck here. A Starter Kit takes a deck of your own.",
  Workflows: "No Workflow in this Workspace yet.",
  Widgets: "No widget here. A Starter Kit takes a saved Widget Template, or a widget on a dashboard you may change, when you see every Metric it shows.",
  Themes: "No Theme in this Workspace yet.",
  "App Looks": "No saved App Look in this Workspace yet. Save one on the Appearance page.",
  Metrics: "You see no Metric yet.",
};

/** What a save did: what went in, what came along and what stayed out. */
function Taken({ taken }: { taken: Pick<PackDraftTaken, "added" | "cameAlong" | "leftOut"> }) {
  return (
    <div role="status" className="stock space-y-2 rounded-[var(--radius-card)] p-4 text-sm [overflow-wrap:anywhere]">
      <p><span className="font-medium">In the Starter Kit:</span> {taken.added.length ? taken.added.join(", ") : "nothing new"}</p>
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
  const count = Object.values(pick).reduce((n: number, ids) => n + (ids?.length ?? 0), 0);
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
          <Link className="inline-flex min-h-11 items-center underline" href={`/settings/starter-kits/drafts/${taken.id}`}>Open the draft</Link>
          <Link className="inline-flex min-h-11 items-center underline" href="/settings/starter-kits?view=mine">Back to Starter Kits</Link>
        </p>
      </div>
    );
  }
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
      {taken && <Taken taken={taken} />}
      {!draftId && (
        <div className="max-w-md space-y-1.5">
          <Label htmlFor="pack-name">Name of your Starter Kit</Label>
          <Input id="pack-name" className="h-11" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
      )}
      <Tabs defaultValue="Dashboards">
        <TabsList className="max-w-full flex-wrap justify-start group-data-horizontal/tabs:h-auto">
          {TABS.map((t) => {
            const n = t.kinds.reduce((sum, k) => sum + (pick[k.kind]?.length ?? 0), 0);
            return <TabsTrigger key={t.label} value={t.label} className="h-11 flex-none px-3">{t.label}{n ? ` (${n})` : ""}</TabsTrigger>;
          })}
          {options.hierarchies.length > 0 && <TabsTrigger value="Hierarchies" className="h-11 flex-none px-3">Hierarchies{pick.hierarchies?.length ? ` (${pick.hierarchies.length})` : ""}</TabsTrigger>}
        </TabsList>
        {TABS.map((t) => (
          <TabsContent key={t.label} value={t.label}>
            {!t.kinds.some((k) => options[k.kind].length) ? <p className="py-2 text-muted-foreground">{NONE[t.label]}</p> : (
              <ul>
                {t.kinds.flatMap(({ kind, source }) => options[kind].map((o) => {
                  const inIt = held.includes(`${source}:${o.id}`);
                  const detail = inIt ? "In the Starter Kit" : o.detail || (kind === "savedWidgets" ? "Saved Widget Template" : "");
                  return (
                    <li key={`${kind}:${o.id}`}>
                      <label className="flex min-h-11 items-center gap-3 py-1">
                        <Checkbox disabled={inIt || pending} checked={inIt || (pick[kind]?.includes(o.id) ?? false)} onCheckedChange={(on) => toggle(kind, o.id, on === true)} />
                        <span className="min-w-0 [overflow-wrap:anywhere]">{o.name}</span>
                        {detail && <span className="text-xs text-muted-foreground">{detail}</span>}
                      </label>
                    </li>
                  );
                }))}
              </ul>
            )}
          </TabsContent>
        ))}
        {options.hierarchies.length > 0 && (
          <TabsContent value="Hierarchies">
            <ul>
              {options.hierarchies.map((o) => (
                <li key={o.id}>
                  <label className="flex min-h-11 items-center gap-3 py-1">
                    <Checkbox disabled={pending} checked={pick.hierarchies?.includes(o.id) ?? false} onCheckedChange={(on) => setPick((p) => ({ ...p, hierarchies: on === true ? [...(p.hierarchies ?? []), o.id] : (p.hierarchies ?? []).filter((x) => x !== o.id) }))} />
                    <span className="min-w-0 [overflow-wrap:anywhere]">{o.name}</span>
                    <span className="text-xs text-muted-foreground">{o.detail}</span>
                  </label>
                </li>
              ))}
            </ul>
          </TabsContent>
        )}
      </Tabs>
      <p className="text-sm text-muted-foreground">One thing is enough. The Metrics a dashboard, deck or widget shows come along. A Starter Kit holds no values and no people.</p>
      <Button type="submit" className="h-11" disabled={pending || !count || (!draftId && !name.trim())}>{draftId ? "Add to the Starter Kit" : "Save the draft"}</Button>
    </form>
  );
}
