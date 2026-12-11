"use client";
// One Metric's held values on Home (GLOSSARY: Approval, Held value, Allowed range; spec 0107, #2580): a row with the count
// and the reason, the values behind "Show", and "Approve all" / "Reject all". It sends the ids of the values it shows; the
// core decides each one again and says which it left (changed, or decided meanwhile). Nothing here decides who may.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { decideHeldGroup } from "@/app/workflow-actions";
import type { HeldGroup } from "@ziffr/core/held-approvals";

/** The buttons and the list of one group; `title` names the Metric for screen readers. */
export function HeldGroupActions({ held, title }: { held: HeldGroup; title: string }) {
  const router = useRouter();
  const [step, setStep] = useState<"look" | "approve" | "reject">("look");
  const [note, setNote] = useState("");
  const [said, setSaid] = useState<string | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const ids = held.values.map((v) => v.actionId);
  const run = (decision: "approve" | "reject") => start(async () => {
    setRefused(null);
    try {
      const words = unwrap(await decideHeldGroup(ids, decision, note)).words;
      // The action revalidates Home, so the row can leave at once and take its own message with it: a toast survives that.
      toast.success(words);
      setSaid(words);
      setTimeout(() => router.refresh(), 2500);
    } catch (e) { setRefused(shown(e)); }
  });
  if (said) return <p role="status" className="text-sm font-medium">{said}<span className="sr-only"> {title}</span></p>;
  return (
    <div className="w-full space-y-3 sm:w-80">
      <details className="text-sm">
        <summary className="flex min-h-11 cursor-pointer items-center underline-offset-2 hover:underline">Show the values<span className="sr-only">: {title}</span></summary>
        <ul className="space-y-2 pb-2">
          {held.values.map((v) => (
            <li key={v.actionId} className="flex flex-wrap justify-between gap-x-3 [overflow-wrap:anywhere]">
              <span>{v.period}{v.sentBy && <span className="text-muted-foreground">, sent by {v.sentBy}</span>}</span>
              <span className="fig font-semibold">{v.value}</span>
            </li>
          ))}
        </ul>
        {held.more > 0 && <p className="pb-2 text-muted-foreground">And {held.more} more. Decide these first; the rest show here afterwards.</p>}
      </details>
      <p className="text-sm text-muted-foreground">All {held.values.length} listed are {held.reason}.</p>
      {step === "look" && (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" className="max-sm:h-11 max-sm:flex-1" disabled={pending} onClick={() => setStep("approve")}>Approve all {held.values.length}<span className="sr-only">: {title}</span></Button>
          <Button type="button" variant="outline" className="max-sm:h-11 max-sm:flex-1" disabled={pending} onClick={() => setStep("reject")}>Reject all {held.values.length}<span className="sr-only">: {title}</span></Button>
        </div>
      )}
      {step === "approve" && (
        <div className="space-y-2">
          <p className="text-sm">Approve the {held.values.length} values listed, even though they lie {held.reason}? A value that changed since you looked is left for you.</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" className="max-sm:h-11 max-sm:flex-1" disabled={pending} onClick={() => run("approve")}>Yes, approve all</Button>
            <Button type="button" variant="ghost" className="max-sm:h-11" disabled={pending} onClick={() => setStep("look")}>Cancel</Button>
          </div>
        </div>
      )}
      {step === "reject" && (
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); run("reject"); }} aria-label={`Reject all: ${title}`}>
          <Textarea rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What should they check?" aria-label="What should they check?" className="text-base" autoFocus />
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" className="max-sm:h-11 max-sm:flex-1" disabled={pending || !note.trim()}>Reject all</Button>
            <Button type="button" variant="ghost" className="max-sm:h-11" disabled={pending} onClick={() => setStep("look")}>Cancel</Button>
          </div>
        </form>
      )}
      {refused && <p role="alert" className="text-sm text-bad">{refused}</p>}
    </div>
  );
}
