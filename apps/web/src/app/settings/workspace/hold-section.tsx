"use client";

// Hold what goes out, testers and made-up numbers (spec 0136; GLOSSARY: Held Sending, Tester, Made-up Value), for an Owner.
import { useState, useTransition } from "react";
import { toast } from "sonner";
import type { HoldSettings } from "@ziffr/core/held-sending-settings";
import { SettingsSection } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { shown, unwrap } from "@/lib/action-error";
import { fillMadeUpValues, removeMadeUpValues, setHoldWhatGoesOut, setTesters, whatWouldBeSent } from "@/app/settings-actions";

/** A list of choices, each a row of at least 44 px. */
function Choices({ items, picked, onChange }: { items: { id: string; label: string }[]; picked: string[]; onChange: (next: string[]) => void }) {
  return (
    <ul className="max-h-64 overflow-y-auto">
      {items.map((i) => (
        <li key={i.id}>
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <Checkbox checked={picked.includes(i.id)} onCheckedChange={(v) => onChange(v === true ? [...picked, i.id] : picked.filter((p) => p !== i.id))} />
            <span className="min-w-0 break-words">{i.label}</span>
          </label>
        </li>
      ))}
    </ul>
  );
}

/** The hold, its testers and the made-up numbers. `allowed` is the plan's Promotion: without it the hold can only be turned off. */
export function HoldSection({ settings, allowed, metrics }: { settings: HoldSettings; allowed: boolean; metrics: { id: number; name: string }[] }) {
  const [testers, setPicked] = useState(settings.testers);
  const [chosen, setChosen] = useState<string[]>([]);
  const [sending, setSending] = useState<string[] | null>(null);
  const [pending, start] = useTransition();
  const run = (work: () => Promise<void>) => start(async () => {
    try {
      await work();
    } catch (e) {
      toast.error(shown(e));
    }
  });
  const madeUp = new Map(settings.madeUp.map((m) => [m.metricId, m.values]));
  // The Metrics that can be filled, and every one that holds made-up values.
  const listed = [...new Map([...settings.madeUp.map((m) => [m.metricId, { id: m.metricId, name: m.name }] as const), ...metrics.map((m) => [m.id, m] as const)]).values()].sort((a, b) => a.name.localeCompare(b.name));
  const ids = chosen.map(Number);
  const button = "max-md:min-h-11";
  return (
    <SettingsSection
      title="Hold what goes out"
      description="While this is on, only your testers receive messages. Webhooks, Release Lists, chat messages, View Links and shares outside the Workspace are kept back."
    >
      {!settings.on ? (
        !allowed ? (
          <p className="text-sm text-muted-foreground">Holding what goes out is part of the Business plan.</p>
        ) : (
          <>
            <p className="text-sm">It is off.{settings.suggested && " We suggest turning it on while you build or test."}</p>
            <Button className={`${button} self-start`} disabled={pending} onClick={() => run(async () => { unwrap(await setHoldWhatGoesOut(true)); toast.success("What goes out is now held."); })}>Turn on</Button>
          </>
        )
      ) : (
        <>
          <p className="text-sm font-medium">It is on. Nothing held is sent later.</p>
          <Button variant="outline" className={`${button} self-start`} disabled={pending} onClick={() => run(async () => { setSending(unwrap(await whatWouldBeSent())); })}>Turn off</Button>
          <h3 className="text-sm font-semibold">Testers</h3>
          <p className="text-sm text-muted-foreground">These Members still receive messages.</p>
          <Choices items={settings.members.map((m) => ({ id: m.id, label: m.name }))} picked={testers} onChange={setPicked} />
          <Button className={`${button} self-start`} disabled={pending} onClick={() => run(async () => { unwrap(await setTesters(testers)); toast.success("Testers saved."); })}>Save testers</Button>
        </>
      )}
      {/* Whatever the plan or the hold: what was made up can always be taken out again. */}
      {(listed.length > 0 || settings.madeUpUnseen > 0) && (
        <>
          <h3 className="text-sm font-semibold">Made-up numbers</h3>
          <p className="text-sm text-muted-foreground">{settings.on && allowed ? "Fill the past periods that have no value with made-up ones, to try things out. They are marked as made up." : "These Metrics hold made-up values. Remove the ones that should not stay."}</p>
          <Choices items={listed.map((m) => ({ id: String(m.id), label: madeUp.has(m.id) ? `${m.name} (${madeUp.get(m.id)} made up)` : m.name }))} picked={chosen} onChange={setChosen} />
          <div className="flex flex-wrap gap-2">
            {settings.on && allowed && <Button className={button} disabled={pending || !chosen.length} onClick={() => run(async () => { const n = unwrap(await fillMadeUpValues(ids)); toast.success(`${n} made-up values added.`); setChosen([]); })}>Fill with made-up numbers</Button>}
            <Button variant="outline" className={button} disabled={pending || !ids.some((id) => madeUp.has(id))} onClick={() => run(async () => { const n = unwrap(await removeMadeUpValues(ids)); toast.success(`${n} made-up values removed.`); setChosen([]); })}>Remove made-up numbers</Button>
            {settings.madeUpUnseen > 0 && <Button variant="outline" className={button} disabled={pending} onClick={() => run(async () => { const n = unwrap(await removeMadeUpValues()); toast.success(`${n} made-up values removed.`); setChosen([]); })}>Remove all made-up numbers</Button>}
          </div>
          {settings.madeUpUnseen > 0 && <p className="text-sm text-muted-foreground">{settings.madeUpUnseen} made-up values are in Metrics you cannot see.</p>}
        </>
      )}
      <Dialog open={sending !== null} onOpenChange={(open) => { if (!open) setSending(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Turn off Hold what goes out?</DialogTitle>
            <DialogDescription>This would now be sent or opened again. Nothing that was held is sent.</DialogDescription>
          </DialogHeader>
          <ul className="list-disc pl-5 text-sm">{sending?.map((line) => <li key={line}>{line}</li>)}</ul>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" className={button} onClick={() => setSending(null)}>Keep holding</Button>
            <Button className={button} disabled={pending} onClick={() => run(async () => { unwrap(await setHoldWhatGoesOut(false, true)); setSending(null); toast.success("Sending is on again."); })}>Turn off</Button>
          </div>
        </DialogContent>
      </Dialog>
    </SettingsSection>
  );
}
