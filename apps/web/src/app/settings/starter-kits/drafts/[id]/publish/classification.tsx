"use client";
// "Whom it is for" on a Pack Draft's Publish step (spec 0140; GLOSSARY: Pack Audience, Pack Draft). Business Function,
// and Industry, each with values or "Any"; publishing is refused while one is open. Company sizes and Kinds of customer
// a draft's file already names are not asked here and are saved back unchanged. The core checks every value again on the server.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { PackDraftClassification } from "@ziffr/core/pack-draft-classification";
import { ASKED_PARTS, CLASSIFYING_LABELS, INDUSTRIES, type ClassifyingPart } from "@ziffr/pack/audience";
import { BUSINESS_FUNCTIONS } from "@ziffr/pack/business-functions";
import { saveDraftClassification } from "@/app/pack-draft-actions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { shown, unwrap } from "@/lib/action-error";
import { valueLabel } from "../../../browse";

const VALUES: Record<(typeof ASKED_PARTS)[number], readonly string[]> = { functions: BUSINESS_FUNCTIONS, industries: INDUSTRIES };

type Picks = Record<ClassifyingPart, string[]> & { any: ClassifyingPart[] };

function picksOf({ audience }: PackDraftClassification): Picks {
  const has = (part: ClassifyingPart): string[] => [...(audience[part] ?? [])];
  return { functions: has("functions"), industries: has("industries"), employeeBands: has("employeeBands"), segments: has("segments"), any: [...(audience.any ?? [])] };
}

/** The two pickers and their Save button. */
export function Classification({ id, read }: { id: string; read: PackDraftClassification }) {
  const router = useRouter();
  const [picks, setPicks] = useState(() => picksOf(read));
  const [busy, start] = useTransition();
  const changed = JSON.stringify(picks) !== JSON.stringify(picksOf(read));
  const toggle = <T,>(list: T[], value: T, on: boolean) => (on ? [...list, value] : list.filter((v) => v !== value));
  const save = () =>
    start(async () => {
      try {
        await unwrap(saveDraftClassification(id, { ...picks, seen: read.updatedAt }));
        toast.success("Saved.");
        router.refresh();
      } catch (e) {
        toast.error(shown(e));
      }
    });
  return (
    <section aria-labelledby="whom" className="space-y-3">
      <h2 id="whom" className="font-medium">Whom it is for</h2>
      <p className="text-muted-foreground">People filter Starter Kits by these. Choose values or “Any” for each before you publish.</p>
      {ASKED_PARTS.map((part) => {
        const any = picks.any.includes(part);
        return (
          <fieldset key={part} disabled={busy}>
            <legend className="font-medium">{CLASSIFYING_LABELS[part]}</legend>
            <div className="grid gap-x-4 min-[480px]:grid-cols-2">
              <label className="flex min-h-11 items-center gap-2">
                <Checkbox checked={any} onCheckedChange={(on) => setPicks({ ...picks, any: toggle(picks.any, part, on === true), [part]: [] })} />
                <span>Any</span>
              </label>
              {VALUES[part].map((value) => (
                <label key={value} className="flex min-h-11 items-center gap-2">
                  <Checkbox checked={picks[part].includes(value)} onCheckedChange={(on) => setPicks({ ...picks, any: picks.any.filter((p) => p !== part), [part]: toggle(picks[part], value, on === true) })} />
                  <span>{valueLabel(part, value)}</span>
                </label>
              ))}
            </div>
          </fieldset>
        );
      })}
      <Button type="button" className="h-11" disabled={busy || !changed} onClick={save}>{busy ? "Saving…" : "Save"}</Button>
    </section>
  );
}
