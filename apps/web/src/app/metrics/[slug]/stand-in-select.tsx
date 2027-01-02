"use client";
// The Stand-in of one Submitter on this Metric (GLOSSARY: Stand-in), chosen beside the Submitter in Who submits: it is a
// setting of the Metric, so it lives with the people, not with the Workflow. Only the owner changes it; the core checks again.
import { useTransition } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { shown, unwrap } from "@/lib/action-error";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { setStandIn } from "@/app/workflow-actions";

/** A select of who may stand in for this Submitter; a Guest already chosen elsewhere is said, not offered again. */
export function StandInSelect({ metricId, submitterId, value, people, guestNote }: { metricId: number; submitterId: string; value: string | null; people: { id: string; name: string }[]; guestNote?: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <div className="text-xs">
      <label className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
        <span className="sr-only">Stand-in</span>
        <NativeSelect size="sm" disabled={pending} value={value ?? ""} className="min-w-44" onChange={(e) => start(async () => { try { unwrap(await setStandIn(metricId, submitterId, e.target.value || null)); router.refresh(); } catch (err) { toast.error("Not done", { description: shown(err) }); } })}>
          <NativeSelectOption value="">Stand-in: nobody</NativeSelectOption>
          {people.filter((p) => p.id !== submitterId).map((p) => <NativeSelectOption key={p.id} value={p.id}>Stand-in: {p.name}</NativeSelectOption>)}
        </NativeSelect>
      </label>
      {guestNote && <p className="mt-1 text-muted-foreground">{guestNote}</p>}
    </div>
  );
}
