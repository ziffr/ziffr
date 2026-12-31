"use client";
// A dashboard's Snapshots (spec 0013, ticket #175; spec 0020; GLOSSARY: Snapshot): the list by its title, newest period first,
// drafts marked, and Take a Snapshot… for its owner and Editors. The core decides which Snapshots are listed.
import { useEffect, useId, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { Camera } from "lucide-react";
import type { MenuEntry } from "@/components/object-toolbar";
import { closePeriodNow, setAutoSnapshots, snapshotChoices, takeSnapshot } from "@/app/snapshot-actions";
import { useConfirm, type ConfirmOptions } from "@/components/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { SlideOverWindow } from "@/components/slide-over-window";
import { Field, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { formatDate } from "@ziffr/core/format";
import { completePeriods, isFree, noValuesWords, offeredPeriods, snapshotTitle, type SnapshotChoices, type SnapshotPeriodKind } from "@ziffr/core/snapshot-periods";
import type { SnapshotSummary } from "@ziffr/core/snapshots";
import { type YearStart } from "@ziffr/core/periods";

const KINDS: { id: SnapshotPeriodKind; label: string }[] = [{ id: "month", label: "Month" }, { id: "quarter", label: "Quarter" }, { id: "half", label: "Half-year" }, { id: "year", label: "Year" }, { id: "week", label: "Week" }];

/** "half-year" for "half": how a period length reads in "every …". */
const every = (k: SnapshotPeriodKind) => (KINDS.find((x) => x.id === k)?.label ?? k).toLowerCase();

/** What Close period now asks first, wherever it is offered. */
export const closeWords = (label: string): ConfirmOptions => ({
  title: `Close ${label} now?`,
  description: "Ziffr takes the Closing Snapshot with the numbers as they are now and lists what is missing. There is one for each period, and values that arrive later do not change it. Values are not locked by this.",
  confirmLabel: "Close period now", cancelLabel: "Keep waiting", destructive: false,
});

/** The Snapshots entry of one dashboard’s More menu, and the two panels it opens; `canTake` for its owner and Editors who may
 * create. `auto` is how it takes Snapshots by itself, given only to its owner, who alone may change it (#176). `today` is
 * the day it is in the Workspace, from the server: which periods are complete never follows the browser’s calendar. The
 * entry is null for whoever sees none and may take none. Draw `dialogs` once beside the toolbar. */
export function useSnapshotEntry({ dashboardId, snapshots, canTake, auto, yearStart, today }: { dashboardId: number; snapshots: SnapshotSummary[]; canTake: boolean; auto?: { every: SnapshotPeriodKind | null; waitDays: number } | null; yearStart: YearStart; today: string }): { entry: MenuEntry | null; dialogs: React.ReactNode } {
  const router = useRouter();
  const [taking, setTaking] = useState(false);
  const [setting, setSetting] = useState(false);
  const dialogs = (
    <>
      {taking && <TakeDialog dashboardId={dashboardId} yearStart={yearStart} today={today} onClose={() => setTaking(false)} />}
      {setting && auto && <AutoDialog dashboardId={dashboardId} auto={auto} onClose={() => setSetting(false)} />}
    </>
  );
  if (!snapshots.length && !canTake) return { entry: null, dialogs };
  const sub: NonNullable<MenuEntry["sub"]> = [
    ...snapshots.map((s) => ({ key: s.id, label: `${snapshotTitle(s, formatDate)}${s.shownAt ? "" : " (draft)"}`, onSelect: () => router.push(`/dashboards/${dashboardId}/snapshots/${s.id}`) })),
    ...(snapshots.length === 0 ? [{ key: "none", label: "None yet", onSelect: () => {} }] : []),
    ...(canTake ? [{ key: "take", label: "Take a Snapshot…", separated: true, onSelect: () => setTimeout(() => setTaking(true), 0) }] : []),
    ...(canTake && auto ? [{ key: "auto", label: auto.every ? `Takes one every ${every(auto.every)}…` : "Take one by itself…", onSelect: () => setTimeout(() => setSetting(true), 0) }] : []),
  ];
  return { entry: { label: "Snapshots", icon: <Camera aria-hidden />, sub }, dialogs };
}

/** Picks the period to take a Snapshot of: by default the last complete month that has values and no Snapshot yet.
 * The core says which periods have none or are taken; those cannot be chosen, and a taken one can be opened. */
function TakeDialog(props: React.ComponentProps<typeof TakeForm>) {
  // The form holds its state inside the panel, which reads its content once.
  return (
    <SlideOverWindow title="Take a Snapshot" onClose={props.onClose}>
      <TakeForm {...props} />
    </SlideOverWindow>
  );
}

function TakeForm({ dashboardId, yearStart, today, onClose }: { dashboardId: number; yearStart: YearStart; today: string; onClose: () => void }) {
  const [kind, setKind] = useState<SnapshotPeriodKind>("month");
  // Undefined while asking; null when the read failed, which rules no period out: taking says why not.
  const [choices, setChoices] = useState<SnapshotChoices | null | undefined>(undefined);
  useEffect(() => {
    let open = true;
    snapshotChoices(dashboardId).then((r) => { if (open) setChoices(unwrap(r)); }).catch(() => { if (open) setChoices(null); });
    return () => { open = false; };
  }, [dashboardId]);
  const periods = choices ? choices[kind].periods : completePeriods(kind, today, offeredPeriods(kind), yearStart).map((p) => ({ ...p, hasValues: true, takenId: null, interimId: null, closes: false }));
  const [picked, setStart] = useState<string | null>(null);
  const free = periods.filter(isFree);
  const start = (free.find((p) => p.start === picked) ?? free[0] ?? periods[0]).start;
  const chosen = periods.find((p) => p.start === start);
  const existing = periods.find((p) => p.takenId !== null);
  const none = choices ? noValuesWords(choices, kind, today) : null;
  const [pending, run] = useTransition();
  const { confirm, dialog } = useConfirm();
  const take = (f: typeof takeSnapshot) => run(async () => {
    try { unwrap(await f(dashboardId, kind, start)); } catch (err) {
      // A redirect after taking it is not a failure.
      if ((err as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) throw err;
      toast.error("No Snapshot taken", { description: shown(err) });
    }
  });
  const blocked = pending || choices === undefined || Boolean(none);
  const pick = (k: SnapshotPeriodKind) => { setKind(k); setStart(null); };
  const id = useId();
  return (
    <>
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">The dashboard as it is now, with the values up to the end of the period. Its numbers never change; you write its words afterwards. It is a draft for you and the dashboard’s Editors until you show it.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor={`${id}-kind`}>Period</FieldLabel>
            <NativeSelect id={`${id}-kind`} aria-label="Period length" value={kind} onChange={(e) => pick(e.target.value as SnapshotPeriodKind)} className="w-full">
              {KINDS.map((k) => <NativeSelectOption key={k.id} value={k.id}>{k.label}</NativeSelectOption>)}
            </NativeSelect>
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-which`}>Which</FieldLabel>
            <NativeSelect id={`${id}-which`} aria-label="Which period" value={start} onChange={(e) => setStart(e.target.value)} className="w-full">
              {periods.map((p) => <NativeSelectOption key={p.start} value={p.start} disabled={!isFree(p)}>{p.takenId !== null ? `${p.label} (closed)` : p.hasValues ? p.label : `${p.label} (no values)`}</NativeSelectOption>)}
            </NativeSelect>
          </Field>
        </div>
        {!none && <p className="text-sm text-muted-foreground">
          {chosen?.closes
            ? "All values are in or the closing day has passed, so this is the period’s Closing Snapshot. There is one for each period."
            : `This period is not closed yet, so this is an interim Snapshot, as of today.${chosen?.interimId ? " It replaces the interim one you have." : ""} The Closing Snapshot still follows.`}
        </p>}
        {dialog}
        {existing && <Link href={`/dashboards/${dashboardId}/snapshots/${existing.takenId}`} onClick={onClose} className="inline-flex min-h-11 items-center text-sm underline underline-offset-2">Open the Closing Snapshot of {existing.label}</Link>}
        {none && <p role="status" className="text-sm">{none}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          {chosen && !chosen.closes && choices && <Button variant="outline" disabled={blocked} onClick={async () => { if (await confirm(closeWords(chosen.label))) take(closePeriodNow); }}>Close period now…</Button>}
          <Button disabled={blocked} onClick={() => take(takeSnapshot)}>{chosen?.closes ? "Take Closing Snapshot" : "Take interim Snapshot"}</Button>
        </div>
      </div>
    </>
  );
}

/** Whether, and how often, the dashboard takes a Snapshot by itself, and how long it waits for the Locks. */
function AutoDialog(props: React.ComponentProps<typeof AutoForm>) {
  // The form holds its state inside the panel, which reads its content once.
  return (
    <SlideOverWindow title="Take Snapshots by themselves" onClose={props.onClose}>
      <AutoForm {...props} />
    </SlideOverWindow>
  );
}

function AutoForm({ dashboardId, auto, onClose }: { dashboardId: number; auto: { every: SnapshotPeriodKind | null; waitDays: number }; onClose: () => void }) {
  const router = useRouter();
  const [kind, setKind] = useState<string>(auto.every ?? "");
  const [wait, setWait] = useState(String(auto.waitDays));
  const [pending, run] = useTransition();
  const id = useId();
  return (
    <>
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">Each period&rsquo;s Snapshot is taken in your name as soon as all values are in (a Metric with a Workflow must be Locked), or the set number of days after it ends, whichever comes first. You get a message to write it up; it stays a draft until you show it.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor={`${id}-every`}>Take one</FieldLabel>
            <NativeSelect id={`${id}-every`} aria-label="Take one" value={kind} onChange={(e) => setKind(e.target.value)} className="w-full">
              <NativeSelectOption value="">Only by hand</NativeSelectOption>
              {KINDS.map((k) => <NativeSelectOption key={k.id} value={k.id}>Every {k.label.toLowerCase()}</NativeSelectOption>)}
            </NativeSelect>
          </Field>
          <Field data-disabled={!kind}>
            <FieldLabel htmlFor={`${id}-wait`}>Wait at most (days)</FieldLabel>
            <Input id={`${id}-wait`} aria-label="Wait at most, in days" type="number" min={0} max={60} value={wait} onChange={(e) => setWait(e.target.value)} disabled={!kind} />
          </Field>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={pending} onClick={() => run(async () => {
            try { unwrap(await setAutoSnapshots(dashboardId, kind || null, Number(wait))); toast.success(kind ? `A Snapshot of every ${every(kind as SnapshotPeriodKind)} is taken by itself` : "Snapshots are taken by hand only"); onClose(); router.refresh(); }
            catch (err) { toast.error("Not saved", { description: shown(err) }); }
          })}>Save</Button>
        </div>
      </div>
    </>
  );
}
