"use client";
// Starting a dashboard (GLOSSARY: Dashboard, Dashboard Template, Slot, Pack; spec 0072): three ways stand together,
// empty, a template or a Pack, and only the chosen one's content shows. Empty is chosen when it opens, unless the button
// that opened it speaks of templates. A template's Slots are filled with the viewer's own Metrics; the core checks every
// Metric again, this only offers what the page sent. The Pack way is offered only to people who may add a Pack, and
// "Set it up" leaves for that Pack's own set-up.
import { useEffect, useId, useRef, useState, useTransition } from "react";
import type { NumberStyle } from "@ziffr/core/number-style";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { usePackOffered } from "@/components/from-a-pack";
import { SlideOverWindow } from "@/components/slide-over-window";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldContent, FieldDescription, FieldLabel, FieldLegend, FieldSet, FieldTitle } from "@/components/ui/field";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { createDashboardNamed } from "@/app/canvas-actions";
import { createFromDashboardTemplate } from "@/app/dashboard-template-actions";
import { fillsComplete } from "@ziffr/core/team-templates";
import type { DashboardTemplateSummary } from "@ziffr/core/dashboard-templates";
import { cn } from "@/lib/utils";
import { DashboardTemplatePreview } from "./preview";
import { WhenVisible } from "./template-browser";
import { SlotFills } from "./slot-fills";
import { useMadeMetrics } from "./use-made-metrics";
import { DashboardPackChoices, useDashboardPacks } from "./new-dashboard-packs";

type Choice = { id: number; name: string };

type Way = "pack" | "template" | "empty";

const WAYS: { way: Way; title: string; sub: string }[] = [
  { way: "empty", title: "Empty", sub: "Add widgets yourself" },
  { way: "template", title: "A template", sub: "Our layouts with your numbers" },
  { way: "pack", title: "From a Starter Kit…", sub: "Ready-made, with its numbers" },
];

type FormProps = {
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
};

/** The side panel for a new dashboard, mounted while `open`: empty, from a template with its Slots filled, or from a Pack. */
export function NewDashboardDialog({ open, ...form }: FormProps & { open: boolean }) {
  // The panel reads its content once, so what changes while it is open is the form's own state.
  return open ? <SlideOverWindow title="New dashboard" onClose={() => form.onOpenChange(false)}><NewDashboardForm {...form} /></SlideOverWindow> : null;
}

function NewDashboardForm({ onOpenChange, templates, metrics: listed, tags = [], viewer = "", numberStyle, startWith = "empty" }: FormProps) {
  const router = useRouter();
  const { metrics, newMetric } = useMadeMetrics(listed);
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
  const templateWay = useRef<HTMLElement>(null);
  const wayId = useId();
  const nameId = useId();
  // After the panel has taken focus itself, which it does as it opens.
  useEffect(() => {
    const timer = setTimeout(() => (startWith === "template" ? templateWay : nameField).current?.focus(), 50);
    return () => clearTimeout(timer);
  }, [startWith]);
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
        const made = way === "template" ? unwrap(await createFromDashboardTemplate(t!.id, name, fills, tagFills)) : { id: unwrap(await createDashboardNamed(name)), leftOut: [] };
        const id = made.id;
        if (made.leftOut.length) toast.info("Left out, not in your plan", { description: made.leftOut.join(", ") });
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
      <FieldLabel className="h-full">
        <Field>
          <WhenVisible className="flex h-32 items-start justify-center overflow-hidden rounded-[var(--radius-control)] bg-[var(--muted)] p-1.5">
            {() => <DashboardTemplatePreview template={x} viewer={viewer} numberStyle={numberStyle} width={212} />}
          </WhenVisible>
          <Field orientation="horizontal">
            <RadioGroupItem value={x.id} />
            <FieldContent>
              <FieldTitle>{x.name}</FieldTitle>
              <FieldDescription>{`${x.description ? `${x.description} ` : ""}${x.widgets} widget${x.widgets === 1 ? "" : "s"}${x.owner_id ? "" : ", from Ziffr"}.`}</FieldDescription>
            </FieldContent>
          </Field>
        </Field>
      </FieldLabel>
    </li>
  );
  const ways = WAYS.filter((w) => w.way !== "pack" || packOffered);
  return (
        <form className="phone-fields flex flex-col gap-4 pt-1" onSubmit={(e) => { e.preventDefault(); if (ready && !pending) make(); }}>
          <div className="space-y-4">
            <FieldSet className="gap-0">
              <FieldLegend id={wayId} variant="label" className="mb-1.5">Start with</FieldLegend>
              <RadioGroup name="way" aria-labelledby={wayId} value={way} onValueChange={(v) => setWay(v as Way)} className={cn("gap-2.5", ways.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
                {ways.map((w) => (
                  <FieldLabel key={w.way} className="h-full">
                    <Field orientation="horizontal">
                      <RadioGroupItem ref={w.way === "template" ? templateWay : undefined} value={w.way} />
                      <FieldContent>
                        <FieldTitle>{w.title}</FieldTitle>
                        <FieldDescription>{w.sub}</FieldDescription>
                      </FieldContent>
                    </Field>
                  </FieldLabel>
                ))}
              </RadioGroup>
            </FieldSet>
            {way === "pack" && <DashboardPackChoices offer={packs} picked={pickedPack} onPick={setPickedPack} viewer={viewer} numberStyle={numberStyle} />}
            {way === "template" && (
              <div className="space-y-3">
                {metrics.length
                  ? <p className="text-sm text-muted-foreground">Pick a Metric for each of its places once, even when several widgets show it. Templates are drawn with sample data.</p>
                  : <p className="text-sm">You see no Metrics yet to fill a template with.{newMetric && " Pick a template, then choose New Metric below it."}{packOffered && " To start with ready-made ones, choose From a Starter Kit above."}</p>}
                <RadioGroup name="template" aria-label="Templates" value={picked} onValueChange={(v) => pick(v as DashboardTemplateSummary["id"])}>
                  <ul className="grid gap-2.5 sm:grid-cols-2" aria-label="Templates">{templates.map(option)}</ul>
                </RadioGroup>
                {t && <SlotFills slots={t.slots} metrics={metrics} fills={fills} onChange={setFills} tags={tags} tagFillable={t.tagFillable} tagFills={tagFills} onTagFills={setTagFills} newMetric={newMetric} />}
              </div>
            )}
          </div>
          {/* The name and the buttons stay in view while the choices above them scroll. */}
          <div data-slot="panel-footer" className="sticky -bottom-4 -mx-4 -mb-4 flex flex-col gap-2 border-t border-border bg-popover px-4 py-3">
            {way !== "pack" && (
              <Field orientation="horizontal" className="flex-1 *:data-[slot=field-label]:flex-none">
                <FieldLabel htmlFor={nameId}>Name</FieldLabel>
                <Input id={nameId} ref={nameField} value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} placeholder={(way === "template" && t?.name) || "My dashboard"} />
              </Field>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button type="submit" disabled={!ready || pending}>{way === "pack" ? "Set it up" : "Create dashboard"}</Button>
            </div>
          </div>
        </form>
  );
}

/** A button that opens the panel, for pages without one of their own. */
export function NewDashboardButton({ templates, metrics, tags, numberStyle, startWith, label = "New dashboard", variant = "default" }: { templates: DashboardTemplateSummary[]; metrics: Choice[]; tags?: { id: string; name: string }[]; numberStyle: NumberStyle; startWith?: "empty" | "template"; label?: string; variant?: "default" | "outline" }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant={variant} onClick={() => setOpen(true)}>{label}</Button>
      {open && <NewDashboardDialog open onOpenChange={setOpen} templates={templates} metrics={metrics} tags={tags} numberStyle={numberStyle} startWith={startWith} />}
    </>
  );
}
