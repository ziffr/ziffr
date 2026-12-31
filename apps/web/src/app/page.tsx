// Home (spec 0080; GLOSSARY: Home, Pinned Metric, Schedule): the page Ziffr opens on, for every Member. Key numbers come
// first: six large cards, the person's pins or else the Metrics they own. One line above them says how much waits and is
// late and links to the Schedule; a wide screen also shows the three most urgent items with their actions in place. Below:
// Stuck with others and Worth a look. An Owner with unfinished First Steps is led there once (spec 0067); an invited Member
// lands here and is not sent to the Setup Guide (spec 0080 ticket 14). Once, after a person's first value, a card asks
// whether they want Tips (spec 0091), where Tips are switched on.
import { Suspense } from "react";
import Link from "next/link";
import type { Actor } from "@ziffr/core/actor";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Pin } from "lucide-react";
import { worthALook } from "@ziffr/core/home-worth-a-look";
import { buttonVariants } from "@/components/ui/button";
import { leadToFirstSteps } from "@ziffr/core/first-steps";
import { leadToShortStart } from "@ziffr/core/onboarding";
import { githubNoticeOnce, waitingForYouOnce } from "@/lib/request-reads";
import { GithubNumbersNotice } from "@/components/github-numbers-notice";
import { isDemo } from "@/lib/auth";
import { homeRedirect } from "@/lib/home-redirect";
import { currentActor } from "@/lib/viewer";
import { PageHeader } from "@/components/page-header";
import { Bone } from "@/components/skeleton";
import { BillingOfferBlock, DemoSection, KeyNumbersBlock, NextStepSection, SectionBones, StatusLine, StuckBlock, TipsBlock, TodayLine, WaitingBlock, WorthALookBlock } from "./home-parts/sections";

/** The line saying a repository's numbers are still to come, where there is one. */
async function GithubBlock({ actor }: { actor: Actor }) {
  const notice = await githubNoticeOnce(actor);
  return notice ? <GithubNumbersNotice notice={notice} /> : null;
}

/** Home: the next step while getting started, then what waits for the person; leads to First Steps when they are waiting. */
export default async function Home() {
  const actor = await currentActor();
  // Only a page loaded anew leads to First Steps: someone who chose Home inside the app is not sent back.
  const loaded = (await headers()).get("sec-fetch-dest") !== "empty";
  const firstSteps = loaded ? (await leadToFirstSteps(actor).catch(() => false)) || (await leadToShortStart(actor).catch(() => false)) : false;
  const to = homeRedirect({ firstSteps, guest: actor.role === "guest" });
  if (to) redirect(to);
  const demo = await isDemo();
  // Each section reads for itself inside its own Suspense boundary: Home paints at once and fills in as the reads finish.
  // The day and Waiting for you share one read, started here once.
  const waiting = waitingForYouOnce(actor);
  waiting.catch(() => undefined);
  const worth = worthALook(actor).catch(() => null);
  // The demo keeps no pins; a Guest is redirected above.
  const choose = !demo;
  return (
    <>
      <PageHeader title="Home" keepOnPhone besideTitle={choose} sub={<Suspense fallback={<Bone className="mt-1 h-5 w-40" />}><TodayLine waiting={waiting} /></Suspense>}>
        {choose && (
          <Link href="/metrics" className={buttonVariants({ variant: "outline", className: "max-sm:h-11 max-sm:border-0 max-sm:bg-transparent max-sm:px-0 max-sm:underline max-sm:shadow-none" })}><Pin aria-hidden className="max-sm:hidden" /> Choose numbers</Link>
        )}
      </PageHeader>
      <div className="flex min-w-0 flex-col gap-4 sm:gap-6">
        <Suspense fallback={<Bone className="h-6 w-56" />}><StatusLine waiting={waiting} worth={worth} /></Suspense>
        <Suspense fallback={null}><GithubBlock actor={actor} /></Suspense>
        {demo && <Suspense fallback={null}><DemoSection actor={actor} /></Suspense>}
        {!demo && <Suspense fallback={null}><NextStepSection actor={actor} /></Suspense>}
        {!demo && <Suspense fallback={null}><BillingOfferBlock actor={actor} /></Suspense>}
        <Suspense fallback={<SectionBones rows={4} />}><KeyNumbersBlock actor={actor} readOnly={demo} /></Suspense>
        <Suspense fallback={null}><WaitingBlock waiting={waiting} actor={actor} /></Suspense>
        {!demo && <Suspense fallback={null}><TipsBlock actor={actor} /></Suspense>}
        <Suspense fallback={null}><StuckBlock actor={actor} readOnly={demo} /></Suspense>
        <Suspense fallback={<SectionBones rows={2} />}><WorthALookBlock worth={worth} readOnly={demo} /></Suspense>
      </div>
    </>
  );
}

