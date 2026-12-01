"use client";
// The workspace's year start (spec 0017, ticket #39; GLOSSARY: Fiscal Year): where its quarters, half-years and years
// begin. The core says which months it may move to and checks the month again on the server.
import { shown, unwrap } from "@/lib/action-error";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { SettingsSection } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { NativeSelect } from "@/components/ui/native-select";
import { setYearStart } from "@/app/settings-actions";
import { monthName, periodLabel, periodStart, type YearStart } from "@ziffr/core/periods";

const MONTHS = Array.from({ length: 12 }, (_, i) => (i + 1) as YearStart);

/** "Year starts in", with a form for Owners and Admins; months that would split what is kept by quarter or year are
 * left out, and the page says why. */
export function YearStartForm({ yearStart, allowed, why, canEdit, today }: { yearStart: YearStart; allowed: YearStart[]; why: string | null; canEdit: boolean; today: string }) {
  const [pending, start] = useTransition();
  const [m, setM] = useState<YearStart>(yearStart);
  // What the choice means, in the names Ziffr will use: this year and its quarter now.
  const example = `This year is ${periodLabel(periodStart(today, "year", m), "year", m)}; this quarter is ${periodLabel(periodStart(today, "quarter", m), "quarter", m)}.`;
  const save = () => start(async () => {
    try { unwrap(await setYearStart(m)); toast.success("Saved"); } catch (err) { toast.error("Not saved", { description: shown(err) }); }
  });
  const title = "Fiscal year";
  const description = "Where quarters, half-years and years begin, for Metrics, Comparisons and Snapshots alike. Months, weeks and days keep their calendar names.";
  const notes = (
    <>
      <p className="text-sm text-muted-foreground">{example}</p>
      {/* Stored quarters and years keep the starts they were kept with, so a month that would split them is out. */}
      {canEdit && why && <p className="text-sm text-muted-foreground">{why}</p>}
    </>
  );
  if (!canEdit) return <SettingsSection title={title} description={description}><p className="text-sm">Year starts in {monthName(yearStart)}</p>{notes}</SettingsSection>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); save(); }}>
      <SettingsSection title={title} description={description} footer={<Button type="submit" disabled={pending || m === yearStart}>Save</Button>}>
        <Field>
          <FieldLabel htmlFor="year-start">Year starts in</FieldLabel>
          <NativeSelect id="year-start" value={m} disabled={pending} onChange={(e) => setM(Number(e.target.value) as YearStart)} className="w-full">
            {MONTHS.map((x) => <option key={x} value={x} disabled={!allowed.includes(x)}>{monthName(x)}</option>)}
          </NativeSelect>
        </Field>
        {notes}
      </SettingsSection>
    </form>
  );
}
