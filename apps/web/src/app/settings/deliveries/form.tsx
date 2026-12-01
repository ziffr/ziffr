"use client";
// Your Delivery Preferences, email and Away dates (spec 0006, ticket #95). The core lets a person set only their own.
import { shown, unwrap } from "@/lib/action-error";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { setPreference } from "@/app/connector-actions";
import { setEmailReminders, setUsageDigestOn } from "@/app/settings-actions";
import { AwayDates } from "@/app/team/screen";
import { PromptWays } from "@/app/connectors/prompt-ways";
import { CONNECTORS, CONNECTOR_IDS, type ConnectorId, type PreferenceKind } from "@ziffr/core/connectors/index";

const KINDS: { id: PreferenceKind; label: string }[] = [
  { id: "question", label: "Questions" },
  { id: "task", label: "Tasks" },
  { id: "reminder", label: "Prompts and reminders" },
  { id: "update", label: "Replies and updates" },
];

type Pref = { kind: string; connector: string };

/** Your own Delivery Preferences, the switch for email, and your Away dates. `email` says whether Ziffr sends email. */
export function DeliveriesForm({ viewer, mine, team, optedOut, away, email, usageDigest, offerTeams }: { viewer: string; mine: Pref[]; team: Pref[]; optedOut: boolean; away: { starts: string; ends: string } | null; email: boolean; usageDigest: { on: boolean } | null; offerTeams: boolean }) {
  const [pending, start] = useTransition();
  const [stopped, setStopped] = useState(optedOut);
  const [digestOn, setDigestOn] = useState(usageDigest?.on ?? false);
  const teamFor = (k: PreferenceKind) => (team.find((p) => p.kind === k)?.connector ?? "email") as ConnectorId;
  return (
    <div className="max-w-xl space-y-8">
      <section aria-labelledby="where-heading" className="space-y-3">
        <div>
          <h2 id="where-heading" className="font-medium">Where you get what</h2>
          <p className="text-sm text-muted-foreground">The team default covers what you leave open. Whoever asks can pick another way for one message.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {KINDS.map((k) => k.id === "reminder" ? (
            <div key={k.id} className="block text-sm font-medium">
              {k.label}
              <div className="mt-1">
                <PromptWays
                  offerTeams={offerTeams} label={k.label} list={mine.filter((p) => p.kind === k.id).map((p) => p.connector as ConnectorId)} teamDefault={team.some((p) => p.kind === k.id) ? team.filter((p) => p.kind === k.id).map((p) => p.connector as ConnectorId) : []} disabled={pending}
                  onChange={(next) => start(async () => { try { unwrap(await setPreference(viewer, k.id, next)); toast.success("Saved"); } catch (err) { toast.error("Not saved", { description: shown(err) }); } })}
                />
              </div>
            </div>
          ) : (
            <label key={k.id} className="block text-sm font-medium">
              {k.label}
              <select
                defaultValue={mine.find((p) => p.kind === k.id)?.connector ?? ""}
                disabled={pending}
                onChange={(e) => start(async () => { try { unwrap(await setPreference(viewer, k.id, (e.target.value || null) as ConnectorId | null)); toast.success("Saved"); } catch (err) { toast.error("Not saved", { description: shown(err) }); } })}
                className="mt-1 block h-9 w-full rounded-[var(--radius-control)] border border-input bg-card px-2 font-normal"
              >
                <option value="">Team default ({CONNECTORS[teamFor(k.id)].label})</option>
                {CONNECTOR_IDS.filter((c) => c !== "teams" || offerTeams || mine.some((p) => p.kind === k.id && p.connector === c)).map((c) => <option key={c} value={c}>{CONNECTORS[c].label}</option>)}
              </select>
            </label>
          ))}
        </div>
        <p className="text-sm text-muted-foreground">A Prompt can go by up to three ways at once. The first answer counts; the other messages say where it was answered, and reminders go by the first way only.</p>
      </section>

      <section aria-labelledby="email-heading" className="space-y-2 border-t border-border pt-6">
        <h2 id="email-heading" className="font-medium">Requests for numbers by email</h2>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={!stopped}
            disabled={pending || (!email && !stopped)}
            onChange={(e) => { const on = e.target.checked; start(async () => { try { unwrap(await setEmailReminders(on)); setStopped(!on); toast.success(on ? "You get them by email again" : "Stopped by email"); } catch (err) { toast.error("Not saved", { description: shown(err) }); } }); }}
            className="mt-0.5 size-4 accent-[var(--foreground)]"
          />
          <span>
            Send me Prompts and reminders by email in this workspace
            <span className="block text-muted-foreground">Questions, tasks and replies keep coming. When you stop, the owners of the Metrics you submit to are told once.</span>
          </span>
        </label>
        {stopped && <p role="status" className="text-sm font-medium">You are not asked for numbers by email in this workspace. Tick the box to get the requests again.</p>}
        {!email && <p className="text-sm text-muted-foreground">This Ziffr sends no email{stopped ? "; you stopped it before." : "."}</p>}
      </section>

      {usageDigest && (
        <section aria-labelledby="digest-heading" className="space-y-2 border-t border-border pt-6">
          <h2 id="digest-heading" className="font-medium">Unused Metrics by email</h2>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={digestOn}
              disabled={pending}
              onChange={(e) => { const on = e.target.checked; start(async () => { try { unwrap(await setUsageDigestOn(on)); setDigestOn(on); toast.success(on ? "You get the monthly email again" : "Stopped"); } catch (err) { toast.error("Not saved", { description: shown(err) }); } }); }}
              className="mt-0.5 size-4 accent-[var(--foreground)]"
            />
            <span>
              Email me when Metrics, dashboards or decks go unused
              <span className="block text-muted-foreground">One email a month at most, only when something is unused, to Owners. It counts and names, never shows values, and links to Usage. It applies to every workspace of yours.</span>
            </span>
          </label>
          {!email && <p className="text-sm text-muted-foreground">This Ziffr sends no email.</p>}
        </section>
      )}

      <section aria-labelledby="away-heading" className="space-y-2 border-t border-border pt-6">
        <h2 id="away-heading" className="font-medium">Away</h2>
        <p className="text-sm text-muted-foreground">While you are away, Prompts meant for you go to your Stand-in.</p>
        <AwayDates userId={viewer} current={away ?? undefined} can />
      </section>
    </div>
  );
}
