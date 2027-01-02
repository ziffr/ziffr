"use client";
// Expected By and the Late Notice on the Feeds part of a Metric's Settings (GLOSSARY: Expected By, Late Notice): the days a
// Feed has after a period ends, changeable by who may edit the Metric, and one tick to be told when a number is late.
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { shown, unwrap } from "@/lib/action-error";
import { setExpectedDaysAction, setLateTellAction } from "./expected-actions";

const words = (days: number) => (days === 0 ? "the day the period ends" : `${days} ${days === 1 ? "day" : "days"} after the period ends`);

/** "Expected within 3 days after the period ends · Change", and the switch. Without `canChange` there is no Change; without
 * `canTell` (the Demo) no switch. */
export function ExpectedBy({ metricId, days, tell, canChange, canTell }: { metricId: number; days: number; tell: boolean; canChange: boolean; canTell: boolean }) {
  const [current, setCurrent] = useState(days);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(days));
  const [checked, setChecked] = useState(tell);
  const [said, setSaid] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    setSaid(null);
    start(async () => {
      try {
        const next = draft.trim() === "" ? NaN : Number(draft);
        unwrap(await setExpectedDaysAction(metricId, next));
        setCurrent(next);
        setEditing(false);
        setSaid("Saved.");
      } catch (err) {
        setSaid(shown(err));
      }
    });
  };
  const change = (next: boolean) => {
    setChecked(next);
    setSaid(null);
    start(async () => {
      try {
        unwrap(await setLateTellAction(metricId, next));
        setSaid(next ? "You get one email per period if the number is late." : "Switched off.");
      } catch (err) {
        setChecked(!next);
        setSaid(shown(err));
      }
    });
  };
  return (
    <div className="mt-3 flex flex-col">
      <p className="flex min-h-11 flex-wrap items-center gap-x-2">
        <span>Expected {current === 0 ? "by" : "within"} {words(current)}</span>
        {canChange && !editing && <Button type="button" variant="link" className="h-11 min-w-11 px-1 underline" onClick={() => { setDraft(String(current)); setEditing(true); }}>Change</Button>}
      </p>
      {editing && (
        <form onSubmit={save} className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2">
            <Input type="number" inputMode="numeric" min={0} max={90} required value={draft} onChange={(e) => setDraft(e.target.value)} className="h-11 w-20 text-base" />
            <span>days after the period ends</span>
          </label>
          <Button type="submit" className="min-h-11" disabled={pending}>Save</Button>
          <Button type="button" variant="ghost" className="min-h-11" onClick={() => setEditing(false)}>Cancel</Button>
        </form>
      )}
      {canTell && (
        <label className="flex min-h-11 items-center gap-3">
          <Checkbox className="size-5 shrink-0" checked={checked} disabled={pending} onCheckedChange={(next) => change(next === true)} />
          <span>Tell me if it is late</span>
        </label>
      )}
      {said && <p role="status" className="text-xs text-muted-foreground">{said}</p>}
    </div>
  );
}
