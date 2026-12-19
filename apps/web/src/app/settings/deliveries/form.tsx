"use client";
// How Ziffr reaches you (spec 0006, ticket #95; GLOSSARY: Delivery Preference, Channel): one channel for everything or
// one for each kind. A person's choice applies in all their Workspaces; one Workspace may differ (an override). The core
// lets a person set only their own.
import { shown, unwrap } from "@/lib/action-error";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronRight } from "lucide-react";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { NativeSelect } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { setPreference } from "@/app/connector-actions";
import { PromptWays } from "@/app/connectors/prompt-ways";
import { CONNECTORS, type ConnectorId, type PreferenceKind } from "@ziffr/core/connectors/index";
import { WHATSAPP_COST_NOTICE } from "@ziffr/core/whatsapp-cost-notice";
import { everything, KINDS, notConnectedHere, teamDefaultLabel, type Pref } from "./channels";

const LABELS: Record<PreferenceKind, string> = { reminder: "Requests for numbers", question: "Questions", task: "Tasks", update: "Replies and updates" };
const failed = (err: unknown) => toast.error("Not saved", { description: shown(err) });
const of = (list: Pref[], kind: PreferenceKind) => list.filter((p) => p.kind === kind).map((p) => p.connector as ConnectorId);

type Change = [PreferenceKind, ConnectorId | ConnectorId[] | null];

/** "Send everything to" and, folded away, the choice for each kind: saved for every Workspace. Below, a folded section for
 * this Workspace only. `usable` are the channels connected for you here; a way already stored stays in its list even when it
 * is not. */
export function SendChoices({ viewer, account, mine, team, usable, workspaceName, differs = true }: { viewer: string; /** Chosen for every Workspace. */ account: Pref[]; /** Different in this Workspace only. */ mine: Pref[]; team: Pref[]; usable: ConnectorId[]; workspaceName: string; /** False in the demo, whose people are made up: there is only the one choice. */ differs?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const one = everything(account);
  const [open, setOpen] = useState(one === "mixed");
  const choices = (chosen: string | undefined) => [...usable, ...(chosen && chosen !== "mixed" && !usable.includes(chosen as ConnectorId) ? [chosen as ConnectorId] : [])];
  const options = (chosen: string | undefined) => choices(chosen).map((c) => <option key={c} value={c}>{CONNECTORS[c].label}{usable.includes(c) ? "" : " (not connected here)"}</option>);
  // The cost note only where WhatsApp is what a kind goes by now: the override here, else the usual choice, else the team's.
  const byWhatsApp = KINDS.some((k) => [of(mine, k), of(account, k), of(team, k)].find((l) => l.length)?.includes("whatsapp"));
  const save = (scope: "workspace" | "account", changes: Change[]) => start(async () => {
    try {
      for (const [kind, value] of changes) unwrap(await setPreference(viewer, kind, value, scope));
      toast.success("Saved");
    } catch (err) { failed(err); }
    router.refresh();
  });
  const everyKind = (c: ConnectorId | ""): Change[] => KINDS.map((k) => [k, c ? (k === "reminder" ? [c] : c) : null]);
  const missing = notConnectedHere(account, usable, workspaceName, team.length > 0);
  return (
    <div className="space-y-3">
      <Field>
        <FieldLabel htmlFor="send-all">Send everything to</FieldLabel>
        <NativeSelect id="send-all" className="w-full" disabled={pending} value={one}
          onChange={(e) => save("account", everyKind(e.target.value as ConnectorId | ""))}>
          <option value="">{teamDefaultLabel(team)}</option>
          {one === "mixed" && <option value="mixed" disabled>Different for each type</option>}
          {options(one)}
        </NativeSelect>
        <FieldDescription>Whoever asks can pick another way for one message.{byWhatsApp ? ` ${WHATSAPP_COST_NOTICE}` : ""}</FieldDescription>
        {missing && <FieldDescription>{missing}</FieldDescription>}
      </Field>
      <details className="group" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 text-sm font-medium [&::-webkit-details-marker]:hidden"><ChevronRight aria-hidden className="size-4 group-open:rotate-90" />Choose by type instead</summary>
        <PerKind scope="account" mine={account} fallback={team} fallbackName="Team default" usable={usable} options={options} disabled={pending} save={(c) => save("account", c)} />
      </details>
      {differs && <OverrideHere mine={mine} account={account} team={team} usable={usable} options={options} disabled={pending} workspaceName={workspaceName} save={(c) => save("workspace", c)} />}
    </div>
  );
}

/** "Different in <Workspace>": the choice for one Workspace only; empty means the usual choice applies there. */
function OverrideHere({ mine, account, team, usable, options, disabled, workspaceName, save }: { mine: Pref[]; account: Pref[]; team: Pref[]; usable: ConnectorId[]; options: (chosen: string | undefined) => React.ReactNode; disabled: boolean; workspaceName: string; save: (c: Change[]) => void }) {
  const [open, setOpen] = useState(mine.length > 0);
  return (
    <details className="group" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 text-sm font-medium [&::-webkit-details-marker]:hidden"><ChevronRight aria-hidden className="size-4 group-open:rotate-90" /><span className="min-w-0 [overflow-wrap:anywhere]">Different in {workspaceName}</span></summary>
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">{mine.length ? `In ${workspaceName} only, what you choose here is used instead of your usual choice.` : `Leave it as it is to use your usual choice in ${workspaceName}.`}</p>
        <PerKind scope="workspace" mine={mine} fallback={account.length ? account : team} fallbackName={account.length ? "My usual choice" : "Team default"} usable={usable} options={options} disabled={disabled} save={save} />
        {mine.length > 0 && <Button type="button" variant="outline" className="max-md:min-h-11" disabled={disabled} onClick={() => save(KINDS.map((k) => [k, null]))}>Use my usual choice here</Button>}
      </div>
    </details>
  );
}

/** One field per kind of message. An empty field follows `fallback` (named `fallbackName`). */
function PerKind({ scope, mine, fallback, fallbackName, usable, options, disabled, save }: { scope: "workspace" | "account"; mine: Pref[]; fallback: Pref[]; fallbackName: string; usable: ConnectorId[]; options: (chosen: string | undefined) => React.ReactNode; disabled: boolean; save: (c: Change[]) => void }) {
  return (
    <div className="grid gap-3 pt-1 sm:grid-cols-2">
      {KINDS.map((kind) => kind === "reminder" ? (
        <Field key={kind} className="sm:col-span-2">
          <FieldLabel>{LABELS[kind]}</FieldLabel>
          <PromptWays only={usable} offerTeams={false} offerWhatsApp={false} label={`${LABELS[kind]}${scope === "workspace" ? " in this Workspace" : ""}`} list={of(mine, kind)} teamDefault={of(fallback, kind)} inheritFrom={fallbackName} disabled={disabled} onChange={(next) => save([[kind, next]])} />
          <FieldDescription>Up to three ways at once. The first answer counts, and reminders go by the first way only.</FieldDescription>
        </Field>
      ) : (
        <Field key={kind}>
          <FieldLabel htmlFor={`where-${scope}-${kind}`}>{LABELS[kind]}</FieldLabel>
          <NativeSelect id={`where-${scope}-${kind}`} className="w-full" disabled={disabled} value={of(mine, kind)[0] ?? ""} onChange={(e) => save([[kind, (e.target.value || null) as ConnectorId | null]])}>
            <option value="">{fallbackName} ({CONNECTORS[of(fallback, kind)[0] ?? "email"].label})</option>
            {options(of(mine, kind)[0])}
          </NativeSelect>
        </Field>
      ))}
    </div>
  );
}
