"use client";
// "Preview", the last step of a Pack Draft so far (spec 0073, ticket 4; GLOSSARY: Pack Draft, Preview, Sample Data):
// what is left to finish, each with a link to its step, then the Pack as whoever installs it sees it, and a try of its
// set-up. Nothing here installs or publishes.
import { useState } from "react";
import Link from "next/link";
import { Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TEXT_BUTTON } from "@/app/use-pack/parts";
import type { PackDraftPreviewed } from "@ziffr/core/pack-draft-steps";
import type { NumberStyle } from "@ziffr/core/number-style";
import { PackPreviewView } from "./preview-view";
import { stepName, stepPath } from "./draft-steps";
import { TryIt } from "./try-it";

/** The step's content. */
export function DraftPreview({ draft, viewer, numberStyle }: { draft: PackDraftPreviewed; viewer: string; numberStyle: NumberStyle }) {
  const [trying, setTrying] = useState(false);
  return (
    <div className="max-w-3xl space-y-6 text-sm [overflow-wrap:anywhere]">
      {draft.problems.length > 0 && (
        <section aria-labelledby="to-finish">
          <h2 id="to-finish" className="font-medium">To finish ({draft.problems.length})</h2>
          <ul className="mt-1 space-y-1">
            {draft.problems.map((p, i) => (
              <li key={i}>
                {p.message}{" "}
                <Link href={stepPath(draft.id, p.step)} className="inline-flex min-h-11 items-center underline md:min-h-0">Go to {stepName(p.step)}</Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {draft.preview && (
        <section aria-labelledby="as-installed" className="space-y-3">
          <div>
            <h2 id="as-installed" className="font-medium">What whoever installs it sees</h2>
            <p className="text-muted-foreground">Drawn with Sample Data. Nothing here installs or publishes your Pack.</p>
          </div>
          <PackPreviewView draft preview={draft.preview} viewer={viewer} numberStyle={numberStyle}
            use={{ actions: <Button type="button" variant="outline" className={TEXT_BUTTON} onClick={() => setTrying(true)}><Play aria-hidden /> Try it</Button> }} />
        </section>
      )}
      {trying && draft.tried && <TryIt made={draft.tried} viewer={viewer} numberStyle={numberStyle} back="Back to the preview" onClose={() => setTrying(false)} />}
    </div>
  );
}
