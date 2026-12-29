"use client";
// Taking a newer version of an installed Pack on the Packs page (specs 0030 and 0072, GLOSSARY: Marketplace, Pack): the
// plan is shown before anything changes. Every request goes from Ziffr's server; the browser only names an install and a
// version, and the core checks the file and its signature. Finding a Pack on the Marketplace is find.tsx.
import { ComingFlows, flowsMark, type Flow } from "@/app/kit-offers/flow-list";
import { PartnerContact, PartnerPrice } from "./partner-offer";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Refused, shown, unwrap } from "@/lib/action-error";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { readMarketplaceUpdatePlan, updateFromTheMarketplace } from "@/app/pack-actions";
import type { UpdatePlan } from "@ziffr/core/pack-updates";
import { LogoChange } from "./pack-logo";
import { NativeCheckbox } from "@/components/ui/native-checkbox";

/** "Version … on the Marketplace" on an installed Pack, and updating to it after seeing what changes. */
export function MarketplaceUpdate({ installId, name, version }: { installId: number; name: string; version: string }) {
  return <PackUpdate name={name} version={version} button={`Version ${version} on the Marketplace…`} from="From the Marketplace." read={() => readMarketplaceUpdatePlan(installId, version)} apply={(c) => updateFromTheMarketplace(installId, version, c)} />;
}

/** A newer version of an installed Pack, and updating to it after seeing what changes; `read` and `apply` are the server
 * calls of where the version comes from (the Marketplace, or the Packs that come with Ziffr). */
export function PackUpdate({ name, version, button, from, read: readPlan, apply }: {
  name: string; version: string; button: string; from: string;
  read: () => ReturnType<typeof readMarketplaceUpdatePlan>; apply: (c: { assistantTexts: boolean; shareContact?: string; terms?: string; flows?: string }) => ReturnType<typeof updateFromTheMarketplace>;
}) {
  const router = useRouter();
  const [plan, setPlan] = useState<UpdatePlan | null>(null);
  // Set when the new version puts a price on a free kit: the update then needs the yes to tell its publisher.
  const [partner, setPartner] = useState<string>();
  const [share, setShare] = useState(false);
  const [flows, setFlows] = useState<Flow[]>();
  const [pending, start] = useTransition();
  const run = (f: () => Promise<void>) => start(async () => { try { await f(); } catch (e) { toast.error("Not done", { description: shown(e) }); } });
  const read = () => run(async () => {
    const res = unwrap(await readPlan());
    if (!res.ok) throw new Refused(`The file is not a Starter Kit Ziffr can install: ${res.problems[0]?.message ?? ""}`);
    setPartner((res as { partner?: string }).partner);
    setShare(false);
    setFlows((res as { flows?: Flow[] }).flows);
    setPlan(res.plan);
  });
  return (
    <>
      <Button size="sm" disabled={pending} onClick={read}><RefreshCw aria-hidden /> {button}</Button>
      {plan && <UpdateDialog plan={plan} name={name} from={from} pending={pending || Boolean(partner && !share)} onClose={() => setPlan(null)}
        above={<>{partner && <PartnerContact partner={partner} required checked={share} onChange={setShare} />}<ComingFlows accepting="Updating" flows={flows} /></>}
        onUpdate={(c) => run(async () => { unwrap(await apply({ assistantTexts: c.assistantTexts, shareContact: share ? partner : undefined, terms: c.terms, flows: flowsMark(flows) })); toast.success(`${name} updated to ${version}`); setPlan(null); router.refresh(); })} />}
    </>
  );
}

/** The publisher's words on what is new in the version (GLOSSARY: Version Note), shown as plain text before accepting. */
export function WhatsNew({ text }: { text?: string }) {
  if (!text) return null;
  return (
    <section className="rounded-[var(--radius-control)] bg-muted p-2.5 text-sm [overflow-wrap:anywhere]">
      <h3 className="font-medium">What’s new in this version</h3>
      <p>{text}</p>
    </section>
  );
}

/** What updating would change, with what to confirm first. `unsigned` asks about a file the Marketplace did not check. */
export function UpdateDialog({ plan, name, from, unsigned = false, above, pending, onUpdate, onClose }: {
  plan: UpdatePlan; name: string; from: string; unsigned?: boolean; /** What else is accepted with it, shown above the button. */ above?: React.ReactNode; pending: boolean;
  onUpdate: (c: { unsigned: boolean; assistantTexts: boolean; terms?: string }) => void; onClose: () => void;
}) {
  const [okAssistant, setOkAssistant] = useState(false);
  const [okUnsigned, setOkUnsigned] = useState(false);
  const [okTerms, setOkTerms] = useState(false);
  const ready = !plan.blocked && (okAssistant || !plan.assistantTexts.length) && (okUnsigned || !unsigned) && (okTerms || !plan.terms);
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent size="lg">
        <DialogTitle>Update {name} from {plan.from} to {plan.to}</DialogTitle>
        <DialogDescription>{from} What you changed stays as you made it; the new version is offered beside it.{plan.major ? " A new major version: it may change how things look or work." : ""}</DialogDescription>
        <WhatsNew text={plan.whatsNew} />
        <LogoChange logo={plan.logo} author={plan.author} />
        <ul className="space-y-1 text-sm">
          {plan.items.map((i) => <li key={i.key}>{i.name}: <span className="text-muted-foreground">{i.change}{i.changedHere ? ", changed here" : ""}</span></li>)}
        </ul>
        {unsigned && <label className="flex items-start gap-2 text-sm max-sm:min-h-11"><NativeCheckbox checked={okUnsigned} onChange={(e) => setOkUnsigned(e.target.checked)} className="mt-0.5" /> I add a file the Marketplace did not check.</label>}
        {plan.assistantTexts.length > 0 && (
          <label className="flex items-start gap-2 text-sm max-sm:min-h-11"><NativeCheckbox checked={okAssistant} onChange={(e) => setOkAssistant(e.target.checked)} className="mt-0.5" /> I read the words aimed at assistants: {plan.assistantTexts.map((t) => `“${t.text}”`).join(", ")}</label>
        )}
        {plan.terms && <PartnerPrice terms={plan.terms} checked={okTerms} onChange={setOkTerms} />}
        {above}
        {plan.blocked && <p role="alert" className="text-sm font-medium">{plan.blocked}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" className="max-sm:h-11" onClick={onClose}>Cancel</Button>
          <Button className="max-sm:h-11" disabled={!ready || pending} onClick={() => onUpdate({ unsigned: okUnsigned, assistantTexts: okAssistant, terms: plan.terms?.mark })}>Update to {plan.to}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
