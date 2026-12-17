"use client";
// Offers of one Metric, on its page (GLOSSARY: Offer, Offered Metric; spec 0088 ticket 4): who it is offered to, and ended Offers
// with their reason, for the Metric Owner, Owners and the person who made an Offer. The page sends this only to people who may see
// it; the core checks again on every call. Making an Offer needs Offers switched on for the Installation; withdrawing never does.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Share2 } from "lucide-react";
import { shown, unwrap } from "@/lib/action-error";
import { PageCard } from "@/components/page-templates";
import { NativeSelect } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { makeOffer, setOfferAnonymous, setOfferBeyond, setOfferCalculations, withdrawOffer } from "@/app/offer-actions";
import { OFFER_LIMITS_NOTE } from "@/app/offers-note";

type OfferRow = { id: string; targetName: string; madeAt: string; state: "live" | "paused" | "ended"; endedAt: string | null; endedBecause: string | null; usedOn: number | null; usedOnDecks?: number | null; usedInCalculations?: number | null; keptValues?: number | null; beyond?: boolean; allowCalculations?: boolean; anonymousStanding?: boolean };

/** D8: a count of Dashboards and nothing about people or which Dashboard ("used on 3 Dashboards"). */
const usedWords = (n: number | null, decks: number | null = null, calculated: number | null = null) => (n === null ? "" : `, used on ${n} ${n === 1 ? "Dashboard" : "Dashboards"}${decks ? ` and ${decks} ${decks === 1 ? "Deck" : "Decks"}` : ""}${calculated === null ? "" : `, used in ${calculated} calculated ${calculated === 1 ? "Metric" : "Metrics"}`}`);

/** The Offers card: the list, the picker with "Offer", and "Withdraw" per standing Offer. `targets` is empty when none can be made. */
export function OffersSection({ metricId, metricName, offers, targets, canMake, canSwitch = false, anonymousSwitch = false }: { metricId: number; metricName: string; offers: OfferRow[]; targets: { id: string; name: string }[]; canMake: boolean; canSwitch?: boolean; /** Fund-only control: the page sends true only with the Portfolio grant or where the switch is already on. */ anonymousSwitch?: boolean }) {
  const [to, setTo] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const day = (iso: string) => iso.slice(0, 10);
  const offer = () => start(async () => {
    try {
      const r = unwrap(await makeOffer(metricId, to));
      toast.success(r.status === "already" ? "Already offered" : "Offered");
      setTo(""); router.refresh();
    } catch (err) { toast.error("Not offered", { description: shown(err) }); }
  });
  const withdraw = (id: string, name: string) => start(async () => {
    try {
      unwrap(await withdrawOffer(id));
      toast.success(`Withdrawn from ${name}`);
      router.refresh();
    } catch (err) { toast.error("Not withdrawn", { description: shown(err) }); }
  });
  const anonymous = (o: OfferRow, on: boolean) => start(async () => {
    try {
      unwrap(await setOfferAnonymous(o.id, on));
      toast.success(on ? "May count in the anonymous view" : "No longer counted in the anonymous view");
      router.refresh();
    } catch (err) { toast.error("Not changed", { description: shown(err) }); }
  });
  const SWITCH_WARNING = "Links and Guests that currently see this number will lose it.";
  const beyond = (o: OfferRow, on: boolean) => {
    if (!on && !window.confirm(`Stop people outside ${o.targetName}'s members from seeing ${metricName}? ${SWITCH_WARNING}`)) return;
    start(async () => {
      try {
        unwrap(await setOfferBeyond(o.id, on));
        toast.success(on ? "Visible outside the members" : "Hidden from people outside the members");
        router.refresh();
      } catch (err) { toast.error("Not changed", { description: shown(err) }); }
    });
  };
  // Spec 0104 D1: turning it on is one clear confirm step in plain words; turning it off stops new numbers only.
  const calculations = (o: OfferRow, on: boolean) => {
    if (on && !window.confirm(`Let ${o.targetName} keep a copy of ${metricName}'s numbers inside a calculation? A calculation over one number is an exact copy. The copy stays with ${o.targetName} even if you stop offering or switch this off again.`)) return;
    start(async () => {
      try {
        unwrap(await setOfferCalculations(o.id, on));
        toast.success(on ? `${o.targetName} may use it in calculations` : "No new numbers will go into calculations");
        router.refresh();
      } catch (err) { toast.error("Not changed", { description: shown(err) }); }
    });
  };
  return (
    <PageCard title={<span className="flex items-center gap-2"><Share2 aria-hidden className="size-4" /> Offers</span>}>
      <div className="flex flex-col gap-3 text-sm">
        <p className="text-muted-foreground">An Offer lets another Workspace of your Organisation that accepts Offers read this Metric. Its people can read the numbers, never change them. Withdrawing ends it for good; to offer again, make a new Offer.</p>
        {offers.length === 0 ? <p>Not offered to any Workspace.</p> : (
          <ul className="flex flex-col gap-2">
            {offers.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b pb-2 last:border-b-0">
                <span className="min-w-0 break-words">
                  <span className="font-medium">{o.targetName}</span>
                  <span className="block text-muted-foreground">
                    {o.state === "live" && `Offered ${day(o.madeAt)}${usedWords(o.usedOn, o.usedOnDecks ?? null, o.usedInCalculations ?? null)}`}
                    {o.state === "paused" && `Paused while ${metricName} is archived (offered ${day(o.madeAt)})${usedWords(o.usedOn, o.usedOnDecks ?? null, o.usedInCalculations ?? null)}`}
                    {o.state === "ended" && `${o.endedBecause ?? "Ended"}, ${o.endedAt ? day(o.endedAt) : ""} (offered ${day(o.madeAt)})`}
                    {o.state === "ended" && o.keptValues ? <span className="mt-0.5 block">{o.keptValues} {o.keptValues === 1 ? "value" : "values"} kept by {o.targetName}. These were allowed while the Offer ran. Ending the Offer does not take them back.</span> : null}
                  </span>
                </span>
                {canSwitch && o.state === "live" && (
                  <label className="flex min-h-11 w-full items-start gap-2 py-1 text-sm">
                    <NativeCheckbox className="mt-1 size-5" checked={o.beyond === true} disabled={pending} onChange={(e) => beyond(o, e.target.checked)} />
                    <span className="min-w-0">
                      Let people outside the target Workspace members see it: View Links, Guests, Decks shared by link, API and keys
                      <span className="block text-muted-foreground">Off by default. {o.beyond === true ? SWITCH_WARNING : "While it is off, only the members of the target Workspace read this number."}</span>
                    </span>
                  </label>
                )}
                {canSwitch && anonymousSwitch && o.state === "live" && (
                  <label className="flex min-h-11 w-full items-start gap-2 py-1 text-sm">
                    <NativeCheckbox className="mt-1 size-5" checked={o.anonymousStanding === true} disabled={pending} onChange={(e) => anonymous(o, e.target.checked)} />
                    <span className="min-w-0">
                      May count in the fund&apos;s anonymous view
                      <span className="block text-muted-foreground">Off by default. Lets {o.targetName} count this Metric among at least 5 companies, never named, when it shows where a company stands. Nobody sees this Metric&apos;s number, only a rounded place among the others. Switching it off takes it out of every view at once.</span>
                    </span>
                  </label>
                )}
                {canSwitch && o.state === "live" && (
                  <label className="flex min-h-11 w-full items-start gap-2 py-1 text-sm">
                    <NativeCheckbox className="mt-1 size-5" checked={o.allowCalculations === true} disabled={pending} onChange={(e) => calculations(o, e.target.checked)} />
                    <span className="min-w-0">
                      Allow use in calculated Metrics
                      <span className="block text-muted-foreground">Off by default. Lets {o.targetName} keep a copy of these numbers inside a calculation. A calculation over one number is an exact copy. The copy stays with {o.targetName} even if you stop offering{o.allowCalculations === true ? "; switching this off only stops new numbers" : ""}.</span>
                    </span>
                  </label>
                )}
                {o.state !== "ended" && <Button size="sm" variant="outline" disabled={pending} onClick={() => withdraw(o.id, o.targetName)} aria-label={`Withdraw the Offer of ${metricName} to ${o.targetName}`}>Withdraw</Button>}
              </li>
            ))}
          </ul>
        )}
        {canMake && (targets.length === 0
          ? <p className="text-muted-foreground">No Workspace of your Organisation can take an Offer of this Metric right now.</p>
          : (
            <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (to) offer(); }}>
              <NativeSelect aria-label="Offer this Metric to" value={to} disabled={pending} onChange={(e) => setTo(e.target.value)}>
                <option value="">Offer this Metric to…</option>
                {targets.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </NativeSelect>
              <Button type="submit" disabled={pending || !to}>{pending ? "Working…" : "Offer"}</Button>
            </form>
          ))}
        <p className="text-xs text-muted-foreground">{OFFER_LIMITS_NOTE}</p>
      </div>
    </PageCard>
  );
}
