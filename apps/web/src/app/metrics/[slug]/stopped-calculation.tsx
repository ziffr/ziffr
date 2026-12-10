"use client";
// The note on a calculated Metric whose Offer ended (GLOSSARY: Offer, Derived Metric; spec 0104 decision 2): it keeps its values, takes no new
// ones, and says so in words that name no Workspace. Its Owner (or an Editor) may resume it once every number it reads is offered again.
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CircleSlash } from "lucide-react";
import { shown, unwrap } from "@/lib/action-error";
import { resumeCalculation } from "@/app/offer-actions";
import { Button } from "@/components/ui/button";

/** "Source withdrawn", with Resume for whoever may change the Metric; the core checks who again and that every input is served. */
export function StoppedCalculation({ metricId, canResume, words }: { metricId: number; canResume: boolean; words: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const resume = () => start(async () => {
    try {
      const r = unwrap(await resumeCalculation(metricId));
      toast.success(r.resumed ? "Calculation resumed" : "Already running");
      router.refresh();
    } catch (err) { toast.error("Not resumed", { description: shown(err) }); }
  });
  return (
    <div role="status" className="mb-4 flex flex-wrap items-start gap-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--muted)] p-4 text-sm">
      <CircleSlash aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <p className="min-w-0 flex-1">{words}</p>
      {canResume && <Button size="sm" variant="outline" className="min-h-11 sm:min-h-8" disabled={pending} onClick={resume}>Resume</Button>}
    </div>
  );
}
