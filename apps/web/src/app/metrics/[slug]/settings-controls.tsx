"use client";
// The buttons of the Settings tab that open something (GLOSSARY: Source, Derived Metric, Workflow): "Change source",
// "Edit formula", "Use a separate one" and "Correct a value". Each only asks; the core decides who may.
import { useEffect, useState, useTransition } from "react";
import { fileNameKey } from "@/app/sources/spreadsheet/shared";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { FormulaChoice } from "@ziffr/core/derived-metrics";
import { Button, buttonVariants } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { shown, unwrap } from "@/lib/action-error";
import { separateWorkflow } from "@/app/workflow-actions";
import { FormulaField } from "../new/formula-field";
import { setMetricFormulaAction } from "./formula-actions";
import { OPEN_METRIC_DIALOG } from "./settings-danger";

const TAP = "max-md:min-h-11 pointer-coarse:min-h-11";

/** The file a Spreadsheet Source reads: its name (which never leaves this browser), where in it, and when. */
export function SheetFileLine({ sourceId, rest, uploaded }: { sourceId: number; rest: string; uploaded: string }) {
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    try { setName(localStorage.getItem(fileNameKey(sourceId))); } catch { /* no storage: the plain words stand */ }
  }, [sourceId]);
  return <>{[name ?? "Your spreadsheet", rest, `uploaded ${uploaded}`].filter(Boolean).join(" · ")}</>;
}

/** Where a Metric's numbers come from, as "Change source" offers it. */
export type SourceKind = "people" | "file" | "system" | "calculated";

const CHOICES: { kind: SourceKind; name: string; help: string }[] = [
  { kind: "people", name: "People type it in", help: "You or colleagues are asked for it." },
  { kind: "file", name: "A spreadsheet file", help: "Upload it, or have it fetched." },
  { kind: "system", name: "Another system", help: "A Feed from your CRM, accounting or n8n." },
  { kind: "calculated", name: "Calculated", help: "A formula from other Metrics. Chosen when a Metric is made: make a new one for this." },
];

/** The "Change source" chooser. A file or a Feed goes to "Connect it"; for people the person adds who types it. */
export function ChangeSource({ slug, current, now }: { slug: string; current: SourceKind; now: string }) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<SourceKind>(current);
  const router = useRouter();
  const use = () => {
    setOpen(false);
    if (picked === "file") router.push(`/metrics/${slug}/connect?way=spreadsheet`);
    else if (picked === "system") router.push(`/metrics/${slug}/connect?way=system`);
    else {
      // Open the list of people, wherever it is folded away, and bring it into view.
      const list = document.getElementById("who-submits");
      list?.closest("details")?.setAttribute("open", "");
      list?.scrollIntoView({ block: "center" });
    }
  };
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger className={`inline-flex cursor-pointer items-center text-sm text-muted-foreground underline ${TAP}`}>Change source</SheetTrigger>
      <SheetContent size="wide" className="gap-4 overflow-y-auto p-5">
        <SheetTitle className="pr-10 leading-snug">Change source</SheetTitle>
        <p className="text-sm text-muted-foreground">{now}</p>
        <p className="text-sm font-medium">Where should the numbers come from?</p>
        <RadioGroup aria-label="Where should the numbers come from?" value={picked} onValueChange={(v) => setPicked(v as SourceKind)}>
          {CHOICES.map((c) => (
            <label key={c.kind} className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-border p-3 has-data-checked:border-primary has-data-disabled:cursor-default has-data-disabled:opacity-60">
              <RadioGroupItem value={c.kind} className="mt-0.5" disabled={c.kind === "calculated"} />
              <span><span className="block text-sm font-medium">{c.name}</span><span className="block text-xs text-muted-foreground">{c.help}</span></span>
            </label>
          ))}
        </RadioGroup>
        <p className="text-xs text-muted-foreground">Numbers already recorded stay. {picked === "people" && current !== "people" ? "Add the person who types it; a Feed that sends it stays until you remove it." : "Requests and reminders follow the new source from now on."}</p>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" className={TAP} onClick={() => setOpen(false)}>Back</Button>
          <Button type="button" className={TAP} disabled={picked === current} onClick={use}>Use this source</Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** "Edit formula": the same field as New metric, over the Metrics of this one's period. */
export function EditFormula({ metricId, formula, choices }: { metricId: number; formula: string; choices: FormulaChoice[] }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(formula);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <Sheet open={open} onOpenChange={(o) => { setOpen(o); if (o) setValue(formula); }}>
      <SheetTrigger className={buttonVariants({ variant: "outline", size: "sm", className: TAP })}>Edit formula</SheetTrigger>
      <SheetContent size="wide" className="gap-4 overflow-y-auto p-5">
        <SheetTitle className="pr-10 leading-snug">Edit formula</SheetTitle>
        <form className="phone-fields space-y-4" onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            try {
              unwrap(await setMetricFormulaAction(metricId, value));
              toast.success("Saved");
              setOpen(false);
              router.refresh();
            } catch (err) {
              toast.error("Not saved", { description: shown(err) });
            }
          });
        }}>
          <FormulaField choices={choices} value={value} onChange={setValue} describedBy="" />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" className={TAP} onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" className={TAP} disabled={pending}>Save</Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}

/** "Use a separate one for this Metric": a copy of the shared Workflow for this Metric alone. */
export function SeparateWorkflow({ metricId, workflowId }: { metricId: number; workflowId: number }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <Button type="button" variant="outline" size="sm" className={TAP} disabled={pending} onClick={() => start(async () => {
      try {
        unwrap(await separateWorkflow(metricId, workflowId));
        toast.success("This Metric has its own Workflow now");
        router.refresh();
      } catch (err) {
        toast.error("Not done", { description: shown(err) });
      }
    })}>Use a separate one for this Metric</Button>
  );
}

/** "Correct a value": the page's toolbar owns the form, as in its menu. */
export function CorrectValue() {
  return <Button type="button" variant="outline" size="sm" className={TAP} onClick={() => window.dispatchEvent(new CustomEvent(OPEN_METRIC_DIALOG, { detail: "hand" }))}>Correct a value</Button>;
}
