// Home (spec 0080, ticket #1670; GLOSSARY: Home, Schedule): the page Ziffr opens on, for every role. It answers "what
// needs me now": Waiting for you, the person's own open items with a button each (the Schedule's To do view through one
// core read), and above it the one next step while getting started: an Owner's open First Steps step, or in the demo the
// guided tour. The main dashboard opens from Dashboards. An Owner with unfinished First Steps is led there once (spec
// 0067), and a Member who has not opened their Setup Guide is led to it once (spec 0052): never again by force.
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { format, parseISO } from "date-fns";
import { can } from "@ziffr/core/actor";
import { leadToFirstSteps, openFirstSteps } from "@ziffr/core/first-steps";
import { setupGuidePending } from "@ziffr/core/setup-guide";
import { waitingForYou } from "@ziffr/core/waiting-for-you";
import { keyNumbers } from "@ziffr/core/home-key-numbers";
import { worthALook } from "@ziffr/core/home-worth-a-look";
import { demoChangesInEffect } from "@ziffr/core/demo-reset-decision";
import { settingsInEffect } from "@ziffr/core/settings-in-effect";
import { isDemo } from "@/lib/auth";
import { homeRedirect } from "@/lib/home-redirect";
import { currentActor } from "@/lib/viewer";
import { PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { DemoTourCard } from "./home-parts/demo-tour-card";
import { KeyNumbersSection } from "./home-parts/key-numbers";
import { NextStepCard } from "./home-parts/next-step-card";
import { WaitingSection } from "./home-parts/waiting-for-you";
import { WorthALookSection } from "./home-parts/worth-a-look";

/** Home: the next step while getting started, then what waits for the person; leads to First Steps or the Setup Guide when one is waiting. */
export default async function Home() {
  const actor = await currentActor();
  // First Steps draws its own frame, which only a page loaded anew gets: a move inside the app waits for the next load.
  const loaded = (await headers()).get("sec-fetch-dest") !== "empty";
  const to = homeRedirect({ firstSteps: loaded && (await leadToFirstSteps(actor).catch(() => false)), setupGuide: await setupGuidePending(actor) });
  if (to) redirect(to);
  const demo = await isDemo();
  const [waiting, numbers, worth, first] = await Promise.all([waitingForYou(actor), keyNumbers(actor).catch(() => null), worthALook(actor).catch(() => null), demo ? null : openFirstSteps(actor).catch(() => null)]);
  const changes = demo && Boolean(demoChangesInEffect(await settingsInEffect()));
  const nothing = !waiting.rows.length;
  return (
    <>
      <PageHeader title="Home" sub={format(parseISO(waiting.today), "EEEE, d MMMM")} />
      <div className="flex min-w-0 flex-col gap-6">
        {demo && <DemoTourCard guest={!can(actor, "create")} changes={changes} />}
        {first && !first.hidden && <NextStepCard next={first.next} invitesClosed={first.invitesClosed} />}
        <WaitingSection waiting={waiting} />
        {numbers && <KeyNumbersSection numbers={numbers} />}
        {worth && <WorthALookSection items={worth.items} readOnly={demo} />}
        {nothing && (
          <Card className="items-start gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <p>Nothing needs you now.</p>
            <Link href="/schedule" className={cn(buttonVariants({ variant: "outline" }), "max-sm:h-11 max-sm:w-full")}>Open Schedule</Link>
          </Card>
        )}
      </div>
    </>
  );
}
