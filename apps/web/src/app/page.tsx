// Home (spec 0080, ticket #1670; GLOSSARY: Home, Schedule): the page Ziffr opens on, for every role. It answers "what
// needs me now": Waiting for you, the person's own open items with a button each (the Schedule's To do view through one
// core read), and above it the one next step while getting started: an Owner's open First Steps step, or in the demo the
// guided tour. The main dashboard opens from Dashboards. An Owner with unfinished First Steps is led there once (spec
// 0067), and a Member who has not opened their Setup Guide is led to it once (spec 0052): never again by force.
import { Suspense } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { leadToFirstSteps } from "@ziffr/core/first-steps";
import { setupGuidePending } from "@ziffr/core/setup-guide";
import { waitingForYouOnce } from "@/lib/request-reads";
import { isDemo } from "@/lib/auth";
import { homeRedirect } from "@/lib/home-redirect";
import { currentActor } from "@/lib/viewer";
import { PageHeader } from "@/components/page-header";
import { Bone } from "@/components/skeleton";
import { DemoSection, KeyNumbersBlock, NextStepSection, SectionBones, StuckBlock, TodayLine, WaitingBlock, WorthALookBlock } from "./home-parts/sections";

/** Home: the next step while getting started, then what waits for the person; leads to First Steps or the Setup Guide when one is waiting. */
export default async function Home() {
  const actor = await currentActor();
  // First Steps draws its own frame, which only a page loaded anew gets: a move inside the app waits for the next load.
  const loaded = (await headers()).get("sec-fetch-dest") !== "empty";
  // The two checks do not depend on each other, so they run together (one wait before Home paints, not two).
  const [firstSteps, setupGuide] = await Promise.all([loaded ? leadToFirstSteps(actor).catch(() => false) : false, setupGuidePending(actor)]);
  const to = homeRedirect({ firstSteps, setupGuide });
  if (to) redirect(to);
  const demo = await isDemo();
  // Each section reads for itself inside its own Suspense boundary: Home paints at once and fills in as the reads finish.
  // The day and Waiting for you share one read, started here once.
  const waiting = waitingForYouOnce(actor);
  waiting.catch(() => undefined);
  return (
    <>
      <PageHeader title="Home" sub={<Suspense fallback={<Bone className="mt-1 h-5 w-40" />}><TodayLine waiting={waiting} /></Suspense>} />
      <div className="flex min-w-0 flex-col gap-6">
        {demo && <Suspense fallback={null}><DemoSection actor={actor} /></Suspense>}
        {!demo && <Suspense fallback={null}><NextStepSection actor={actor} /></Suspense>}
        <Suspense fallback={<SectionBones rows={3} />}><WaitingBlock waiting={waiting} actor={actor} /></Suspense>
        <Suspense fallback={null}><StuckBlock actor={actor} readOnly={demo} /></Suspense>
        <Suspense fallback={<SectionBones rows={4} />}><KeyNumbersBlock actor={actor} /></Suspense>
        <Suspense fallback={<SectionBones rows={2} />}><WorthALookBlock actor={actor} readOnly={demo} /></Suspense>
      </div>
    </>
  );
}
