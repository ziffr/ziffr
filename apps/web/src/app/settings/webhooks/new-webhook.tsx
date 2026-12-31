"use client";
// Adding a Webhook on Connections → Going out → Webhooks (GLOSSARY: Webhook, Personal Webhook; specs 0034, 0037): the
// person says whom it is for, "The whole Workspace" (Owners and Admins) or "Only me" (where the Workspace allows
// personal Webhooks). Each choice uses the same form and core operation as before; this only picks. A secret is shown
// once, here, and never read back.
import { useState, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { SettingsSection } from "@/components/page-templates";
import { shown, unwrap } from "@/lib/action-error";
import { setPersonalWebhooksAllowed } from "@/app/personal-webhook-actions";
import { PersonalAddForm, type Pick } from "@/app/settings/your-webhooks/your-webhooks";
import { WorkspaceAddForm, type FilterOptions, type Run } from "./webhooks";

/** Why a choice is not open, or null when it is. */
export type NewWebhookProps = {
  workspaceWhyNot: string | null;
  onlyMeWhyNot: string | null;
  /** An Owner or Admin where personal Webhooks are off: the switch is offered beside the reason. */
  canAllow: boolean;
  metrics: Pick[];
  maxMetrics: number;
  /** What a Workspace Webhook can be narrowed to; only for those who may add one. */
  options?: FilterOptions;
};

type Whom = "workspace" | "me";

/** The "New Webhook" button and, once pressed, the choice and the form of the chosen kind. */
export function NewWebhook({ workspaceWhyNot, onlyMeWhyNot, canAllow, metrics, maxMetrics, options }: NewWebhookProps) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<Whom | null>(null);
  const [secret, setSecret] = useState<{ name: string; value: string; mine: boolean } | null>(null);
  const [pending, start] = useTransition();
  const run: Run = (f, ok) => start(async () => { try { await f(); if (ok) toast.success(ok); } catch (err) { toast.error("Not done", { description: shown(err) }); } });
  if (!open) return <Button type="button" variant="outline" className="self-start max-md:h-11" onClick={() => setOpen(true)}>New Webhook</Button>;
  // A choice that is closed is never the chosen one.
  const openChoices: Whom[] = [...(workspaceWhyNot ? [] : ["workspace" as const]), ...(onlyMeWhyNot ? [] : ["me" as const])];
  const chosen = picked && openChoices.includes(picked) ? picked : openChoices[0] ?? null;
  const choice = (value: Whom, label: string, what: string, whyNot: string | null) => (
    <label className="flex min-h-11 items-start gap-3 py-2 text-sm">
      <RadioGroupItem value={value} disabled={!!whyNot} className="mt-0.5" />
      <span><span className="block font-medium">{label}</span><span className="block text-muted-foreground">{whyNot ?? what}</span></span>
    </label>
  );
  const whom = (
    <FieldSet className="gap-0">
      <FieldLegend variant="label">Who it is for</FieldLegend>
      <RadioGroup value={chosen} onValueChange={(v) => setPicked(v as Whom)} className="gap-0">
        {choice("workspace", "The whole Workspace", "Hears what every Member may see; of other tasks only the outline, without the words.", workspaceWhyNot)}
        {choice("me", "Only me", "Hears what you may see, and acts as you.", onlyMeWhyNot)}
      </RadioGroup>
      {canAllow && <Button type="button" variant="outline" size="sm" className="self-start max-md:h-11" disabled={pending} onClick={() => run(async () => unwrap(await setPersonalWebhooksAllowed(true)), "People may add their own Webhooks")}>Allow people to add their own Webhooks</Button>}
    </FieldSet>
  );
  const made = (mine: boolean) => (s: { name: string; value: string }) => setSecret({ ...s, mine });
  return (
    <>
      {secret && (
        <Alert role="status">
          <AlertDescription className="space-y-2">
            <p>The secret of <strong>{secret.name}</strong>. Copy it now; it is not shown again. The receiver uses it to check each message&rsquo;s signature.</p>
            <Input readOnly value={secret.value} onFocus={(e) => e.target.select()} aria-label="Webhook secret" className="max-w-xl font-mono" />
            {secret.mine && <p>Its Webhook id, its log and a test button are in <Link href="/settings/your-webhooks" className="underline underline-offset-4">Your Webhooks</Link>.</p>}
            <Button size="sm" variant="outline" type="button" onClick={() => setSecret(null)}>I have copied it</Button>
          </AlertDescription>
        </Alert>
      )}
      {/* The forms are keyed by choice: what was typed for one is never sent as the other. */}
      {chosen === "workspace" ? <WorkspaceAddForm key="workspace" options={options} whom={whom} pending={pending} run={run} onSecret={made(false)} />
        : chosen === "me" ? <PersonalAddForm key="me" whom={whom} metrics={metrics} max={maxMetrics} pending={pending} run={run} onSecret={made(true)} />
        : <SettingsSection title="New Webhook">{whom}</SettingsSection>}
    </>
  );
}
