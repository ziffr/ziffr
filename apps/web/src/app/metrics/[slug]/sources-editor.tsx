"use client";
// How values of a Metric may arrive (GLOSSARY: Source): its owner ticks any of the web form, email, Slack and the API, and a
// submitter may then send a value whichever way suits them. The core checks the owner and the list.
import { Checkbox } from "@/components/ui/checkbox";
import { isActionError, UNEXPECTED } from "@/lib/action-error";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { setMetricSources } from "@/app/series-actions";
import { Button } from "@/components/ui/button";
import { SOURCE_LABEL } from "@ziffr/core/format";
import type { SourceId } from "@ziffr/core/types";

const CHOICES: SourceId[] = ["web_form", "mail", "slack", "teams", "telegram", "whatsapp", "api"];
// The API takes values from programs with an Access Key and from Feeds (GLOSSARY: Source, Feed).
const LABEL: Partial<Record<SourceId, string>> = { api: "API and Feeds", telegram: "Telegram" };

/** Checkboxes for the Metric's Sources with a Save button, for its owner. */
export function SourcesEditor({ metricId, sources, offerTeams, offerWhatsApp }: { metricId: number; sources: SourceId[]; offerTeams: boolean; offerWhatsApp: boolean }) {
  const choices = CHOICES.filter((s) => (s !== "teams" || offerTeams) && (s !== "whatsapp" || offerWhatsApp));
  // A way not offered here, such as Teams without a bot or WhatsApp while a preview (specs 0076, 0075), is saved as it was.
  const kept = sources.filter((s) => !choices.includes(s));
  const [chosen, setChosen] = useState<SourceId[]>(sources.filter((s) => choices.includes(s)));
  const [pending, start] = useTransition();
  const router = useRouter();
  const changed = chosen.length !== sources.length - kept.length || chosen.some((s) => !sources.includes(s));
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
      {choices.map((s) => (
        <label key={s} className="flex min-h-11 items-center gap-2 sm:min-h-8">
          <Checkbox checked={chosen.includes(s)} onCheckedChange={(v) => setChosen((c) => (v ? [...c, s] : c.filter((x) => x !== s)))} />
          {LABEL[s] ?? SOURCE_LABEL[s]}
        </label>
      ))}
      {changed && (
        <Button size="sm" disabled={pending || !chosen.length} onClick={() => start(async () => {
          try {
            const r = await setMetricSources(metricId, [...chosen, ...kept]);
            if (isActionError(r)) { toast.error("Not saved", { description: r.error }); return; }
            toast.success("Saved");
            router.refresh();
          } catch {
            toast.error("Not saved", { description: UNEXPECTED });
          }
        })}>Save</Button>
      )}
    </div>
  );
}
