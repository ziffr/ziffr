"use client";
// "Get today's numbers" (GLOSSARY: Update Request; spec 0149), inside the status panel and the Metric quick look: how
// an open request stands, then a preview of who is asked before anything is sent. The core decides everything shown.
import { useEffect, useState } from "react";
import type { UpdatePlan, UpdateProgress, UpdateRow } from "@ziffr/core/update-requests";
import { cancelUpdate, previewUpdate, sendUpdate, updateRequestState } from "@/app/update-request-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { isActionError } from "@/lib/action-error";

type Of = { dashboardId?: number; slug?: string };

function Group({ title, rows, skip, onSkip }: { title: string; rows: UpdateRow[]; skip?: number[]; onSkip?: (id: number, off: boolean) => void }) {
  if (!rows.length) return null;
  return (
    <div>
      <h3 className="text-sm font-medium">{title} ({rows.length})</h3>
      <ul>
        {rows.map((r) => (
          <li key={r.metricId}>
            <label className="flex min-h-11 items-center gap-2 text-sm">
              {onSkip && <NativeCheckbox className="size-5" checked={!skip!.includes(r.metricId)} onChange={(e) => onSkip(r.metricId, !e.target.checked)} />}
              <span className="min-w-0 [overflow-wrap:anywhere]">{r.name} <span className="text-muted-foreground">{r.detail}</span></span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The button, the preview and the progress. Draws nothing for a person who may not send a request. */
export function UpdateRequest({ of, label }: { of: Of; label: string }) {
  const { dashboardId, slug } = of;
  const [state, setState] = useState<{ may: boolean; open: UpdateProgress[] } | null>(null);
  const [plan, setPlan] = useState<UpdatePlan | null>(null);
  const [days, setDays] = useState(1);
  const [skip, setSkip] = useState<number[]>([]);
  const [note, setNote] = useState("");
  const [words, setWords] = useState("");
  const [busy, setBusy] = useState(false);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let live = true;
    updateRequestState({ dashboardId, slug }).then(async (r) => {
      if (!live || isActionError(r)) return;
      setState(r);
      // A proposal by a program links here with ?ask=today: open the preview, never send.
      if (!r.may || new URLSearchParams(window.location.search).get("ask") !== "today") return;
      const p = await previewUpdate({ dashboardId, slug }, 1);
      if (live && !isActionError(p)) setPlan(p);
    }).catch(() => {});
    return () => { live = false; };
  }, [dashboardId, slug, tries]);
  if (!state?.may) return null;

  const run = async <T,>(call: () => Promise<T>, done: (r: Exclude<T, { error: string }>) => void) => {
    setBusy(true);
    setWords("");
    try {
      const r = await call();
      if (isActionError(r)) setWords(r.error);
      else done(r as Exclude<T, { error: string }>);
    } catch {
      setWords("That did not work. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  };
  const look = (n: number) => { setDays(n); void run(() => previewUpdate(of, n), (p) => setPlan(p)); };
  // A Metric that only a Feed sends is sent for like the others, so it counts too.
  const asking = plan ? [...plan.ask, ...plan.feed].filter((r) => !skip.includes(r.metricId)).length : 0;
  const onSkip = (id: number, off: boolean) => setSkip((s) => (off ? [...s, id] : s.filter((x) => x !== id)));

  return (
    <section aria-label={label} className="mb-3 flex flex-col gap-2 border-b border-border pb-3">
      {state.open.map((p) => (
        <div key={p.id} className="text-sm">
          <p className="font-medium">{p.in} of {p.total} in</p>
          <ul className="space-y-1 text-muted-foreground [overflow-wrap:anywhere]">{p.waiting.map((w) => <li key={w.name}>{w.name}: no answer yet{w.asked ? ` from ${w.asked}` : ""}</li>)}</ul>
          {p.mine && <Button type="button" variant="ghost" className="min-h-11 px-0" disabled={busy} onClick={() => void run(() => cancelUpdate(p.id), () => setTries((n) => n + 1))}>Cancel the request</Button>}
        </div>
      ))}
      {!plan && <Button type="button" variant="outline" className="min-h-11 self-start" disabled={busy} onClick={() => look(days)}>{label}</Button>}
      {plan && (
        <>
          <label className="flex items-center gap-2 text-sm">Count a number as fresh for
            <NativeSelect className="[&>select]:h-11 [&>select]:md:text-base" value={days} onChange={(e) => look(Number(e.target.value))}>
              {[1, 2, 3, 7].map((n) => <NativeSelectOption key={n} value={n}>{n === 1 ? "today" : `${n} days`}</NativeSelectOption>)}
            </NativeSelect>
          </label>
          <Group title="Will be asked" rows={plan.ask} skip={skip} onSkip={onSkip} />
          <Group title="Its Feed will be run" rows={plan.feed} skip={skip} onSkip={onSkip} />
          <Group title="Already in" rows={plan.fresh} />
          <Group title="Worked out from others" rows={plan.derived} />
          <Group title="Cannot be asked" rows={plan.cannot} />
          {plan.ask.length > 0 && <Input aria-label="Note for the people asked" placeholder="Add a short note (optional)" maxLength={200} className="h-11 text-base" value={note} onChange={(e) => setNote(e.target.value)} />}
          <div className="flex gap-2">
            {asking > 0 && <Button type="button" className="min-h-11" disabled={busy} onClick={() => void run(() => sendUpdate(of, { freshDays: days, skip, note }), () => { setPlan(null); setNote(""); setSkip([]); setTries((n) => n + 1); })}>Ask for {asking}</Button>}
            <Button type="button" variant="ghost" className="min-h-11" onClick={() => setPlan(null)}>Close</Button>
          </div>
        </>
      )}
      {words && <p role="alert" className="text-sm">{words}</p>}
    </section>
  );
}

/** The same on the Metric page, only where a program's proposal links (`?ask=today`). */
export function ProposedUpdate({ ask, slug }: { ask?: string; slug: string }) {
  return ask === "today" ? <UpdateRequest of={{ slug }} label="Get today's number" /> : null;
}
