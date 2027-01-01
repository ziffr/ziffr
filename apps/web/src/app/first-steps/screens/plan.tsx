// First Steps, the plan before the first chapter (spec 0151; GLOSSARY: First Steps): a greeting, the four chapters, and
// the choice to start or to come back later. Nothing is asked or saved here.
import { useTransition } from "react";
import { firstName } from "@ziffr/core/first-steps-screens";
import { signOut } from "@/app/auth-actions";
import { FRAME_TAP as TAP, FullLoadLink } from "@/components/guided-frame";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { draftKey, dropDraft } from "../draft";
import { ScreenHeading } from "../parts";
import type { ScreenProps } from "./types";

const PLAN = [
  { title: "About you", why: "So the suggestions fit" },
  { title: "Your Workspace", why: "Where everything is kept" },
  { title: "Your first Metric", why: "The number you care about" },
  { title: "Your first Dashboard", why: "See it the way you like" },
];

/** The greeting and the four chapters. */
export function PlanScreen({ context, about, go, leave }: ScreenProps) {
  const [pending, start] = useTransition();
  const name = firstName(about.name || context.personName);
  return (
    <>
      <ScreenHeading title={name ? `Welcome, ${name}.` : "Welcome."}>Let&apos;s get your first Dashboard. We do it together, in four short chapters.</ScreenHeading>
      <ol aria-label="The four chapters" className="grid gap-2 sm:grid-cols-2">
        {PLAN.map((c, i) => (
          <li key={c.title} className="flex gap-3 rounded-[var(--radius-card)] border border-border bg-card p-4 text-card-foreground">
            <span aria-hidden className="text-sm text-muted-foreground tabular-nums">{i + 1}</span>
            <span className="min-w-0">
              <span className="block font-medium">{c.title}</span>
              <span className="block text-sm text-muted-foreground">{c.why}</span>
            </span>
          </li>
        ))}
      </ol>
      <div className="mt-5 flex flex-col gap-2">
        <Button type="button" className="h-11 w-full md:h-10" onClick={() => go("about")}>Let&apos;s start</Button>
        {context.workspace ? (
          <Button type="button" variant="ghost" className={TAP} onClick={() => leave("/")}>Later</Button>
        ) : context.hasWorkspace ? (
          <FullLoadLink href="/" className={cn(buttonVariants({ variant: "ghost" }), TAP)}>Later</FullLoadLink>
        ) : (
          // Without a Workspace there is no page to go to yet, so Later signs out, and the words below say so.
          <Button type="button" variant="ghost" className={TAP} disabled={pending} onClick={() => { dropDraft(draftKey(context.personId, null)); start(() => signOut()); }}>Later</Button>
        )}
        {!context.hasWorkspace && <p className="text-center text-sm text-muted-foreground">Later signs you out. Come back whenever you like.</p>}
      </div>
    </>
  );
}
