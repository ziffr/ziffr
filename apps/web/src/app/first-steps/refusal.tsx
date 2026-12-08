// What New workspace shows where Ziffr would refuse one (spec 0072; GLOSSARY: Trial Workspace, First Steps): the reason
// in plain words, the Workspaces the person may ask to join instead, and for who has a Workspace the way Home.
import { AskToJoin } from "@/app/welcome/ask";
import { FRAME_TAP as TAP, FullLoadLink } from "@/components/guided-frame";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ScreenHeading } from "./parts";
import type { FirstStepsContext } from "./screens/types";
import { Column } from "./shell";

/** The refusal inside the app frame, whose menu holds Sign out for someone without a Workspace. */
export function Refusal({ words, context, upgrade = false }: { words: string; context: FirstStepsContext; upgrade?: boolean }) {
  return (
    <Column>
      {context.joinable.length > 0 && <div className="mb-8"><AskToJoin workspaces={context.joinable} /></div>}
      <ScreenHeading title="New Workspace">{words}</ScreenHeading>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {upgrade && <FullLoadLink href="/settings/plan" className={cn(buttonVariants({ variant: "outline" }), TAP)}>See your plan</FullLoadLink>}
        {context.hasWorkspace && <FullLoadLink href="/" className={cn(buttonVariants({ variant: "ghost" }), TAP)}>Back to Home</FullLoadLink>}
      </div>
    </Column>
  );
}
