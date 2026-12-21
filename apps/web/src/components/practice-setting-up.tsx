"use client";
// The Practice Workspace that is still being made (spec 0063; GLOSSARY: Practice Workspace): the words and spinner shown in
// the Workspace switcher, the profile page and First Steps, and the page that asks again every few seconds until it is ready.
// Only the person's own Practice Workspace is ever described here.
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Spinner } from "@/components/ui/spinner";

/** How often, in milliseconds, a page asks again while the Practice Workspace is being made. */
export const PRACTICE_POLL_MS = 3000;

/** Draws the page again every few seconds while `active`, so the person sees it is ready without reloading. */
export function useRefreshWhile(active: boolean) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => router.refresh(), PRACTICE_POLL_MS);
    return () => window.clearInterval(timer);
  }, [active, router]);
}

/** The line that says the Practice Workspace is being set up, with a spinner. */
export function PracticeSettingUp({ stale = false }: { stale?: boolean }) {
  return (
    <p role="status" className="flex items-start gap-2 text-sm">
      <Spinner className="mt-0.5" />
      <span>
        Your Practice Workspace is being set up. This takes a few moments; you can wait here.
        {stale && " It has taken longer than it should: you can start it over."}
      </span>
    </p>
  );
}
