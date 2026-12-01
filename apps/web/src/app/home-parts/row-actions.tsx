"use client";
// A row of Waiting for you that is done in place (spec 0080, ticket #1672; GLOSSARY: Home, Approval): "Give all N" opens a
// combined form with only that row's numbers, and "Approve" first says what is approved, then approves. Both call the core
// through server actions that check everything again; nothing here decides who may. A mistaken Approve is not undone here:
// the confirmation comes first, and a wrong value is corrected through the Approval page, as before.
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { approveValue } from "@/app/workflow-actions";
import { approvalAbout, giveAllForm, giveAllValues } from "@/app/home-waiting-actions";
import type { ApprovalToConfirm, GiveAllField, GiveAllRow } from "@ziffr/core/home-waiting";

const fieldId = (f: { slug: string; period: string }) => `give-${f.slug}-${f.period}`;

/** "Give all N" (or "Give both"): the row's own numbers in one form, sent together. */
export function GiveAllButton({ numbers, label, primary, title }: { numbers: { slug: string; period: string }[]; label: string; primary: boolean; title: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [fields, setFields] = useState<GiveAllField[] | null>(null);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [said, setSaid] = useState<GiveAllRow[] | null>(null);
  const [pending, start] = useTransition();
  const show = () => start(async () => {
    try {
      setFields(unwrap(await giveAllForm(numbers)));
      setOpen(true);
    } catch (e) { toast.error("Not opened", { description: shown(e) }); }
  });
  const send = () => start(async () => {
    try {
      const entries = (fields ?? []).map((f) => ({ slug: f.slug, period: f.period, value: typed[fieldId(f)] ?? "" }));
      const rows = unwrap(await giveAllValues(entries));
      setSaid(rows);
      // What was kept leaves the row; what was refused stays, with its words.
      if (rows.some((r) => r.ok)) router.refresh();
    } catch (e) { toast.error("Not sent", { description: shown(e) }); }
  });
  const left = fields?.filter((f) => !said?.some((r) => r.slug === f.slug && r.period === f.period && r.ok)) ?? [];
  return (
    <div className="w-full sm:w-auto">
      <Button type="button" variant={primary ? "default" : "outline"} className="max-sm:h-11 max-sm:w-full" aria-expanded={open} disabled={pending} onClick={() => (open ? setOpen(false) : fields ? setOpen(true) : show())}>
        {label}<span className="sr-only">: {title}</span>
      </Button>
      {open && (
        <form className="mt-3 space-y-3 sm:w-80" onSubmit={(e) => { e.preventDefault(); send(); }} aria-label={title}>
          {left.map((f) => (
            <label key={fieldId(f)} htmlFor={fieldId(f)} className="block space-y-1 text-sm">
              <span className="font-medium [overflow-wrap:anywhere]">{f.name}</span>
              <Input id={fieldId(f)} name={fieldId(f)} inputMode="decimal" autoComplete="off" placeholder={f.placeholder} maxLength={200} className="h-11 text-base" value={typed[fieldId(f)] ?? ""} onChange={(e) => setTyped({ ...typed, [fieldId(f)]: e.target.value })} />
            </label>
          ))}
          {!left.length && <p className="text-sm text-muted-foreground">Nothing left to give here.</p>}
          {said && (
            <ul className="space-y-1 text-sm" aria-live="polite">
              {said.map((r) => <li key={fieldId(r)} className={r.ok ? "text-muted-foreground" : "text-bad"}>{fields?.find((f) => f.slug === r.slug && f.period === r.period)?.name}: {r.detail}</li>)}
            </ul>
          )}
          {!!left.length && <Button type="submit" className="max-sm:h-11 max-sm:w-full" disabled={pending || !left.some((f) => (typed[fieldId(f)] ?? "").trim())}>Send</Button>}
        </form>
      )}
    </div>
  );
}

/** "Approve": what is approved is said first (Metric, period, value, who submitted it, why it waits); then one press approves. */
export function ApproveRow({ actionId, path, title }: { actionId: number; path: string; title: string }) {
  const router = useRouter();
  const [about, setAbout] = useState<ApprovalToConfirm | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const look = () => start(async () => {
    setRefused(null);
    try { setAbout(unwrap(await approvalAbout(actionId))); } catch (e) { setRefused(shown(e)); }
  });
  const approve = () => start(async () => {
    try {
      setDone(String(unwrap(await approveValue(actionId))));
      setAbout(null);
      setTimeout(() => router.refresh(), 2500);
    } catch (e) { setRefused(shown(e)); }
  });
  if (done) return <p role="status" className="text-sm font-medium">Approved<span className="sr-only">: {title}. </span><span className="block font-normal text-muted-foreground">{done}</span></p>;
  return (
    <div className="w-full sm:w-auto">
      {!about && (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" className="max-sm:h-11 max-sm:flex-1" disabled={pending} onClick={look}>Approve<span className="sr-only">: {title}</span></Button>
          <Link href={path} className={cn(buttonVariants({ variant: "ghost" }), "max-sm:h-11")}>Send back or correct</Link>
        </div>
      )}
      {about && (
        <div className="space-y-3 text-sm sm:w-80">
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
            <dt className="text-muted-foreground">Metric</dt><dd className="[overflow-wrap:anywhere]">{about.metric}</dd>
            <dt className="text-muted-foreground">Period</dt><dd>{about.period}</dd>
            <dt className="text-muted-foreground">Value</dt><dd className="fig font-semibold">{about.value}</dd>
            <dt className="text-muted-foreground">Submitted by</dt><dd className="[overflow-wrap:anywhere]">{about.submittedBy}</dd>
            {about.reason && <><dt className="text-muted-foreground">Why it waits</dt><dd className="[overflow-wrap:anywhere]">{about.reason}</dd></>}
          </dl>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" className="max-sm:h-11 max-sm:flex-1" disabled={pending} onClick={approve}>Approve this value</Button>
            <Button type="button" variant="ghost" className="max-sm:h-11" disabled={pending} onClick={() => setAbout(null)}>Cancel</Button>
          </div>
          <Link href={path} className={cn(buttonVariants({ variant: "link" }), "h-auto px-0 max-sm:min-h-11")}>Send back or correct</Link>
        </div>
      )}
      {refused && <p role="alert" className="mt-2 text-sm text-bad">{refused}</p>}
    </div>
  );
}
