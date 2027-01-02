"use client";
// The Upload Reminder on the page of a Metric the person's own spreadsheet fills (GLOSSARY: Upload Reminder): one tick.
import { useState, useTransition } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { shown, unwrap } from "@/lib/action-error";
import { setReminderAction } from "./reminder-actions";
import { reminderWords } from "./reminder-words";

/** Off unless the person ticked it; ticking it says when the first reminder goes. */
export function ReminderSwitch({ metricId, on, label = "Remind me to upload the file", hint }: { metricId: number; on: boolean; label?: string; /** What stands now, until something is ticked. */ hint?: string }) {
  const [checked, setChecked] = useState(on);
  const [said, setSaid] = useState<string | null>(on ? hint ?? null : null);
  const [pending, start] = useTransition();
  const change = (next: boolean) => {
    setChecked(next);
    setSaid(null);
    start(async () => {
      try {
        const [r] = unwrap(await setReminderAction([metricId], next));
        setSaid(next ? `${reminderWords(r!)}.` : "Switched off.");
      } catch (e) {
        setChecked(!next);
        setSaid(shown(e));
      }
    });
  };
  return (
    <div className="flex flex-col">
      <label className="flex min-h-11 items-center gap-3">
        <Checkbox className="size-5 shrink-0" checked={checked} disabled={pending} onCheckedChange={(next) => change(next === true)} />
        <span>{label}</span>
      </label>
      {said && <p role="status" className="pl-8 text-muted-foreground">{said}</p>}
    </div>
  );
}
