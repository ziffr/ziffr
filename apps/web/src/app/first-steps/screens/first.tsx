// First Steps, the second step (spec 0067, 0093; GLOSSARY: First Steps, Metric, Metric Catalog, Business Function,
// Pack): two optional picks, a few suggested numbers, each added by one press, up to three ready-made sets, or a Metric
// of one's own. Nothing calculated, as there is nothing to calculate from yet. Suggestions that are monthly in the
// catalog are asked weekly unless Monthly is chosen.
import { useState } from "react";
import { PenLine } from "lucide-react";
import { useRouter } from "next/navigation";
import { firstName, SUGGESTED_PERIODS, type SuggestedPeriod } from "@ziffr/core/first-steps-screens";
import { PERIOD_LABEL } from "@ziffr/core/periods";
import { INDUSTRY_LABEL } from "@ziffr/core/workspace-profile";
import { INDUSTRIES } from "@ziffr/pack/audience";
import { BUSINESS_FUNCTION_LABELS, BUSINESS_FUNCTIONS } from "@ziffr/pack/business-functions";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { isActionError, UNEXPECTED } from "@/lib/action-error";
import { HOW_OFTEN } from "@/lib/metric-suggestions";
import { readSets, savePicks } from "../actions";
import { Quiet, useShown } from "../closing-parts";
import { Choice, Choices, Options, ScreenHeading, Unsaved } from "../parts";
import { Added, useAddMetric } from "./add-metric";
import { FIRST, SetWords } from "./sets";
import type { ScreenProps } from "./types";

function Pick({ id, label, value, options, labels, onPick }: { id: string; label: string; value: string | null; options: readonly string[]; labels: Record<string, string>; onPick: (v: string | null) => void }) {
  return (
    <div className="min-w-0 space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium">{label}</label>
      <NativeSelect id={id} value={value ?? ""} onChange={(e) => onPick(e.target.value || null)} className="h-11 w-full md:h-9">
        <option value="">Not picked</option>
        {options.map((o) => <option key={o} value={o}>{labels[o]}</option>)}
      </NativeSelect>
    </div>
  );
}

/** The suggestions for the first Metric, and the way to define one's own. */
export function FirstScreen({ context, go, leave }: ScreenProps) {
  const press = useAddMetric({ context, leave });
  const { adding, error, add } = press;
  const [often, setOften] = useState<SuggestedPeriod>(SUGGESTED_PERIODS[0]);
  const [pickError, setPickError] = useState<string | null>(null);
  const router = useRouter();
  const ws = context.workspace?.id ?? "";
  // The sets are extra: where they cannot be read, the numbers and "Define your own" still stand.
  const { data: sets, reload } = useShown(() => readSets(ws));
  const clean = context.clean;
  const hello = firstName(context.personName);
  if (!clean) return null;
  if (clean.metricName) return <Added name={clean.metricName} {...press} />;
  const offers = clean.offers;
  const picked = adding?.pick;
  const pressed = picked && "catalogId" in picked ? offers.find((o) => o.id === picked.catalogId) : null;

  // Saved at once; the page is then read again, which reorders the numbers, and so are the sets.
  async function pick(patch: { area: string | null } | { industry: string | null }) {
    setPickError(null);
    try {
      const r = await savePicks(ws, patch);
      if (isActionError(r)) return setPickError(r.error);
      router.refresh();
      await reload();
    } catch {
      setPickError(UNEXPECTED);
    }
  }

  return (
    <>
      <ScreenHeading title={`${context.workspace?.answers.name} is ready${hello ? `, ${hello}` : ""}. Add your first number?`}>A number you follow over time is a metric. Pick a suggestion, a ready-made set, or define your own.</ScreenHeading>
      {context.unsaved && <Unsaved />}
      <div className="grid gap-3 sm:grid-cols-2">
        <Pick id="fs-area" label="Your area" value={clean.area} options={BUSINESS_FUNCTIONS} labels={BUSINESS_FUNCTION_LABELS} onPick={(area) => void pick({ area })} />
        <Pick id="fs-industry" label="Your industry" value={clean.industry} options={INDUSTRIES} labels={INDUSTRY_LABEL} onPick={(industry) => void pick({ industry })} />
      </div>
      <p role="alert" className="mt-3 text-sm text-destructive empty:mt-0">{pickError}</p>
      {offers.some((o) => o.monthly) && <Options legend="How often" options={SUGGESTED_PERIODS} labels={PERIOD_LABEL} value={often} onPick={setOften} className="grid-cols-2" />}
      <h2 className="mt-4 mb-2 text-sm font-medium">Suggested numbers</h2>
      <Choices>
        {offers.map((o) => (
          <Choice
            key={o.id} title={o.name} waiting={adding !== null} onPick={() => void add({ catalogId: o.id, ...(o.monthly ? { period: often } : {}) })}
            hint={<>{o.line} <span className="whitespace-nowrap">{o.monthly ? HOW_OFTEN[often] : o.often}.</span></>}
          />
        ))}
      </Choices>
      <p role="status" className="mt-3 text-sm empty:mt-0">{pressed ? `Adding ${pressed.name}…` : ""}</p>
      <p role="alert" className="mt-3 text-sm text-destructive empty:mt-0">{error}</p>
      {sets && sets.sets.length > 0 && (
        <>
          <h2 className="mt-5 mb-2 text-sm font-medium">Ready-made sets</h2>
          <Choices>
            {sets.sets.slice(0, FIRST).map((s) => <Choice key={s.id} title={s.name} hint={<SetWords set={s} />} waiting={adding !== null} onPick={() => go("set", { set: s.id })} />)}
          </Choices>
          <div className="mt-2 text-center">
            <Quiet onClick={() => go("sets", { all: "1" })}>Show all sets</Quiet>
          </div>
        </>
      )}
      <Button type="button" variant="outline" className="mt-3 h-11 w-full md:h-10" disabled={adding !== null} onClick={() => go("own")}>
        <PenLine aria-hidden /> Define your own
      </Button>
    </>
  );
}
