// Home's sections (spec 0080; GLOSSARY: Home): each one reads for itself and sits in its own Suspense boundary on the page,
// so Home paints at once and every section fills in when its read finishes. A section whose read fails hides only itself
// (Key numbers, Worth a look and the next step), as before; Waiting for you, as before, fails the page. Each draws only
// what the core returned for this person.
import Link from "next/link";
import { format, parseISO } from "date-fns";
import { can, type Actor } from "@ziffr/core/actor";
import { billingOffersFor } from "@ziffr/core/organisation-billing";
import { openFirstSteps } from "@ziffr/core/first-steps";
import type { WaitingForYou } from "@ziffr/core/waiting-for-you";
import { ownFormCodes } from "@ziffr/core/schedule";
import { keyNumbers } from "@ziffr/core/home-key-numbers";
import { stuckWithOthers } from "@ziffr/core/home-stuck";
import { worthALook } from "@ziffr/core/home-worth-a-look";
import { tipsQuestionDue } from "@ziffr/core/tips";
import { demoChangesInEffect } from "@ziffr/core/demo-reset-decision";
import { settingsInEffect } from "@ziffr/core/settings-in-effect";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Bone } from "@/components/skeleton";
import { cn } from "@/lib/utils";
import { AnswerOfferButtons } from "@/app/organisation/billing/buttons";
import { DemoTourCard } from "./demo-tour-card";
import { KeyNumbersSection } from "./key-numbers";
import { NextStepCard } from "./next-step-card";
import { TipsCard } from "./tips-card";
import { WaitingSection } from "./waiting-for-you";
import { StuckWithOthersSection } from "./stuck-with-others";
import { WorthALookSection } from "./worth-a-look";

/** The day under Home's title, from the same read as Waiting for you (the Workspace's today); the page starts that read once. */
export async function TodayLine({ waiting }: { waiting: Promise<WaitingForYou> }) {
  const { today } = await waiting;
  return <>{format(parseISO(today), "EEEE, d MMMM")}</>;
}

/** The guided tour card of the demo. */
export async function DemoSection({ actor }: { actor: Actor }) {
  const changes = Boolean(demoChangesInEffect(await settingsInEffect()));
  return <DemoTourCard guest={!can(actor, "create")} changes={changes} />;
}

/** The one next step while getting started: an Owner's open First Steps step. */
export async function NextStepSection({ actor }: { actor: Actor }) {
  const first = await openFirstSteps(actor).catch(() => null);
  return first && !first.hidden ? <NextStepCard next={first.next} invitesClosed={first.invitesClosed} /> : null;
}

/** The one-time question about Tips; nothing when the read fails or it is not time to ask. */
export async function TipsBlock({ actor }: { actor: Actor }) {
  return (await tipsQuestionDue(actor).catch(() => false)) ? <TipsCard /> : null;
}

/** Waiting for you, and the line that says nothing needs the person when nothing does. */
export async function WaitingBlock({ waiting: read, actor }: { waiting: Promise<WaitingForYou>; actor: Actor }) {
  const waiting = await read;
  // The signed-in person's own form link codes, for the rows that ask for one number: "Give it" goes straight to the form.
  const single = waiting.rows.filter((r) => r.kind === "values" && r.numbers.length === 1 && r.items === 1).map((r) => r.numbers[0].slug);
  const codes = single.length ? await ownFormCodes(actor, single).catch(() => new Map<string, string>()) : new Map<string, string>();
  return (
    <>
      <WaitingSection waiting={waiting} codes={Object.fromEntries(codes)} />
      {!waiting.rows.length && (
        <Card className="items-start gap-3 p-4 max-sm:order-1 sm:flex-row sm:items-center sm:justify-between">
          <p>Nothing needs you now.</p>
          <Link href="/schedule" className={cn(buttonVariants({ variant: "outline" }), "max-sm:h-11 max-sm:w-full")}>Open Schedule</Link>
        </Card>
      )}
    </>
  );
}

/** Key numbers; nothing when the read fails or there is nothing to show. */
export async function KeyNumbersBlock({ actor }: { actor: Actor }) {
  const numbers = await keyNumbers(actor).catch(() => null);
  return numbers ? <KeyNumbersSection numbers={numbers} /> : null;
}

/** Stuck with others; nothing when the read fails or the person is no Owner or Admin with a late number. */
export async function StuckBlock({ actor, readOnly }: { actor: Actor; readOnly: boolean }) {
  const stuck = await stuckWithOthers(actor).catch(() => null);
  return stuck ? <StuckWithOthersSection rows={stuck.rows} more={stuck.more} readOnly={readOnly} /> : null;
}

/** Worth a look; nothing when the read fails. */
export async function WorthALookBlock({ actor, readOnly }: { actor: Actor; readOnly: boolean }) {
  const worth = await worthALook(actor).catch(() => null);
  return worth ? <WorthALookSection items={worth.items} readOnly={readOnly} /> : null;
}

/** A section's place while it reads: a heading and a card of rows, so the page does not jump when it arrives. */
export function SectionBones({ rows }: { rows: number }) {
  return (
    <div role="status" aria-live="polite">
      <span className="sr-only">Loading</span>
      <Bone className="mb-2 h-6 w-40" />
      <div className="stock rounded-[var(--radius-card)]">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex min-h-16 items-center gap-6 border-b border-border px-4 py-3 last:border-0">
            <Bone className="h-5 w-44 max-w-[55%]" />
            <Bone className="ml-auto h-5 w-20" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Offers of billing made to this person (spec 0114a): "<name> asks you to take over billing for <Organisation>", Accept or Decline. Hides itself when there are none or the read fails. */
export async function BillingOfferBlock({ actor }: { actor: Actor }) {
  const offers = await billingOffersFor({ personId: actor.personId }).catch(() => []);
  if (!offers.length) return null;
  return (
    <section aria-label="Billing offers" className="flex flex-col gap-2">
      {offers.map((o) => (
        <Card key={o.organisationId} className="gap-3 p-4">
          <p className="break-words">{o.offeredBy ?? "Someone"} asks you to take over billing for {o.organisationName}.</p>
          <AnswerOfferButtons organisationId={o.organisationId} organisationName={o.organisationName} />
        </Card>
      ))}
    </section>
  );
}
