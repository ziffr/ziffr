"use client";
// "Preview", the fourth step of a Pack Draft (spec 0073, ticket 4; GLOSSARY: Pack Draft, Preview, Sample Data):
// what is left to finish, each with a link to its place, the way to "Publish", then the Pack as whoever installs it sees it, on a desktop or a
// phone, a try of its set-up, and "Made for". Nothing here installs or publishes.
import { useState } from "react";
import Link from "next/link";
import { Play } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { ComingFlows, type Flow } from "@/app/kit-offers/flow-list";
import { TEXT_BUTTON } from "@/app/use-pack/parts";
import type { PackDraftPreviewed } from "@ziffr/core/pack-draft-steps";
import type { NumberStyle } from "@ziffr/core/number-style";
import { MadeFor } from "./made-for";
import { PhoneFrame } from "./phone-frame";
import { PackPreviewView } from "./preview-view";
import { cn } from "@/lib/utils";
import { LONG_BUTTON, stepPath } from "./draft-steps";
import { ToFinish } from "./to-finish";
import { TryIt } from "./try-it";

/** What the phone's frame does not draw of what the Pack brings, to be looked at elsewhere; null when nothing. */
function notDrawn({ preview, tried }: PackDraftPreviewed): string | null {
  const has = (kind: string) => preview!.items.some((i) => i.kind === kind);
  const missing = [
    has("dashboard") && "your dashboard as installed (only its first widgets are drawn here)", has("deck") && "your decks", has("workflow") && "your Workflows",
    tried && "the set-up under Try it",
  ].filter(Boolean);
  return missing.length ? `Not shown here as a phone shows it: ${missing.join(", ")}. Look at those on a phone.` : null;
}

/** The step's content. */
export function DraftPreview({ draft, flows, viewer, numberStyle }: { draft: PackDraftPreviewed; flows?: Flow[]; viewer: string; numberStyle: NumberStyle }) {
  const [trying, setTrying] = useState(false);
  const [size, setSize] = useState<"desktop" | "phone">("desktop");
  // Until the tick holds, the preview must not say the publisher checked anything.
  const preview = draft.preview && (draft.madeFor.looked ? draft.preview : { ...draft.preview, manifest: { ...draft.preview.manifest, madeFor: undefined } });
  return (
    <div className="max-w-3xl space-y-6 text-sm [overflow-wrap:anywhere]">
      <div className="space-y-3">
        <ToFinish id={draft.id} problems={draft.problems} title="Finish these before you publish" here={4} />
        <Link href={stepPath(draft.id, 5)} className={cn(buttonVariants(), LONG_BUTTON)}>Go to step 5: Publish</Link>
      </div>
      {preview && (
        <section aria-labelledby="as-installed" className="space-y-3">
          <div>
            <h2 id="as-installed" className="font-medium">What whoever installs it sees</h2>
            <p className="text-muted-foreground">Drawn with Sample Data. Nothing here installs or publishes your Starter Kit.</p>
          </div>
          <div role="group" aria-label="Size of screen" className="flex gap-2">
            {(["desktop", "phone"] as const).map((s) => (
              <Button key={s} type="button" variant={size === s ? "secondary" : "outline"} aria-pressed={size === s} className={TEXT_BUTTON} onClick={() => setSize(s)}>{s === "desktop" ? "Desktop" : "Phone"}</Button>
            ))}
          </div>
          {size === "desktop" ? (
            <>
              <p className="text-muted-foreground md:hidden">This screen is narrower than a desktop. Open this page on a computer to see the desktop size.</p>
              <PackPreviewView draft preview={preview} viewer={viewer} numberStyle={numberStyle}
                use={{ actions: <Button type="button" variant="outline" className={TEXT_BUTTON} onClick={() => setTrying(true)}><Play aria-hidden /> Try it</Button> }} />
            </>
          ) : (
            <>
              {notDrawn(draft) && <p className="text-muted-foreground">{notDrawn(draft)}</p>}
              <PhoneFrame title="The preview at phone size">
                <PackPreviewView draft preview={preview} viewer={viewer} numberStyle={numberStyle} use={{ actions: null }} />
              </PhoneFrame>
            </>
          )}
        </section>
      )}
      <ComingFlows flows={flows} accepting="Setting it up" />
      <div id="made-for" className="space-y-2">
        <MadeFor id={draft.id} madeFor={draft.madeFor} />
        {draft.madeFor.looked && <p>Your tick is saved. <Link href={stepPath(draft.id, 5)} className="inline-flex min-h-11 items-center underline md:min-h-0">Next: step 5, Publish</Link></p>}
      </div>
      {trying && draft.tried && <TryIt made={draft.tried} viewer={viewer} numberStyle={numberStyle} back="Back to the preview" onClose={() => setTrying(false)} />}
    </div>
  );
}
