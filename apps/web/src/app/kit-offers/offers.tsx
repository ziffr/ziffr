"use client";
// The waiting Kit Offers (GLOSSARY: Kit Offer, Preview): look at what is offered and accept or decline it. The core checks
// each again.
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { NumberStyle } from "@ziffr/core/number-style";
import type { UpdatePlan } from "@ziffr/core/pack-updates";
import { toast } from "sonner";
import type { SolutionPreview } from "@ziffr/core/solutions";
import { SolutionDialog } from "@/app/settings/starter-kits/solution-dialog";
import { useAfterInstall } from "@/app/settings/starter-kits/after-install";
import { UpdateDialog } from "@/app/settings/starter-kits/marketplace";
import { useOpenPackPreview } from "@/app/settings/starter-kits/preview-view";
import { Button } from "@/components/ui/button";
import { unwrap } from "@/lib/action-error";
import { acceptOffer, declineOffer, previewOffer } from "./actions";
import { FlowList, type Flow } from "./flow-list";
import { useRun } from "./use-run";

type Offer = { id: string; name: string; version: string; from: string; offered: string; flows: Flow[] };

/** The waiting Kit Offers. */
export function Offers({ offers, viewer, numberStyle }: { offers: Offer[]; viewer: string; numberStyle: NumberStyle }) {
  const { pending, run } = useRun();
  const router = useRouter();
  const openPreview = useOpenPackPreview();
  const added = useAfterInstall();
  const [solution, setSolution] = useState<{ offer: Offer; preview: SolutionPreview } | null>(null);
  const [update, setUpdate] = useState<{ offer: Offer; plan: UpdatePlan } | null>(null);
  if (!offers.length) return <p className="text-sm text-muted-foreground">Nothing is waiting.</p>;
  const look = (offer: Offer) => run(() => previewOffer(offer.id), undefined, (found) => {
    if (found.kind === "update") return setUpdate({ offer, plan: found.plan });
    if (found.kind === "solution") return setSolution({ offer, preview: found.preview });
    openPreview({
      preview: found.preview, viewer, numberStyle,
      offer: { from: offer.from, with: <OfferFlows flows={offer.flows} /> },
      install: async (confirmed) => {
        const { installId } = unwrap(await acceptOffer(offer.id, { ...confirmed, flows: offer.flows.length > 0 }));
        added({ id: installId!, looksLeftOut: [] }, found.preview);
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
      {solution && (
        <SolutionDialog preview={solution.preview} from={solution.offer.from} above={<OfferFlows flows={solution.offer.flows} />} onClose={() => setSolution(null)} onInstall={async (choices) => {
          unwrap(await acceptOffer(solution.offer.id, { ...choices, flows: solution.offer.flows.length > 0 }));
          toast.success(`${solution.preview.workspaces.length} Workspaces created`);
          setSolution(null);
          router.refresh();
        }} />
      )}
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
