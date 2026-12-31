// The closed "More options" of a Rating, a calculated Metric and a Total in step 3 (GLOSSARY: Metric): the settings that apply to them.
import { ExtraSettings, type ExtraChoices, type ExtraKind } from "./extra-settings";

/** The disclosure around the extra settings. */
export function ExtraDetails({ kind, choices, children }: { kind: ExtraKind; choices: ExtraChoices; children?: React.ReactNode }) {
  return (
    <details className="stock rounded-[var(--radius-card)] p-5">
      <summary className="flex min-h-11 cursor-pointer items-center font-medium sm:min-h-0">More options</summary>
      <div className="mt-4 grid gap-4">{children}<ExtraSettings kind={kind} choices={choices} /></div>
    </details>
  );
}
