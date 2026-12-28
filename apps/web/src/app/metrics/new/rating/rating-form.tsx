"use client";
// "New rating" (spec 0122, GLOSSARY: Rating, Scale, Step): a Metric whose values are Steps on a Scale. A preset or a custom list of
// Steps; the Scale and the kind are fixed once the Metric exists. Only the choices the core lists come here; it validates all again.
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { matching, TickAll } from "@/components/tick-all";
import { PendingButton } from "@/components/pending-button";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { NativeSelect } from "@/components/ui/native-select";
import { SCALE_PRESETS } from "@ziffr/core/rating-presets";
import { PERIOD_LABEL, PERIODS } from "@ziffr/core/periods";
import { isActionError, UNEXPECTED } from "@/lib/action-error";
import { createRatingAction } from "./actions";

type StepRow = { label: string; value: string };
const START: StepRow[] = [{ label: "", value: "1" }, { label: "", value: "2" }];

export type RatingPerson = { id: string; name: string; role: string; color: string };

/** The form: name, description, how often, which way is better, who gives the values (the creator ticked, as for a Number) and the Scale. `available` is false on a plan without Ratings. */
export function RatingForm({ available, defaultName = "", people = [], viewer = null, extra }: { extra?: React.ReactNode; available: boolean; defaultName?: string; people?: RatingPerson[]; viewer?: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [preset, setPreset] = useState<string>("1-5");
  const [rows, setRows] = useState<StepRow[]>(START);
  const [submitters, setSubmitters] = useState<string[]>(viewer && people.some((p) => p.id === viewer) ? [viewer] : []);
  const [find, setFind] = useState("");
  const custom = preset === "custom";
  const shown = custom ? null : SCALE_PRESETS[preset as keyof typeof SCALE_PRESETS].steps;
  const field = "max-sm:min-h-11 max-sm:text-base";
  return (
    <form
      className="grid gap-6 lg:grid-cols-[1fr_20rem]"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const text = (k: string) => String(f.get(k) ?? "");
        start(async () => {
          setError(null);
          try {
            const steps = rows.map((r) => ({ label: r.label, value: r.value.trim() === "" ? null : Number(r.value) }));
            const made = await createRatingAction({ name: text("name"), description: text("description"), period: text("period"), polarity: text("polarity"), submitters: f.getAll("submitters").map(String), scalePreset: preset, steps, settings: text("settings") });
            if (isActionError(made)) { setError(made.error); return; }
            router.push(`/metrics/${made.slug}?created=1${made.warning ? "&partly=1" : ""}`);
          } catch {
            setError(UNEXPECTED);
          }
        });
      }}
    >
      <div className="space-y-6">
        <section className="stock rounded-[var(--radius-card)] p-5">
          <h2 className="mb-4 font-medium">What is it?</h2>
          <div className="grid gap-4">
            <div>
              <Label htmlFor="rating-format" className="mb-1.5 block">Format</Label>
              <NativeSelect id="rating-format" value="rating" onChange={() => router.push("/metrics/new")} className="w-full">
                <option value="number">Number</option>
                <option value="currency">Money</option>
                <option value="percent">Percent</option>
                <option value="rating">Rating</option>
              </NativeSelect>
            </div>
            <div><Label htmlFor="rating-name" className="mb-1.5 block">Name</Label><Input id="rating-name" name="name" required maxLength={120} defaultValue={defaultName} placeholder="e.g. Customer mood" className={field} /></div>
            <div><Label htmlFor="rating-description" className="mb-1.5 block">Description</Label><Textarea id="rating-description" name="description" rows={2} placeholder="What does a Step mean?" className="max-sm:text-base" /></div>
            <div className="grid grid-cols-2 gap-4">
              <div><Label htmlFor="rating-period" className="mb-1.5 block">How often</Label><NativeSelect id="rating-period" name="period" defaultValue="week" className="w-full">{PERIODS.map((p) => <option key={p} value={p}>{PERIOD_LABEL[p]}</option>)}</NativeSelect></div>
              <div><Label htmlFor="rating-polarity" className="mb-1.5 block">Which is better</Label><NativeSelect id="rating-polarity" name="polarity" defaultValue="higher" className="w-full"><option value="higher">A higher Step</option><option value="lower">A lower Step</option></NativeSelect></div>
            </div>
          </div>
        </section>
        {people.length > 0 && (
          <section className="stock rounded-[var(--radius-card)] p-5">
            <h2 className="mb-1 font-medium">Who submits</h2>
            <p className="mb-3 text-xs text-muted-foreground">Each gets a form link for this metric, and a first request for the value by chat or mail. Without anyone here nobody can check in.</p>
            <TickAll items={people} ticked={submitters} onChange={setSubmitters} find={find} onFind={setFind} findLabel="Find a person" />
            <div className="mt-2 flex flex-wrap gap-4">
              {/* A person the filter hides stays in the form, so their tick is still sent. */}
              {people.map((p) => (
                <label key={p.id} hidden={!matching([p], find).length} className="flex items-center gap-2 text-sm max-sm:min-h-11 [&[hidden]]:hidden">
                  <NativeCheckbox name="submitters" value={p.id} checked={submitters.includes(p.id)} onChange={(e) => setSubmitters(e.target.checked ? [...submitters, p.id] : submitters.filter((x) => x !== p.id))} />
                  <span className="size-2.5 rounded-full" style={{ background: p.color }} />
                  {p.name.split(" ")[0]} <span className="text-xs text-muted-foreground">{p.role}</span>
                </label>
              ))}
            </div>
          </section>
        )}
        <section className="stock rounded-[var(--radius-card)] p-5">
          <h2 className="mb-1 font-medium">Scale</h2>
          <p className="mb-4 text-xs text-muted-foreground">The Scale can’t be changed later. To use another one, make a copy with a different Scale.</p>
          <Label htmlFor="rating-scale" className="mb-1.5 block">Steps</Label>
          <NativeSelect id="rating-scale" value={preset} onChange={(e) => setPreset(e.target.value)} className="w-full">
            {Object.entries(SCALE_PRESETS).map(([id, p]) => <option key={id} value={id}>{p.name}</option>)}
            <option value="custom">Your own list of Steps</option>
          </NativeSelect>
          {shown && <p className="mt-3 text-sm text-muted-foreground [overflow-wrap:anywhere]">{shown.map((s) => s.label).join(", ")}</p>}
          {custom && (
            <div className="mt-3 space-y-2">
              {rows.map((r, i) => (
                <div key={i} className="flex items-center gap-2">
                  <Input aria-label={`Step ${i + 1} label`} value={r.label} maxLength={40} placeholder="Label" onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} className={`${field} min-w-0 flex-1`} />
                  <Input aria-label={`Step ${i + 1} number`} type="number" inputMode="decimal" step="any" value={r.value} placeholder="Not applicable" onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} className={`${field} w-28`} />
                  <Button type="button" variant="ghost" className="min-h-11 min-w-11" aria-label={`Remove step ${i + 1}`} disabled={rows.length <= 2} onClick={() => setRows(rows.filter((_, j) => j !== i))}>×</Button>
                </div>
              ))}
              <p className="text-xs text-muted-foreground">Numbers rise from the first Step to the last. Leave the number empty for one “Not applicable” Step; it is left out of averages.</p>
              <Button type="button" variant="outline" className="min-h-11" disabled={rows.length >= 12} onClick={() => setRows([...rows, { label: "", value: String((Number(rows[rows.length - 1]?.value) || rows.length) + 1) }])}>Add a Step</Button>
            </div>
          )}
        </section>
      </div>
      <aside className="space-y-3 lg:sticky lg:top-20 lg:self-start">
        {!available && <p role="status" className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--muted)] p-3 text-sm">Ratings are part of a paid plan. You can read this page, but making a Rating needs a plan that includes them. <Link href="/settings/plan" className="inline-flex min-h-11 items-center underline sm:min-h-0">See the plans</Link></p>}
        {error && <p role="alert" className="rounded-[var(--radius-card)] border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
      {extra}
        <PendingButton pending={pending} size="lg" className="w-full max-sm:min-h-11" disabled={!available}>Create rating</PendingButton>
        <Link href="/metrics/new" className={buttonVariants({ variant: "ghost", className: "w-full max-sm:min-h-11" })}>Cancel</Link>
      </aside>
    </form>
  );
}
