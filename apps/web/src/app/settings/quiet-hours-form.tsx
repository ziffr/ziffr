"use client";
// Quiet hours (ticket #519; GLOSSARY: Quiet Hours): the hours and days when Ziffr sends no Prompt, reminder or Alert.
// One form for a person's own (with their time zone and a way back to the Workspace's default) and for the Workspace's
// default (Owners and Admins; read in the Workspace's time zone).
import { useId, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { SettingsSection } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { NativeSelect } from "@/components/ui/native-select";
import { NEVER_QUIET, WEEKDAYS, neverQuiet, type QuietRule } from "@ziffr/core/quiet-rules";

const hh = (h: number) => `${String(h).padStart(2, "0")}:00`;
// Monday first, as people read a week; the rule counts Sunday as 0.
const ORDER = [1, 2, 3, 4, 5, 6, 0];

/** The words for a rule, such as "19:00 to 07:00, and Saturday and Sunday". */
function describeRule(r: QuietRule): string {
  if (neverQuiet(r)) return "no quiet hours";
  const days = ORDER.filter((d) => r.days.includes(d)).map((d) => WEEKDAYS[d]);
  const hours = r.fromHour === r.toHour ? "" : `${hh(r.fromHour)} to ${hh(r.toHour)}`;
  return [hours, days.length ? `all day ${days.join(", ")}` : ""].filter(Boolean).join(", and ");
}

/** The quiet hours form. `rule` is what is saved for the person (`own`) or the Workspace, null while there is none;
 * `inherited` is the Workspace's default a person follows meanwhile; `save` writes a rule, and null clears it. With `section`
 * the form is a Settings section of its own (a card with the Save button in its footer); without, it is the bare fields. */
export function QuietHoursForm({ rule, inherited, own, canEdit, workspaceTimeZone, save, section }: { rule: QuietRule | null; inherited: QuietRule | null; own: boolean; canEdit: boolean; workspaceTimeZone: string; save: (r: QuietRule | null) => Promise<unknown>; section?: { title: string; description: string } }) {
  const [pending, start] = useTransition();
  const uid = useId();
  const start0 = rule ?? inherited ?? NEVER_QUIET;
  const [from, setFrom] = useState(start0.fromHour);
  const [to, setTo] = useState(start0.toHour);
  const [days, setDays] = useState<number[]>(start0.days);
  const [zone, setZone] = useState<string>(rule?.timeZone ?? "");
  const zones = useMemo(() => (typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : []), []);
  const run = (r: QuietRule | null, done: string) => start(async () => { try { unwrap(await save(r)); toast.success(done); } catch (err) { toast.error("Not saved", { description: shown(err) }); } });
  const current: QuietRule = { fromHour: from, toHour: to, days, timeZone: own ? zone || null : null };
  const allDays = days.length === 7;
  const note = (text: string) => (section ? <SettingsSection title={section.title} description={section.description}><p className="text-sm">{text}</p></SettingsSection> : <p className="text-sm">{text}</p>);
  if (!canEdit && own) return note("Quiet hours can't be changed in the demo.");
  if (!canEdit) return note(rule ? `Quiet hours for everyone who sets none: ${describeRule(rule)}.` : "No quiet hours by default.");
  const hours = (value: number, set: (h: number) => void, id: string) => (
    <NativeSelect id={id} value={value} onChange={(e) => set(Number(e.target.value))} className="w-full">{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hh(h)}</option>)}</NativeSelect>
  );
  const footer = (
    <>
      <Button type="submit" variant={section ? "default" : "outline"} disabled={pending || allDays}>Save</Button>
      {rule !== null && <Button type="button" variant="ghost" disabled={pending} onClick={() => run(null, own ? "Following the Workspace's default" : "Removed")}>{own ? "Use the Workspace's default" : "Remove"}</Button>}
    </>
  );
  const fields = (
    <>
      {own && <p className="text-sm">{rule ? "Your own quiet hours." : inherited ? `You follow the Workspace's default: ${describeRule(inherited)}.` : "You have none, and the Workspace has no default."}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field><FieldLabel htmlFor={`${uid}-from`}>From</FieldLabel>{hours(from, setFrom, `${uid}-from`)}</Field>
        <Field><FieldLabel htmlFor={`${uid}-until`}>Until</FieldLabel>{hours(to, setTo, `${uid}-until`)}</Field>
        {own && (
          <Field className="sm:col-span-2">
            <FieldLabel htmlFor={`${uid}-zone`}>Time zone</FieldLabel>
            <NativeSelect id={`${uid}-zone`} value={zone} onChange={(e) => setZone(e.target.value)} className="w-full">
              <option value="">Workspace ({workspaceTimeZone.replace(/_/g, " ")})</option>
              {zones.map((z) => <option key={z} value={z}>{z.replace(/_/g, " ")}</option>)}
            </NativeSelect>
          </Field>
        )}
      </div>
      <FieldSet className="gap-1">
        <FieldLegend variant="label">Quiet all day on</FieldLegend>
        <div className="mt-1 flex flex-wrap gap-x-4">
          {ORDER.map((d) => (
            <label key={d} className="flex min-h-11 items-center gap-2 text-sm">
              <Checkbox checked={days.includes(d)} onCheckedChange={(v) => setDays(v ? [...days, d] : days.filter((x) => x !== d))} />
              {WEEKDAYS[d].slice(0, 3)}
            </label>
          ))}
        </div>
      </FieldSet>
      {allDays && <p role="alert" className="text-sm text-destructive">Leave at least one day open, or messages could never be sent.</p>}
      <FieldDescription>From and Until the same hour means no quiet hours at night. {own ? "" : `Read in the Workspace's time zone, ${workspaceTimeZone.replace(/_/g, " ")}.`}</FieldDescription>
    </>
  );
  return (
    <form className={section ? undefined : "space-y-3"} onSubmit={(e) => { e.preventDefault(); if (!allDays) run(current, "Saved"); }}>
      {section ? <SettingsSection title={section.title} description={section.description} footer={footer}>{fields}</SettingsSection> : (
        <>
          {fields}
          <div className="flex flex-wrap gap-2">{footer}</div>
        </>
      )}
    </form>
  );
}
