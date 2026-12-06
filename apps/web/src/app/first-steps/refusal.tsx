// What New workspace shows where Ziffr would refuse one (spec 0072; GLOSSARY: Trial Workspace, First Steps): the reason
// in plain words, the Workspaces the person may ask to join instead, and a way out.
import { signOut } from "@/app/auth-actions";
import { AskToJoin } from "@/app/welcome/ask";
import { FRAME_TAP as TAP, FullLoadLink, GuidedFrame } from "@/components/guided-frame";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ScreenHeading } from "./parts";
import type { FirstStepsContext } from "./screens/types";

/** The refusal in the frame of First Steps: Home for someone with a Workspace, else Sign out. */
export function Refusal({ words, context, upgrade = false }: { words: string; context: FirstStepsContext; upgrade?: boolean }) {
  const way = context.hasWorkspace
    ? <FullLoadLink href="/" className={cn(buttonVariants({ variant: "ghost" }), TAP)}>Back to Home</FullLoadLink>
    : <form action={signOut}><Button type="submit" variant="ghost" className={TAP}>Sign out</Button></form>;
  return (
    <GuidedFrame steps={[]} current={-1} answers={[]} ways={way} onBack={null}>
      {context.joinable.length > 0 && <div className="mb-8"><AskToJoin workspaces={context.joinable} /></div>}
      <ScreenHeading title="New Workspace">{words}</ScreenHeading>
      {upgrade && <FullLoadLink href="/settings/workspace" className={cn(buttonVariants({ variant: "outline" }), TAP, "mt-4")}>See your plan</FullLoadLink>}
    </GuidedFrame>
  );
}
