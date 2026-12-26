"use client";
// A client's side of the Developer area (GLOSSARY: Kit Offer, Kit Connection, Kit Code, Preview): look at what a partner
// offers and accept or decline it, add a partner by its code, and end a connection. The core checks each again.
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { NumberStyle } from "@ziffr/core/number-style";
import type { UpdatePlan } from "@ziffr/core/pack-updates";
import { useAfterInstall } from "@/app/settings/starter-kits/after-install";
import { UpdateDialog } from "@/app/settings/starter-kits/marketplace";
import { useOpenPackPreview } from "@/app/settings/starter-kits/preview-view";
import { useConfirm } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { unwrap } from "@/lib/action-error";
import { acceptOffer, addPartner, declineOffer, endConnection, previewOffer } from "./actions";
import { FlowList, type Flow } from "./flow-list";
import { useRun } from "./use-run";

type Offer = { id: string; name: string; version: string; from: string; offered: string; flows: Flow[] };

/** The waiting Kit Offers. */
export function Offers({ offers, viewer, numberStyle }: { offers: Offer[]; viewer: string; numberStyle: NumberStyle }) {
  const { pending, run } = useRun();
  const router = useRouter();
  const openPreview = useOpenPackPreview();
  const added = useAfterInstall();
  const [update, setUpdate] = useState<{ offer: Offer; plan: UpdatePlan } | null>(null);
  if (!offers.length) return <p className="text-sm text-muted-foreground">Nothing is waiting.</p>;
  const look = (offer: Offer) => run(() => previewOffer(offer.id), undefined, (found) => {
    if (found.kind === "update") return setUpdate({ offer, plan: found.plan });
    openPreview({
      preview: found.preview, viewer, numberStyle,
      offer: { from: offer.from, with: <OfferFlows flows={offer.flows} /> },
      install: async (confirmed) => {
        const { installId } = unwrap(await acceptOffer(offer.id, { ...confirmed, flows: offer.flows.length > 0 }));
        added({ id: installId, looksLeftOut: [] }, found.preview);
      },
    });
  });
  return (
    <>
      <ul className="divide-y divide-border">
        {offers.map((o) => (
          <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
            <div className="min-w-0 break-words text-sm">
              <p className="font-medium">{o.name} <span className="fig font-normal text-muted-foreground">{o.version}</span></p>
              <p className="text-xs text-muted-foreground">From {o.from}, {o.offered}</p>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" className="max-sm:h-11" disabled={pending} onClick={() => run(() => declineOffer(o.id), "Declined")} aria-label={`Decline ${o.name}`}>Decline</Button>
              <Button className="max-sm:h-11" disabled={pending} onClick={() => look(o)} aria-label={`Look at ${o.name}`}>Look at it</Button>
            </div>
            {o.flows.length > 0 && (
              <div className="w-full"><OfferFlows flows={o.flows} /></div>
            )}
          </li>
        ))}
      </ul>
      {update && (
        <UpdateDialog plan={update.plan} name={update.offer.name} from={`Offered by ${update.offer.from}.`} unsigned above={<OfferFlows flows={update.offer.flows} />} pending={pending} onClose={() => setUpdate(null)}
          onUpdate={(confirmed) => run(() => acceptOffer(update.offer.id, { ...confirmed, flows: update.offer.flows.length > 0 }), `${update.offer.name} updated`, () => { setUpdate(null); router.refresh(); })} />
      )}
    </>
  );
}

// What accepting also accepts: shown in the list and again beside the button that accepts.
function OfferFlows({ flows }: { flows: Flow[] }) {
  if (!flows.length) return null;
  return (
    <div className="space-y-1.5 break-words text-sm">
      <p className="text-muted-foreground">Comes with {flows.length === 1 ? "one flow" : `${flows.length} flows`} for n8n. Accepting the offer accepts {flows.length === 1 ? "it" : "them"}. A flow is installed switched off.</p>
      <FlowList flows={flows} />
    </div>
  );
}

/** The partners added, and the field for another one's Kit Code. */
export function Partners({ partners }: { partners: { id: string; name: string; added: string }[] }) {
  const { pending, run } = useRun();
  const { confirm, dialog } = useConfirm();
  const [code, setCode] = useState("");
  const end = async (p: { id: string; name: string }) => {
    if (await confirm({ title: `Remove ${p.name}?`, description: "What waits from this partner goes. What you installed stays.", confirmLabel: "Remove partner" })) run(() => endConnection(p.id), "Partner removed");
  };
  return (
    <div className="space-y-3">
      {partners.length > 0 && (
        <ul className="divide-y divide-border">
          {partners.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <p className="min-w-0 break-words text-sm">{p.name} <span className="text-xs text-muted-foreground">since {p.added}</span></p>
              <Button variant="outline" className="max-sm:h-11" disabled={pending} onClick={() => end(p)} aria-label={`Remove ${p.name}`}>Remove</Button>
            </li>
          ))}
        </ul>
      )}
      <form className="space-y-1.5" onSubmit={(e) => { e.preventDefault(); run(() => addPartner(code), "Partner added", () => setCode("")); }}>
        <label htmlFor="kit-code" className="block text-sm font-medium">Kit Code of a partner</label>
        <div className="flex flex-wrap gap-2">
          <Input id="kit-code" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={60} className="min-w-0 flex-[1_1_14rem] max-sm:h-11" />
          <Button type="submit" className="max-sm:h-11" disabled={pending || !code.trim()}>Add partner</Button>
        </div>
        <p className="text-xs text-muted-foreground">A partner you add may offer you Starter Kits. It sees your Workspace&rsquo;s name, what became of its offers, and of the kits you accepted which version you have and which of their items you changed or removed. Never your numbers. You decide what you accept.</p>
      </form>
      {dialog}
    </div>
  );
}
