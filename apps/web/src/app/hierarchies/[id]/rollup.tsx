"use client";
// Which figure of a Hierarchy Number rolls up (spec 0131; GLOSSARY: Own figure, Added-up figure): the setting of an
// added-up number and the form to change it from a period on. The core decides who may; this only offers the form.
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { periodLabel, type Span, type YearStart } from "@ziffr/core/periods";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { changeRollUp } from "@/app/hierarchy-actions";
import { PHONE_BUTTON_SM } from "@/app/setup/phone";
import { isActionError } from "@/lib/action-error";

const CHOICES = { below: "What is below", own: "Own figure where given" } as const;

type Change = { fromPeriod: string; ownCounts: boolean };

/** What the level above adds up for one number, what changed when, and the form for a change. */
export function RollUpSetting({ hierarchyId, number: n, changes, today, yearStart, canChange }: {
  hierarchyId: string; number: { id: string; name: string; period: string }; changes: Change[]; today: string; yearStart: YearStart; canChange: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<keyof typeof CHOICES>("below");
  const [from, setFrom] = useState(today);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const label = (day: string) => periodLabel(day, n.period as Span, yearStart);
  const show = () => {
    setChoice(changes.at(-1)?.ownCounts ? "below" : "own"); setFrom(today); setError(null); setOpen(!open);
  };
  const save = () => start(async () => {
    setError(null);
    const answer = await changeRollUp({ hierarchyId, numberId: n.id, ownCounts: choice === "own", from });
    if (isActionError(answer)) setError(answer.error);
    else { toast.success("Setting changed."); setOpen(false); }
  });
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 break-words text-muted-foreground">
          The level above adds up: {changes.length === 0 ? "what is below." : changes.map((c, i) => `${i === 0 ? "" : ", then "}${CHOICES[c.ownCounts ? "own" : "below"].toLowerCase()} from ${label(c.fromPeriod)}`).join("") + "."}
        </p>
        {canChange && <Button type="button" variant="outline" className={PHONE_BUTTON_SM} aria-expanded={open} aria-label={`Change what counts above for ${n.name}`} onClick={show}>Change what counts</Button>}
      </div>
      {open && (
        <div className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor={`counts-${n.id}`}>The level above adds up</Label>
            <NativeSelect id={`counts-${n.id}`} className="w-full" value={choice} onChange={(e) => setChoice(e.target.value as keyof typeof CHOICES)}>
              {Object.entries(CHOICES).map(([v, words]) => <NativeSelectOption key={v} value={v}>{words}</NativeSelectOption>)}
            </NativeSelect>
          </div>
          <div className="space-y-1">
            <Label htmlFor={`from-${n.id}`}>From the period that holds</Label>
            <Input id={`from-${n.id}`} type="date" className="w-full" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <p className="text-muted-foreground">Earlier periods keep their sums. Changes made for later periods are replaced.</p>
          {error && <p role="alert" className="text-destructive">{error}</p>}
          <Button type="button" className={PHONE_BUTTON_SM} disabled={pending || !from} onClick={save}>Save the setting</Button>
        </div>
      )}
    </div>
  );
}
