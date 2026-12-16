// The options of every choice of a Period (GLOSSARY: Period): built from the core's one list, so a Period the core
// supports can never be missing from a form. Server and client components may both draw it.
import { PERIODS, PERIOD_LABEL } from "@ziffr/core/periods";
import type { Period } from "@ziffr/core/types";

/** One `<option>` per Period with its plain label; `only` leaves out the ones a form may not offer. */
export function PeriodOptions({ only }: { only?: (p: Period) => boolean }) {
  return <>{PERIODS.filter((p) => !only || only(p)).map((p) => <option key={p} value={p}>{PERIOD_LABEL[p]}</option>)}</>;
}
