"use client";
// Starting a dashboard (GLOSSARY: Dashboard, Dashboard Template, Slot, Pack; spec 0072): three ways stand together,
// empty, a template or a Pack, and only the chosen one's content shows. Empty is chosen when it opens, unless the button
// that opened it speaks of templates. A template's Slots are filled with the viewer's own Metrics; the core checks every
// Metric again, this only offers what the page sent. The Pack way is offered only to people who may add a Pack, and
// "Set it up" leaves for that Pack's own set-up.
import { useRef, useState, useTransition } from "react";
import type { NumberStyle } from "@ziffr/core/number-style";
import { useRouter } from "next/navigation";
import { LayoutDashboard } from "lucide-react";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { usePackOffered } from "@/components/from-a-pack";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createDashboardNamed } from "@/app/canvas-actions";
import { createFromDashboardTemplate } from "@/app/dashboard-template-actions";
import { fillsComplete } from "@ziffr/core/team-templates";
import type { DashboardTemplateSummary } from "@ziffr/core/dashboard-templates";
import { cn } from "@/lib/utils";
import { DashboardTemplatePreview } from "./preview";
import { WhenVisible } from "./template-browser";
import { SlotFills } from "./slot-fills";
import { DashboardPackChoices, useDashboardPacks } from "./new-dashboard-packs";

type Choice = { id: number; name: string };

type Way = "pack" | "template" | "empty";

const WAYS: { way: Way; title: string; sub: string }[] = [
  { way: "empty", title: "Empty", sub: "Add widgets yourself" },
  { way: "template", title: "A template", sub: "Our layouts with your numbers" },
  { way: "pack", title: "A Pack", sub: "Ready-made, with its numbers" },
];

const chosen = (on: boolean) => cn("cursor-pointer rounded-[var(--radius-stock)] border text-sm hover:bg-muted has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring", on ? "border-[var(--color-ink)] bg-muted" : "border-input");

/** The dialog for a new dashboard: empty, from a template with its Slots filled, or from a Pack. */
export function NewDashboardDialog({ open, onOpenChange, templates, metrics, tags = [], viewer = "", numberStyle, startWith = "empty" }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  templates: DashboardTemplateSummary[];
  metrics: Choice[];
  /** The Tags this person sees: a Slot of several may take all Metrics with one (GLOSSARY: Tag). */
  tags?: { id: string; name: string }[];
  /** Who looks: Sample Data needs a viewer, though it draws nobody's numbers. */
  viewer?: string;
  /** How the workspace writes numbers, for the Previews. */
  numberStyle: NumberStyle;
  /** The way chosen when the window opens: a button that speaks of templates opens it on them. */
  startWith?: "empty" | "template";
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [picked, setPicked] = useState<DashboardTemplateSummary["id"] | null>(null);
  const [name, setName] = useState("");
  const t = templates.find((x) => x.id === picked) ?? null;
  // Each Slot starts with the first Metric it was made with that this viewer sees, if any.
  const [fills, setFills] = useState<number[][]>([]);
  const [tagFills, setTagFills] = useState<(string | null)[]>([]);
  const pick = (id: DashboardTemplateSummary["id"]) => {
    setPicked(id);
    setTagFills([]);
    const next = templates.find((x) => x.id === id);
    setFills(next ? next.slots.map((s) => (s.exampleIds ?? []).filter((m) => metrics.some((x) => x.id === m)).slice(0, s.multiple ? 50 : 1)) : []);
  };
  const packOffered = usePackOffered();
  const [way, setWay] = useState<Way>(startWith);
  // An empty dashboard needs only its name, so the window then opens with the cursor there. Opened on the templates, it
  // is the chosen way that has the focus: a cursor in the name would raise a phone's keyboard over them.
  const nameField = useRef<HTMLInputElement>(null);
  const templateWay = useRef<HTMLInputElement>(null);
  // Asked for only once the Pack way is chosen, and kept here so that switching ways does not ask again.
  const packs = useDashboardPacks(way === "pack");
  const [pickedPack, setPickedPack] = useState<string | null>(null);
  const pack = packs.packs.find((p) => p.id === pickedPack) ?? null;
  const named = name.trim().length > 0;
  const ready = way === "pack" ? Boolean(pack)
    : way === "empty" ? named
      : named && Boolean(t) && fillsComplete(t!.slots, fills, tagFills);
  const make = () => {
    // The Pack's set-up pages stand outside the app's frame, so this is a whole page load.
    if (way === "pack") return window.location.assign(pack!.href);
    start(async () => {
      try {
        const id = unwrap(way === "template" ? await createFromDashboardTemplate(t!.id, name, fills, tagFills) : await createDashboardNamed(name));
        onOpenChange(false);
        router.push(`/dashboards/${id}`);
      } catch (e) {
        toast.error("Not done", { description: shown(e) });
      }
    });
  };
  // Each template is a card with a Preview drawn from Sample Data (#191), drawn once it scrolls into view.
  const option = (x: DashboardTemplateSummary) => (
    <li key={String(x.id)} className="min-w-0">
      <label className={cn("flex h-full flex-col gap-2 p-2.5", chosen(picked === x.id))}>
        <WhenVisible className="flex h-32 items-start justify-center overflow-hidden rounded-[var(--radius-input)] bg-[var(--color-paper-2)] p-1.5">
          {() => <DashboardTemplatePreview template={x} viewer={viewer} numberStyle={numberStyle} width={212} />}
        </WhenVisible>
        <span className="flex items-start gap-2">
          <input type="radio" name="template" checked={picked === x.id} onChange={() => pick(x.id)} className="mt-0.5 accent-[var(--color-ink)]" />
          <span><span className="font-medium">{x.name}</span><span className="block text-xs text-muted-foreground">{`${x.description ? `${x.description} ` : ""}${x.widgets} widget${x.widgets === 1 ? "" : "s"}${x.owner_id ? "" : ", from Ziffr"}.`}</span></span>
        </span>
      </label>
    </li>
  );
  const ways = WAYS.filter((w) => w.way !== "pack" || packOffered);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent initialFocus={startWith === "template" ? templateWay : nameField} className="flex max-h-[min(52rem,calc(100dvh-2rem))] flex-col gap-3 sm:max-w-3xl">
        <DialogTitle className="flex items-center gap-2"><LayoutDashboard aria-hidden className="size-4" /> New dashboard</DialogTitle>
        {/* Only the middle scrolls: the name and the buttons stay at the bottom. */}
        <form className="flex min-h-0 flex-1 flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (ready && !pending) make(); }}>
          <div className="-mx-1 min-h-0 flex-1 space-y-4 overflow-y-auto px-1 pb-1">
            <fieldset>
              <legend className="mb-1.5 text-sm font-medium">Start with</legend>
              <div className={cn("grid gap-2.5", ways.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
                {ways.map((w) => (
                  <label key={w.way} className={cn("flex min-h-11 items-start gap-2 p-2.5", chosen(way === w.way))}>
                    <input ref={w.way === "template" ? templateWay : undefined} type="radio" name="way" value={w.way} checked={way === w.way} onChange={() => setWay(w.way)} className="mt-0.5 accent-[var(--color-ink)]" />
                    <span><span className="font-medium">{w.title}</span><span className="block text-xs text-muted-foreground">{w.sub}</span></span>
                  </label>
                ))}
              </div>
            </fieldset>
            {way === "pack" && <DashboardPackChoices offer={packs} picked={pickedPack} onPick={setPickedPack} viewer={viewer} numberStyle={numberStyle} />}
            {way === "template" && (
              <div className="space-y-3">
                {metrics.length
                  ? <p className="text-sm text-muted-foreground">Pick a Metric for each of its places once, even when several widgets show it. Templates are drawn with sample data.</p>
                  : <p className="text-sm">You see no Metrics yet to fill a template with.{packOffered && " To start with ready-made ones, choose A Pack above."}</p>}
                <ul className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3" aria-label="Templates">{templates.map(option)}</ul>
                {t && <SlotFills slots={t.slots} metrics={metrics} fills={fills} onChange={setFills} tags={tags} tagFillable={t.tagFillable} tagFills={tagFills} onTagFills={setTagFills} />}
              </div>
            )}
          </div>
          <DialogFooter className="flex-col sm:items-center">
            {way !== "pack" && <label className="flex flex-1 items-center gap-2 text-sm font-medium">Name<Input ref={nameField} value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} placeholder={(way === "template" && t?.name) || "My dashboard"} /></label>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button type="submit" disabled={!ready || pending}>{way === "pack" ? "Set it up" : "Create dashboard"}</Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** A button that opens the dialog, for pages without one of their own. */
export function NewDashboardButton({ templates, metrics, tags, numberStyle, startWith, label = "New dashboard", variant = "default" }: { templates: DashboardTemplateSummary[]; metrics: Choice[]; tags?: { id: string; name: string }[]; numberStyle: NumberStyle; startWith?: "empty" | "template"; label?: string; variant?: "default" | "outline" }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant={variant} onClick={() => setOpen(true)}>{label}</Button>
      {open && <NewDashboardDialog open onOpenChange={setOpen} templates={templates} metrics={metrics} tags={tags} numberStyle={numberStyle} startWith={startWith} />}
    </>
  );
}
