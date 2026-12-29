// What a person can do about a limit that is too small (GLOSSARY: Plan, Billing Owner): who can change the plan, and
// the way to Plan and billing where this Installation sells plans.
import Link from "next/link";
import type { LimitHelp } from "@ziffr/core/limit-words";

/** Under the words of a limit. Renders nothing where there is nothing to say. */
export function LimitWay({ help }: { help: LimitHelp }) {
  if (!help.ask && !help.seePlans) return null;
  return (
    <p className="text-sm">
      {help.ask}{help.ask && help.seePlans && " "}
      {help.seePlans && <Link href="/settings/plan?view=plans" className="inline-flex min-h-11 items-center underline underline-offset-4">See plans</Link>}
    </p>
  );
}
