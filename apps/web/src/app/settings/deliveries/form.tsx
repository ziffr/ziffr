"use client";
// How Ziffr reaches you (spec 0006, ticket #95; GLOSSARY: Delivery Preference, Channel): one channel for everything or
// one for each kind, the notice for someone who stopped requests by email, and the monthly unused email. The core lets a
// person set only their own.
import { shown, unwrap } from "@/lib/action-error";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { NativeSelect } from "@/components/ui/native-select";
import { setPreference } from "@/app/connector-actions";
import { setEmailReminders, setUsageDigestOn } from "@/app/settings-actions";
import { PromptWays } from "@/app/connectors/prompt-ways";
import { CONNECTORS, type ConnectorId, type PreferenceKind } from "@ziffr/core/connectors/index";
import { WHATSAPP_COST_NOTICE } from "@ziffr/core/whatsapp-cost-notice";
import { everything, KINDS, teamDefaultLabel, type Pref } from "./channels";

const LABELS: Record<PreferenceKind, string> = { reminder: "Requests for numbers", question: "Questions", task: "Tasks", update: "Replies and updates" };
const failed = (err: unknown) => toast.error("Not saved", { description: shown(err) });

/** "Send everything to" and, folded away, the choice for each kind. `usable` are the channels connected for you; a way
 * already stored stays in its list even when it is not. */
export function SendChoices({ viewer, mine, team, usable }: { viewer: string; mine: Pref[]; team: Pref[]; usable: ConnectorId[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const one = everything(mine);
  const [open, setOpen] = useState(one === "mixed");
  const of = (list: Pref[], kind: PreferenceKind) => list.filter((p) => p.kind === kind).map((p) => p.connector as ConnectorId);
  const choices = (chosen: string | undefined) => [...usable, ...(chosen && chosen !== "mixed" && !usable.includes(chosen as ConnectorId) ? [chosen as ConnectorId] : [])];
  const options = (chosen: string | undefined) => choices(chosen).map((c) => <option key={c} value={c}>{CONNECTORS[c].label}{usable.includes(c) ? "" : " (not connected)"}</option>);
  // The cost note only where WhatsApp is what a kind goes by now: the own choice, else the team's.
  const byWhatsApp = KINDS.some((k) => (of(mine, k).length ? of(mine, k) : of(team, k)).includes("whatsapp"));
  const save = (changes: [PreferenceKind, ConnectorId | ConnectorId[] | null][]) => start(async () => {
    try {
      for (const [kind, value] of changes) unwrap(await setPreference(viewer, kind, value));
      toast.success("Saved");
    } catch (err) { failed(err); }
    router.refresh();
  });
  return (
    <div className="space-y-3">
      <Field>
        <FieldLabel htmlFor="send-all">Send everything to</FieldLabel>
        <NativeSelect id="send-all" className="w-full" disabled={pending} value={one}
          onChange={(e) => { const c = e.target.value as ConnectorId | ""; save(KINDS.map((k) => [k, c ? (k === "reminder" ? [c] : c) : null])); }}>
          <option value="">{teamDefaultLabel(team)}</option>
          {one === "mixed" && <option value="mixed" disabled>Different for each type</option>}
          {options(one)}
        </NativeSelect>
        <FieldDescription>Whoever asks can pick another way for one message.{byWhatsApp ? ` ${WHATSAPP_COST_NOTICE}` : ""}</FieldDescription>
      </Field>
      <details className="group" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 text-sm font-medium [&::-webkit-details-marker]:hidden"><ChevronRight aria-hidden className="size-4 group-open:rotate-90" />Choose by type instead</summary>
        <div className="grid gap-3 pt-1 sm:grid-cols-2">
          {KINDS.map((kind) => kind === "reminder" ? (
            <Field key={kind} className="sm:col-span-2">
              <FieldLabel>{LABELS[kind]}</FieldLabel>
              <PromptWays only={usable} offerTeams={false} offerWhatsApp={false} label={LABELS[kind]} list={of(mine, kind)} teamDefault={of(team, kind)} disabled={pending} onChange={(next) => save([[kind, next]])} />
              <FieldDescription>Up to three ways at once. The first answer counts, and reminders go by the first way only.</FieldDescription>
            </Field>
          ) : (
            <Field key={kind}>
              <FieldLabel htmlFor={`where-${kind}`}>{LABELS[kind]}</FieldLabel>
              <NativeSelect id={`where-${kind}`} className="w-full" disabled={pending} value={of(mine, kind)[0] ?? ""} onChange={(e) => save([[kind, (e.target.value || null) as ConnectorId | null]])}>
                <option value="">Team default ({CONNECTORS[of(team, kind)[0] ?? "email"].label})</option>
                {options(of(mine, kind)[0])}
              </NativeSelect>
            </Field>
          ))}
        </div>
      </details>
    </div>
  );
}

/** Shown only to someone who stopped requests for numbers by email, with the way back. `email` says whether Ziffr sends email. */
export function EmailStopped({ email }: { email: boolean }) {
  const [pending, start] = useTransition();
  const [back, setBack] = useState(false);
  if (back) return null;
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control)] border border-border bg-muted p-3 text-sm">
      <p className="min-w-0">You stopped requests for numbers by email.{email ? "" : " This Ziffr sends no email."}</p>
      <Button type="button" variant="outline" className="max-md:min-h-11" disabled={pending}
        onClick={() => start(async () => { try { unwrap(await setEmailReminders(true)); setBack(true); toast.success("You get them by email again"); } catch (err) { failed(err); } })}>Get them again</Button>
    </div>
  );
}

/** The monthly email to Owners about unused Metrics, dashboards and decks. */
export function UsageDigest({ on, email }: { on: boolean; email: boolean }) {
  const [pending, start] = useTransition();
  const [checked, setChecked] = useState(on);
  return (
    <label className="flex min-h-11 items-start gap-3 text-sm">
      <Checkbox className="mt-0.5" checked={checked} disabled={pending}
        onCheckedChange={(next) => start(async () => { try { unwrap(await setUsageDigestOn(next)); setChecked(next); toast.success(next ? "You get the monthly email again" : "Stopped"); } catch (err) { failed(err); } })} />
      <span>
        Unused items, once a month by email
        <span className="block text-muted-foreground">Names metrics, dashboards and decks nobody opens. Owners only. It applies to every workspace of yours.{email ? "" : " This Ziffr sends no email."}</span>
      </span>
    </label>
  );
}
