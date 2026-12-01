"use client";
// The workspace's clock in the workspace settings (spec 0005 #84, moved by spec 0006; GLOSSARY: Workflow): the time zone its days are
// counted in and the hour its Workflows run each morning. Owners and Admins change it; others see it.
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { SettingsSection } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { NativeSelect } from "@/components/ui/native-select";
import { setWorkspaceClock } from "@/app/team-actions";


/** The time zone and run hour, with a form for those who may change them. */
export function WorkspaceClock({ timeZone, runHour, weekStart, canEdit }: { timeZone: string; runHour: number; weekStart: 0 | 1; canEdit: boolean }) {
  const [pending, start] = useTransition();
  const [zone, setZone] = useState(timeZone);
  const [hour, setHour] = useState(runHour);
  const [first, setFirst] = useState<0 | 1>(weekStart);
  // The zones this browser knows; the server checks the one picked again.
  const zones = useMemo(() => {
    const all = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
    return ["UTC", ...all.filter((z) => z !== "UTC")];
  }, []);
  const hh = (h: number) => `${String(h).padStart(2, "0")}:00`;
  const title = "Workspace time";
  const description = "Which day it is for this team, the hour its Workflows ask, remind and escalate each morning, and the first day of the week in the Schedule.";
  if (!canEdit) return <SettingsSection title={title} description={description}><p className="text-sm">{timeZone.replace(/_/g, " ")}, Workflows run at {hh(runHour)}, weeks start on {weekStart === 0 ? "Sunday" : "Monday"}.</p></SettingsSection>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); start(async () => { try { unwrap(await setWorkspaceClock({ timeZone: zone, runHour: hour, weekStart: first })); toast.success("Saved"); } catch (err) { toast.error("Not saved", { description: shown(err) }); } }); }}>
      <SettingsSection title={title} description={description} footer={<Button type="submit" disabled={pending || (zone === timeZone && hour === runHour && first === weekStart)}>Save</Button>}>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field className="sm:col-span-3">
            <FieldLabel htmlFor="clock-zone">Time zone</FieldLabel>
            <NativeSelect id="clock-zone" value={zone} onChange={(e) => setZone(e.target.value)} className="w-full">{(zones.includes(zone) ? zones : [zone, ...zones]).map((z) => <option key={z} value={z}>{z.replace(/_/g, " ")}</option>)}</NativeSelect>
          </Field>
          <Field className="sm:col-span-2">
            <FieldLabel htmlFor="clock-hour">Workflows run at</FieldLabel>
            <NativeSelect id="clock-hour" value={hour} onChange={(e) => setHour(Number(e.target.value))} className="w-full">{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hh(h)}</option>)}</NativeSelect>
          </Field>
          <Field>
            <FieldLabel htmlFor="clock-week">Week starts on</FieldLabel>
            <NativeSelect id="clock-week" value={first} onChange={(e) => setFirst(Number(e.target.value) === 0 ? 0 : 1)} className="w-full"><option value={1}>Monday</option><option value={0}>Sunday</option></NativeSelect>
          </Field>
        </div>
      </SettingsSection>
    </form>
  );
}
