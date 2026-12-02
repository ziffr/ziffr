"use client";
// Home's next-step card for an Owner (GLOSSARY: Home, First Steps): the one open step of First Steps, from what Ziffr
// already knows. Gone once First Steps are finished, or when the Owner hid the line about them. The demo's card is the
// tour (demo-tour-card.tsx). It is the only place that says the next step (spec 0067): no line above other pages.
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { ListChecks } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { FIRST_STEPS_PATH } from "@ziffr/core/first-steps-screens";
import type { OpenFirstSteps } from "@ziffr/core/first-steps";
import { hideNextStepLine } from "@/app/first-steps/actions";
import { isActionError } from "@/lib/action-error";
import { cn } from "@/lib/utils";

const NEXT: Record<OpenFirstSteps["next"], { title: string; body: string }> = {
  start: { title: "Choose what to track", body: "Pick the numbers you care about. Ziffr asks for them from then on." },
  value: { title: "Send your first value", body: "One number is enough to start. You will see it here and on a dashboard." },
  sender: { title: "Say who sends the values", body: "Name the person Ziffr asks for each number." },
};

/** The card: Continue opens First Steps at that step; Hide puts the card away for this person. */
export function NextStepCard({ next, invitesClosed }: { next: OpenFirstSteps["next"]; invitesClosed: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const say = NEXT[next];
  return (
    <Card role="region" aria-label="Next step" className="gap-3 py-4">
      <CardContent className="space-y-3">
        <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground"><ListChecks aria-hidden className="size-4 text-primary" />Next step</div>
        <div>
          <h2 className="text-base font-semibold">{say.title}</h2>
          <p className="mt-1 max-w-[62ch] text-sm text-muted-foreground">{say.body}{invitesClosed && " Invitations stay closed until you have sent in a value."}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 max-sm:flex-col max-sm:items-stretch">
          {/* A plain link: First Steps draws its own frame, so the page is loaded anew. */}
          <a href={`${FIRST_STEPS_PATH}?step=${next}`} className={cn(buttonVariants(), "max-sm:h-11 max-sm:w-full")}>Continue</a>
          <Button variant="ghost" className="max-sm:h-11" disabled={pending} onClick={() => start(async () => { const r = await hideNextStepLine(); if (!(r && isActionError(r))) router.refresh(); })}>Hide<span className="sr-only"> this card</span></Button>
        </div>
      </CardContent>
    </Card>
  );
}
