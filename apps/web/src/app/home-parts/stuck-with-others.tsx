"use client";
// Home's "Stuck with others" (GLOSSARY: Home, Metric Owner): for an Owner or Admin, who is late with a number of a Metric they
// own and how late, with Ask again, which then reads "Asked just now". Not counted. It draws only what the core's
// `stuckWithOthers` returned; Ask again calls the core through a server action that checks everything again, and is left
// out for a visitor of the read-only demo.
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { StuckRow } from "@ziffr/core/home-stuck";
import { isActionError } from "@/lib/action-error";
import { askAgain } from "@/app/home-stuck-actions";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/** How late, in words. */
export function lateWords(late: number): string {
  return late <= 0 ? "due today" : late === 1 ? "1 day late" : `${late} days late`;
}

function Row({ row, readOnly }: { row: StuckRow; readOnly: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [asked, setAsked] = useState(row.asked);
  const press = () => start(async () => {
    const r = await askAgain(row.metricId, row.submitterId);
    if (isActionError(r)) { toast.error("Not asked", { description: r.error }); return; }
    if (!r.ok) { toast.error("Not asked", { description: r.note }); return; }
    setAsked(true);
    router.refresh();
  });
  return (
    <li className="flex flex-col gap-3 border-b px-4 py-3 last:border-0 sm:flex-row sm:items-center sm:gap-4">
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="line-clamp-2 font-medium [overflow-wrap:anywhere]">{row.who}</p>
        <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{row.metric}, {lateWords(row.late)}</p>
      </div>
      {!readOnly && (
        <Button type="button" variant="outline" className="max-sm:h-11 max-sm:w-full" disabled={pending || asked} onClick={press}>
          {asked ? "Asked just now" : "Ask again"}<span className="sr-only">: {row.who}, {row.metric}</span>
        </Button>
      )}
    </li>
  );
}

/** The section: nothing is drawn when nobody is late. */
export function StuckWithOthersSection({ rows, more, readOnly }: { rows: StuckRow[]; more: number; readOnly: boolean }) {
  if (!rows.length) return null;
  return (
    <section aria-labelledby="stuck-heading" className="space-y-2 max-sm:order-3">
      <div>
        <h2 id="stuck-heading" className="text-base font-semibold">Stuck with others</h2>
        <p className="text-sm text-muted-foreground">On numbers you are responsible for</p>
      </div>
      <Card className="gap-0 py-0">
        <ul>{rows.map((r) => <Row key={`${r.metricId}:${r.submitterId}`} row={r} readOnly={readOnly} />)}</ul>
      </Card>
      {more > 0 && <Link href="/schedule" className={cn(buttonVariants({ variant: "ghost" }), "max-sm:h-11")}>See all in Schedule</Link>}
    </section>
  );
}
