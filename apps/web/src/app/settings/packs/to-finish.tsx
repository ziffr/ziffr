// What is left to finish on a Pack Draft (spec 0073; GLOSSARY: Pack Draft), each with the way to the place that
// finishes it. The words name only what is in the viewer's own draft, and are drawn as plain text.
import Link from "next/link";
import type { PackDraftToDo } from "@ziffr/core/pack-draft-steps";
import { stepName, stepPath, type DraftStep } from "./draft-steps";

/** The list under its title, or nothing when nothing is left. `here` is the step whose page shows it. */
export function ToFinish({ id, problems, title, here }: { id: string; problems: PackDraftToDo[]; title: string; here: DraftStep }) {
  if (!problems.length) return null;
  return (
    <section aria-labelledby="to-finish">
      <h3 id="to-finish" className="font-medium">{title} ({problems.length})</h3>
      <ul className="mt-1 list-disc space-y-1 pl-5">
        {problems.map((p, i) => {
          const at = p.at ? `#${p.at}` : "";
          return (
            <li key={i}>
              {p.message}{" "}
              <Link href={p.step === here && at ? at : `${stepPath(id, p.step)}${at}`} className="inline-flex min-h-11 items-center underline md:min-h-0">Go to {p.step === 4 ? "Made for" : stepName(p.step)}</Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
