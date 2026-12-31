"use client";
// "How often it runs" on a Feed (spec 0130, decision 2; GLOSSARY: Feed, Automation Template): every hour, every day, every
// few days or on chosen weekdays, at a time, in a time zone. The setting is written into the file a person downloads, so
// the line beside it says that a change means downloading and importing the file again. Owners and Admins only; the core
// checks the shape and who may again.
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { NativeSelect } from "@/components/ui/native-select";
import { setFeedSchedule } from "@/app/feed-actions";
import { scheduleSentence, type FeedSchedule, type FeedScheduleSetting } from "@ziffr/core/feed-schedule-rules";

const DAYS = [["Sun", 0], ["Mon", 1], ["Tue", 2], ["Wed", 3], ["Thu", 4], ["Fri", 5], ["Sat", 6]] as const;
const pad = (n: number) => String(n).padStart(2, "0");

/** The Feed's schedule as a form: kind, then only what that kind needs. */
export function FeedScheduleField({ feedId, setting, onDownloadAgain }: { feedId: string; setting: FeedScheduleSetting; /** Leads to the Feed’s Templates, where the file is downloaded. */ onDownloadAgain: () => void }) {
  const s = setting.schedule;
  const [pending, start] = useTransition();
  const [kind, setKind] = useState<FeedSchedule["kind"]>(s.kind);
  const [time, setTime] = useState(s.kind === "hourly" ? "06:00" : `${pad(s.hour)}:${pad(s.minute)}`);
  const [every, setEvery] = useState(s.kind === "days" ? s.every : 2);
  const [days, setDays] = useState<number[]>(s.kind === "weekdays" ? s.days : [1]);
  const [zone, setZone] = useState(setting.timeZone);
  // The zones this browser knows; the server checks the one picked again.
  const zones = useMemo(() => {
    const all = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
    return ["UTC", ...all.filter((z) => z !== "UTC")];
  }, []);
  const [hour, minute] = time.split(":").map(Number);
  const draft: FeedSchedule =
    kind === "hourly" ? { kind } : kind === "daily" ? { kind, hour, minute } : kind === "days" ? { kind, every, hour, minute } : { kind, days, hour, minute };
  const save = () => start(async () => {
    try { unwrap(await setFeedSchedule(feedId, draft, zone)); toast.success("Saved. Download the file again to use it."); } catch (err) { toast.error("Not saved", { description: shown(err) }); }
  });
  const valid = /^\d\d:\d\d$/.test(time) && (kind !== "weekdays" || days.length > 0) && (kind !== "days" || (Number.isInteger(every) && every >= 1 && every <= 31));
  return (
    <fieldset className="space-y-3 rounded-[var(--radius-control)] border border-border p-3">
      <legend className="px-1 font-medium">How often it runs</legend>
      <p className="text-muted-foreground">{scheduleSentence(s)}, {setting.timeZone.replace(/_/g, " ")}{setting.isDefault ? " (as shipped)" : ""}.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor={`feed-sched-kind-${feedId}`}>Runs</FieldLabel>
          <NativeSelect id={`feed-sched-kind-${feedId}`} className="w-full" value={kind} onChange={(e) => setKind(e.target.value as FeedSchedule["kind"])}>
            <option value="hourly">every hour</option>
            <option value="daily">every day</option>
            <option value="days">every few days</option>
            <option value="weekdays">on chosen weekdays</option>
          </NativeSelect>
        </Field>
        {kind === "days" && (
          <Field>
            <FieldLabel htmlFor={`feed-sched-every-${feedId}`}>Every how many days (1 to 31)</FieldLabel>
            <Input id={`feed-sched-every-${feedId}`} type="number" inputMode="numeric" min={1} max={31} value={every} onChange={(e) => setEvery(Number(e.target.value))} />
          </Field>
        )}
        {kind !== "hourly" && (
          <Field>
            <FieldLabel htmlFor={`feed-sched-time-${feedId}`}>At</FieldLabel>
            <Input id={`feed-sched-time-${feedId}`} type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </Field>
        )}
        <Field className={kind === "hourly" ? "" : "sm:col-span-2"}>
          <FieldLabel htmlFor={`feed-sched-zone-${feedId}`}>Time zone</FieldLabel>
          <NativeSelect id={`feed-sched-zone-${feedId}`} className="w-full" value={zone} onChange={(e) => setZone(e.target.value)}>
            {(zones.includes(zone) ? zones : [zone, ...zones]).map((z) => <option key={z} value={z}>{z.replace(/_/g, " ")}</option>)}
          </NativeSelect>
        </Field>
      </div>
      {kind === "weekdays" && (
        <div role="group" aria-label="Weekdays" className="flex flex-wrap gap-x-4 gap-y-1">
          {DAYS.map(([label, n]) => (
            <label key={n} className="flex min-h-11 items-center gap-2" htmlFor={`feed-sched-day-${feedId}-${n}`}>
              <NativeCheckbox id={`feed-sched-day-${feedId}-${n}`} className="size-5" checked={days.includes(n)} onChange={(e) => setDays(e.target.checked ? [...days, n].sort() : days.filter((d) => d !== n))} />
              {label}
            </label>
          ))}
        </div>
      )}
      <p className="text-muted-foreground">The schedule is written into the file you download, so after a change, download the file again and import it in your tool. It applies only to templates marked as using it; a template without that mark runs on its own timing, and its file says so.</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" className="max-md:h-11" disabled={pending || !valid} onClick={save}>Save schedule</Button>
        <Button type="button" variant="outline" className="max-md:h-11" onClick={onDownloadAgain}>Download the file again</Button>
      </div>
    </fieldset>
  );
}
