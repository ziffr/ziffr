// The line on the Dashboards of a Workspace whose GitHub repository has sent no numbers yet (spec 0144; GLOSSARY:
// Dashboard, Feed). The core decides whether there is one and who may read the repository's name; this only shows it and
// asks a small action about the notice alone until there is none, then draws the page once more: redrawing the whole page
// on a timer would count as a view each time. Not part of print, presenting or a View Link.
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { GithubNotice } from "@ziffr/core/github-connect";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { githubNoticeNow } from "@/app/connect-github/actions";

/** How often the page asks again, in milliseconds: often while numbers are expected, seldom otherwise. */
const EVERY = { waiting: 15_000, sending: 10_000, late: 60_000 };
/** After this long a page left open stops asking; loading it again starts over. */
const GIVE_UP = 30 * 60_000;

/** The words for each stage; only "sending" promises numbers. */
function githubNoticeWords({ repository, stage }: GithubNotice): string {
  if (stage === "sending") return `Your numbers from ${repository} are on their way. This takes a few minutes.`;
  if (stage === "late") return `${repository} has run, but no numbers have arrived. Check the file on GitHub.`;
  return `${repository} has not sent anything yet. One file still has to be added there. After that the numbers take a few minutes.`;
}

/** The notice with its link to the connect page. */
export function GithubNumbersNotice({ notice: first }: { notice: GithubNotice }) {
  const router = useRouter();
  const [notice, setNotice] = useState<GithubNotice | null>(first);
  const stage = notice?.stage;
  const [since] = useState(() => Date.now());
  useEffect(() => {
    if (!stage) return;
    const timer = setInterval(async () => {
      if (Date.now() - since > GIVE_UP) return clearInterval(timer);
      if (document.visibilityState !== "visible") return;
      const now = await githubNoticeNow().catch(() => undefined);
      if (now === undefined) return;
      setNotice(now);
      if (now === null) { clearInterval(timer); router.refresh(); }
    }, EVERY[stage]);
    return () => clearInterval(timer);
  }, [stage, since, router]);
  if (!notice) return null;
  return (
    <Alert role="status" data-no-print className="mb-4">
      <AlertDescription className="flex flex-col items-start gap-x-3 sm:flex-row sm:items-center sm:justify-between">
        <span className="min-w-0 [overflow-wrap:anywhere]"><strong className="block font-medium text-foreground">Waiting for GitHub</strong>{githubNoticeWords(notice)}</span>
        <Link href="/connect-github" className="inline-flex min-h-11 shrink-0 items-center underline underline-offset-2">Show me how</Link>
      </AlertDescription>
    </Alert>
  );
}
