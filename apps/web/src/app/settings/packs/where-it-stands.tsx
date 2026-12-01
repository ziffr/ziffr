"use client";
// Where an earlier Hand-over of a Pack Draft stands, on its "Publish" step (spec 0073, ticket 9; GLOSSARY: Pack Draft,
// Hand-over): in plain words, with what to do next. It asks again when the step is opened and when the person comes
// back to the tab; the server asks the Marketplace only where something can still change, and not too often.
import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { checkDraftStatus } from "@/app/pack-draft-actions";
import { Button } from "@/components/ui/button";
import { shown, unwrap } from "@/lib/action-error";
import { TEXT_BUTTON } from "@/app/use-pack/parts";
import type { PackDraftStatus } from "@ziffr/core/pack-draft-status";
import { PublishDetails, mayStillChange, publishStateName } from "./publish-state";
import { WHAT_NOW } from "./publish-words";

/** The state of the last Hand-over, or nothing for a draft never handed over. `ask`: publishing is on here. */
export function WhereItStands({ id, status, ask }: { id: string; status: PackDraftStatus | null; ask: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [problem, setProblem] = useState<string | null>(null);
  const live = ask && mayStillChange(status);
  const check = useCallback(() => start(async () => {
    try {
      unwrap(await checkDraftStatus(id));
      setProblem(null);
    } catch (e) {
      setProblem(shown(e));
    }
  }), [id]);
  useEffect(() => {
    if (live) check();
    // Publishing happens in another tab: coming back here shows what happened there.
    const back = () => {
      if (document.visibilityState !== "visible") return;
      if (live) check();
      router.refresh();
    };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [live, check, router]);
  if (!status) return null;
  return (
    <section aria-labelledby="stands" className="space-y-2 rounded-[var(--radius-control)] border border-border p-3">
      <h3 id="stands" className="font-medium">Your last try: {publishStateName(status)}</h3>
      <p>{WHAT_NOW[status.state]}</p>
      <PublishDetails status={status} />
      {live && <Button type="button" variant="outline" className={TEXT_BUTTON} disabled={pending} onClick={check}>{pending ? "Checking" : "Check again"}</Button>}
      {problem && <p role="alert">{problem}</p>}
    </section>
  );
}
