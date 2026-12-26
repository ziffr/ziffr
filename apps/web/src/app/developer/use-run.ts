"use client";
// One change at a time in the Developer area (GLOSSARY: Developer area): run it, say a refusal, keep buttons off meanwhile.
import { useTransition } from "react";
import { toast } from "sonner";
import { shown, unwrap, type ActionError } from "@/lib/action-error";

/** `run` calls an action and says `done` when it went through. */
export function useRun() {
  const [pending, start] = useTransition();
  const run = <T,>(action: () => Promise<T | ActionError>, done?: string, after?: (result: T) => void) => start(async () => {
    try {
      const result = unwrap(await action());
      if (done) toast.success(done);
      after?.(result);
    } catch (e) {
      toast.error("Not done", { description: shown(e) });
    }
  });
  return { pending, run };
}
