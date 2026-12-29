"use client";
// Alerts in the app (GLOSSARY: Alert, Delivery Preference, Due Date; spec 0032, ticket #375): the form that makes or
// changes one, and the person's own Alerts with their state, pause, edit and delete. Used on a Metric's page ("Alert
// me…") and in Your settings. The core checks everything again; this only says in words what it will accept.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Bell, Pause, Pencil, Play, Trash2 } from "lucide-react";
import { shown, unwrap } from "@/lib/action-error";
import { createAlert, deleteAlert, updateAlert } from "@/app/alert-actions";
import { conditionWords, DELIVERY_WORDS, standing } from "@/lib/alert-words";
import { ALERT_SHARE_MAX, ALERT_SHARE_MIN, type AlertCondition, type AlertKind } from "@ziffr/core/alert-rules";
import type { AlertChoices, AlertDelivery, MyAlert } from "@ziffr/core/alerts";
import { Button, buttonVariants } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { usePanel } from "@/lib/panel-param";

/** One of the person's own Personal Webhooks an Alert may also send to, and whether it hears `alert.fired`. */
export type WebhookChoice = { id: string; name: string; hearsAlerts: boolean };

/** A tick with its words: one row, 44 px high where it is touched. */
const TICK = "flex items-start gap-2 text-sm max-md:min-h-11 pointer-coarse:min-h-11";
const KIND_LABEL: Record<AlertKind, string> = {
  share_of_target: "Reaches a share of its target",
  at_or_above: "Reaches a value (at or above)",
  below: "Falls below a value",
  changed_more: "Changes more than a share against the period before",
  missing_after_due: "Has no value the day after its Due Date",
};
const KINDS = Object.keys(KIND_LABEL) as AlertKind[];

/** The number a condition holds, as text for the field. */
const numberOf = (c: AlertCondition | undefined): string => (!c ? "" : c.kind === "at_or_above" || c.kind === "below" ? c.value : c.kind === "share_of_target" || c.kind === "changed_more" ? c.share : "");

/** The form for one Alert: its condition, way of delivery and the option. Makes it, or changes `initial`. */
function AlertForm({ metricId, initial, choices, offerTeams = choices?.offerTeams, deliveries = choices?.deliveries, webhooks, onDone }: { metricId: number; initial?: MyAlert; choices?: AlertChoices; offerTeams?: boolean; /** The ways this person can be reached on here (their own list). */ deliveries?: AlertDelivery[]; webhooks: WebhookChoice[]; onDone: () => void }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const unavailable = choices?.unavailable ?? {};
  // An offered Metric brings only final values, so its Alert has no option for values not approved yet.
  const offered = initial?.offered === true;
  const first = KINDS.find((k) => !unavailable[k]) ?? "at_or_above";
  const [kind, setKind] = useState<AlertKind>(initial?.condition.kind ?? first);
  const [num, setNum] = useState(numberOf(initial?.condition));
  const [delivery, setDelivery] = useState<AlertDelivery>(initial?.delivery ?? "usual");
  const [include, setInclude] = useState(initial?.includeUnapproved ?? false);
  const [hooks, setHooks] = useState<string[]>(initial?.webhookIds ?? []);
  const isShare = kind === "share_of_target" || kind === "changed_more";
  const condition = (): AlertCondition => (kind === "missing_after_due" ? { kind } : kind === "at_or_above" || kind === "below" ? { kind, value: num.trim() } : { kind, share: num.trim() });
  // A Webhook cannot hear an Alert on a missing value, which has no value to send.
  const sent = kind === "missing_after_due" ? [] : hooks;
  const save = () => start(async () => {
    try {
      unwrap(initial ? await updateAlert(initial.id, { condition: condition(), delivery, ...(offered ? {} : { includeUnapproved: include }), webhookIds: sent }) : await createAlert({ metricId, condition: condition(), delivery, includeUnapproved: include, webhookIds: sent }));
      toast.success(initial ? "Alert changed" : "Alert set", { description: "You will be told once each time it becomes true." });
      router.refresh();
      onDone();
    } catch (e) { toast.error("Not saved", { description: shown(e) }); }
  });
  return (
    <form onSubmit={(e) => { e.preventDefault(); save(); }}>
      <FieldGroup className="gap-3">
        <Field className="gap-1">
          <FieldLabel htmlFor="alert-kind">Tell me when this Metric</FieldLabel>
          <NativeSelect id="alert-kind" className="w-full" value={kind} onChange={(e) => setKind(e.target.value as AlertKind)}>
            {KINDS.map((k) => <NativeSelectOption key={k} value={k} disabled={Boolean(unavailable[k])}>{KIND_LABEL[k]}</NativeSelectOption>)}
          </NativeSelect>
          {KINDS.filter((k) => unavailable[k]).map((k) => <FieldDescription key={k} className="text-xs">{unavailable[k]}</FieldDescription>)}
        </Field>
        {kind !== "missing_after_due" && (
          <Field className="gap-1">
            <FieldLabel htmlFor="alert-number">{isShare ? `Share, in % (${ALERT_SHARE_MIN} to ${ALERT_SHARE_MAX})` : "Value"}</FieldLabel>
            <Input id="alert-number" inputMode="decimal" value={num} onChange={(e) => setNum(e.target.value)} placeholder={isShare ? "80" : "10000"} className="w-40!" required />
          </Field>
        )}
        <Field className="gap-1">
          <FieldLabel htmlFor="alert-delivery">Tell me by</FieldLabel>
          <NativeSelect id="alert-delivery" className="w-full" value={delivery} onChange={(e) => setDelivery(e.target.value as AlertDelivery)}>
            {(Object.keys(DELIVERY_WORDS) as AlertDelivery[]).filter((d) => deliveries ? deliveries.includes(d) || initial?.delivery === d : d !== "teams" || offerTeams || initial?.delivery === d).map((d) => <NativeSelectOption key={d} value={d}>{DELIVERY_WORDS[d]}{deliveries && !deliveries.includes(d) ? " (not connected)" : ""}</NativeSelectOption>)}
          </NativeSelect>
          {deliveries && initial && !deliveries.includes(initial.delivery) && <FieldDescription className="text-xs">You are no longer connected to {DELIVERY_WORDS[initial.delivery]} here, so this Alert cannot reach you there. Connect it under Your channels, or pick another way.</FieldDescription>}
          <FieldDescription className="text-xs">&ldquo;My usual way&rdquo; follows your Delivery Preference.</FieldDescription>
        </Field>
        {!offered && kind !== "missing_after_due" && (
          <label className={TICK}>
            <Checkbox checked={include} onCheckedChange={(v) => setInclude(v === true)} className="mt-0.5" />
            <span>Include values not approved yet<span className="block text-xs text-muted-foreground">Off: you hear only about values that are published or approved.</span></span>
          </label>
        )}
        {kind !== "missing_after_due" && webhooks.length > 0 && (
          <FieldSet className="gap-1">
            <FieldLegend variant="label" className="mb-1">Also send to</FieldLegend>
            {webhooks.map((w) => (
              <label key={w.id} className={TICK}>
                <Checkbox checked={hooks.includes(w.id)} disabled={!w.hearsAlerts && !hooks.includes(w.id)} onCheckedChange={(v) => setHooks(v === true ? [...hooks, w.id] : hooks.filter((h) => h !== w.id))} className="mt-0.5" />
                <span>{w.name}{!w.hearsAlerts && <span className="block text-xs text-muted-foreground">This Webhook does not listen for Alerts yet.</span>}</span>
              </label>
            ))}
            <FieldDescription className="text-xs">One of your own Personal Webhooks. It still tells you the usual way, and the Webhook gets the same moment as a message with the Metric, period, value and target.</FieldDescription>
          </FieldSet>
        )}
        <FieldDescription className="text-xs">The Metric Owner and Workspace Owners who see the Metric can see that you have an Alert on it, not its condition.</FieldDescription>
        <Button type="submit" disabled={pending} className="w-fit">{pending ? "Saving…" : initial ? "Save the Alert" : "Set the Alert"}</Button>
      </FieldGroup>
    </form>
  );
}

/** The person's Alerts, each with its state, why it is paused, and Pause or Resume, Edit and Delete. With `showMetric`
 * (Your settings) each names its Metric. */
export function AlertRows({ alerts, showMetric, choices, offerTeams, deliveries, webhooks = [] }: { alerts: MyAlert[]; showMetric?: boolean; choices?: AlertChoices; /** The ways this person can be reached on here, where no `choices` say so. */ deliveries?: AlertDelivery[]; /** Whether the server offers Teams, where no `choices` say so. */ offerTeams?: boolean; webhooks?: WebhookChoice[] }) {
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState<number | null>(null);
  const router = useRouter();
  const run = (f: () => Promise<unknown>, ok: string) => start(async () => { try { unwrap(await f()); toast.success(ok); router.refresh(); } catch (e) { toast.error("Not done", { description: shown(e) }); } });
  return (
    <ul className="divide-y divide-border rounded-[var(--radius-card)] border border-border text-sm">
      {alerts.map((a) => (
        <li key={a.id} className="space-y-2 px-3 py-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <div className="min-w-0 flex-1">
              <p className="font-medium break-words">{showMetric ? <>{a.metric.name}: {conditionWords(a.condition).toLowerCase()}</> : conditionWords(a.condition)}</p>
              <p className="text-xs text-muted-foreground">By {DELIVERY_WORDS[a.delivery]}{a.includeUnapproved ? ", values not approved yet included" : ""}. {standing(a)}.{a.offered && " Watching an offered Metric."}{a.webhookIds.length > 0 && ` Also sent to ${a.webhookIds.map((id) => webhooks.find((w) => w.id === id)?.name ?? "a Webhook").join(", ")}.`}</p>
            </div>
            <div className="flex gap-1">
              {/* An Alert whose Offer ended stays stopped: nothing resumes or changes it. */}
              {a.paused !== "offer_ended" && <Button variant="ghost" size="icon-sm" className="text-muted-foreground" disabled={pending} aria-label={a.pausedByPerson ? "Resume the Alert" : "Pause the Alert"} onClick={() => run(() => updateAlert(a.id, { paused: !a.pausedByPerson }), a.pausedByPerson ? "Alert resumed" : "Alert paused")}>
                {a.pausedByPerson ? <Play aria-hidden /> : <Pause aria-hidden />}
              </Button>}
              {a.paused !== "offer_ended" && <Button variant="ghost" size="icon-sm" className="text-muted-foreground" disabled={pending} aria-label="Edit the Alert" aria-expanded={editing === a.id} onClick={() => setEditing(editing === a.id ? null : a.id)}><Pencil aria-hidden /></Button>}
              <Button variant="ghost" size="icon-sm" className="text-muted-foreground" disabled={pending} aria-label="Delete the Alert" onClick={() => run(() => deleteAlert(a.id), "Alert deleted")}><Trash2 aria-hidden /></Button>
            </div>
          </div>
          {editing === a.id && <div className="border-t border-border pt-3"><AlertForm metricId={a.metric.id} initial={a} choices={choices} offerTeams={offerTeams} deliveries={deliveries} webhooks={webhooks} onDone={() => setEditing(null)} /></div>}
        </li>
      ))}
    </ul>
  );
}

/** "Alert me…" on a Metric's page: a slide-over (`?panel=alert` is its direct URL) with the person's Alerts on this Metric, how near the limits they are,
 * and the form for another. Not shown in the demo, which is read-only. */
export function AlertMe({ metric, mine, choices, webhooks, controlled }: { metric: { id: number; name: string }; mine: MyAlert[]; choices: AlertChoices; webhooks: WebhookChoice[]; /** The page's ⋯ menu opens it: no button of its own. */ controlled?: boolean }) {
  const [open, setOpen] = usePanel("alert");
  const { held } = choices;
  const full = held.person >= held.perPerson || held.metric >= held.perMetric;
  const trigger = <><Bell aria-hidden /> Alert me…{mine.length > 0 && <span className="fig text-muted-foreground">{mine.length}</span>}</>;
  const body = (
    <>
      <p className="text-sm text-muted-foreground">Ziffr tells you once when this Metric&rsquo;s latest value meets the condition, and again only after it has been false in between. Only you are told, and only while you can see the Metric.</p>
      {mine.length > 0 && <AlertRows alerts={mine} choices={choices} webhooks={webhooks} />}
      <p className="text-xs text-muted-foreground" aria-live="polite">You hold {held.metric} of {held.perMetric} Alerts on this Metric and {held.person} of {held.perPerson} in this Workspace.</p>
      {choices.archived ? <p className="text-sm">This Metric is archived. Bring it back to set an Alert on it.</p> : full ? <p className="text-sm">You have reached a limit. Delete an Alert to make another.</p> : <AlertForm metricId={metric.id} choices={choices} webhooks={webhooks} onDone={() => setOpen(false)} />}
    </>
  );
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      {!controlled && <SheetTrigger className={buttonVariants({ variant: "outline" })}>{trigger}</SheetTrigger>}
      <SheetContent short>
        <SheetHeader><SheetTitle>Alert me about {metric.name}</SheetTitle></SheetHeader>
        <div className="flex flex-col gap-3 overflow-y-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{body}</div>
      </SheetContent>
    </Sheet>
  );
}
