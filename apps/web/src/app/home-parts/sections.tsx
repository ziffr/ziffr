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
import type { KeyNumbers } from "@ziffr/core/home-key-numbers";
import { stuckWithOthers } from "@ziffr/core/home-stuck";
import type { worthALook } from "@ziffr/core/home-worth-a-look";
import { tipsQuestionDue } from "@ziffr/core/tips";
import { demoChangesInEffect } from "@ziffr/core/demo-reset-decision";
import { settingsInEffect } from "@ziffr/core/settings-in-effect";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { Pin } from "lucide-react";
import { mayAddPack } from "@ziffr/core/packs";
import { PACKS_PAGE } from "@/app/use-pack/paths";
import { Bone } from "@/components/skeleton";
import { AnswerOfferButtons } from "@/app/organisation/billing/buttons";
import { codesFor } from "./form-codes";
import { DemoTourCard } from "./demo-tour-card";
import { KeyNumbersSection } from "./key-numbers";
import { NextStepCard } from "./next-step-card";
import { TipsCard } from "./tips-card";
import { WaitingSection } from "./waiting-for-you";
import { StuckWithOthersSection } from "./stuck-with-others";
import { WorthALookSection } from "./worth-a-look";

/** What Worth a look read for this person. */
type WorthALook = Awaited<ReturnType<typeof worthALook>>;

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

/** The one next step while getting started: an Owner's open First Steps step. With no Metric at all, the empty Home
 * offers the step, so the card does not say it twice. */
export async function NextStepSection({ actor, numbers }: { actor: Actor; numbers: Promise<KeyNumbers | null> }) {
  if ((await numbers)?.empty) return null;
  const first = await openFirstSteps(actor).catch(() => null);
  return first && !first.hidden ? <NextStepCard next={first.next} invitesClosed={first.invitesClosed} /> : null;
}

/** The one-time question about Tips; nothing when the read fails or it is not time to ask. */
export async function TipsBlock({ actor }: { actor: Actor }) {
  return (await tipsQuestionDue(actor).catch(() => false)) ? <TipsCard /> : null;
}

/** The most urgent rows Home shows on a wide screen. */
const HOME_ROWS = 3;

/** The line above the numbers: how much waits and how much of it is late, linking to the Schedule, and how many things
 * are worth a look. On a phone it is all Home says about what waits. */
export async function StatusLine({ waiting: read, worth, numbers }: { waiting: Promise<WaitingForYou>; worth: Promise<WorthALook | null>; numbers: Promise<KeyNumbers | null> }) {
  const [waiting, looked, own] = await Promise.all([read, worth, numbers]);
  // With no number and nothing waiting, the Schedule has nothing to show either.
  if (own?.empty && waiting.count === 0 && !looked?.items.length) return null;
  const late = waiting.rows.filter((r) => r.overdue).reduce((n, r) => n + r.items, 0);
  const link = "inline-flex min-h-11 items-center font-medium underline underline-offset-4 decoration-[var(--input)] sm:min-h-0";
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 border-b pb-1 text-sm sm:pb-4">
      {waiting.count > 0 ? (
        <p className="flex flex-wrap items-center gap-x-2">
          <span aria-hidden className="size-2 rounded-full bg-[var(--ring)]" />
          <Link href="/schedule" className={link}><span className="fig">{waiting.count}</span>&nbsp;waiting<span className="max-sm:hidden">&nbsp;for you</span></Link>
          {late > 0 && <span className="font-medium text-bad"><span className="fig">{late}</span> late</span>}
        </p>
      ) : (
        <p>Nothing needs you now. <Link href="/schedule" className={link}>Open Schedule</Link></p>
      )}
      {looked && looked.items.length > 0 && <a href="#worth-a-look" className={link}>{looked.items.length} worth a look</a>}
    </div>
  );
}

/** The most urgent things that wait, with their actions in place, on a wide screen. */
export async function WaitingBlock({ waiting: read, actor }: { waiting: Promise<WaitingForYou>; actor: Actor }) {
  const waiting = await read;
  const codes = await codesFor(actor, waiting.rows.slice(0, HOME_ROWS));
  return <WaitingSection waiting={waiting} codes={codes} most={HOME_ROWS} className="max-sm:hidden" />;
}

/** Key numbers; nothing when the read fails or there is nothing to show. With no Metric at all it says so and offers
 * the one next step. */
export async function KeyNumbersBlock({ actor, numbers: read, readOnly }: { actor: Actor; numbers: Promise<KeyNumbers | null>; readOnly: boolean }) {
  const numbers = await read;
  if (!numbers) return null;
  if (numbers.empty && !readOnly && can(actor, "create")) return <NoNumbers kit={mayAddPack(actor)} />;
  return <KeyNumbersSection numbers={numbers} readOnly={readOnly} />;
}

/** Home before there is any number: what to do now, and a ready-made set for who may add a Starter Kit. */
export function NoNumbers({ kit }: { kit: boolean }) {
  return (
    <section aria-labelledby="no-numbers-heading" className="space-y-4">
      <h2 id="no-numbers-heading" className="max-w-[46ch] text-base">There are no numbers here yet. Start with one you want to keep an eye on.</h2>
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/metrics/new" className={buttonVariants({ className: "max-sm:h-11" })}>Add your first number</Link>
        {kit && <Link href={PACKS_PAGE} className={buttonVariants({ variant: "outline", className: "max-sm:h-11" })}>Take a ready-made set</Link>}
      </div>
    </section>
  );
}

/** The link to pin numbers, once there is a number to choose from. */
export async function ChooseNumbers({ numbers }: { numbers: Promise<KeyNumbers | null> }) {
  if ((await numbers)?.empty) return null;
  return <Link href="/metrics" className={buttonVariants({ variant: "outline", className: "max-sm:h-11 max-sm:border-0 max-sm:bg-transparent max-sm:px-0 max-sm:underline max-sm:shadow-none" })}><Pin aria-hidden className="max-sm:hidden" /> Choose numbers</Link>;
}

/** Stuck with others; nothing when the read fails or the person is no Owner or Admin with a late number. */
export async function StuckBlock({ actor, readOnly }: { actor: Actor; readOnly: boolean }) {
  const stuck = await stuckWithOthers(actor).catch(() => null);
  return stuck ? <StuckWithOthersSection rows={stuck.rows} more={stuck.more} readOnly={readOnly} /> : null;
}

/** Worth a look; nothing when the read fails. The page reads it once, for the status line too. */
export async function WorthALookBlock({ worth: read, readOnly }: { worth: Promise<WorthALook | null>; readOnly: boolean }) {
  const worth = await read;
  return worth ? <div id="worth-a-look" className="scroll-mt-20"><WorthALookSection items={worth.items} readOnly={readOnly} /></div> : null;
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
