// Promotions (spec 0136; GLOSSARY: Promotion, Stage): an Owner carries parts of this Workspace into another one, sees
// what would change first, and reads or undoes earlier Promotions. `?to=` is the target; `?kind=&part=` ticks one part.
// The preview, the Members and the history come from ee/promotion, which serves only what the person may see.
import { redirect } from "next/navigation";
import { listPromotions, previewPromotion, promotionOwners, promotionTargets } from "@ziffr/ee-promotion";
import { FormPage } from "@/components/page-templates";
import { forPeople } from "@/lib/action-result";
import { isDemo } from "@/lib/auth";
import { currentActor } from "@/lib/viewer";
import { History } from "./history";
import { PromoteForm } from "./promote-form";
import { TargetPicker } from "./target-picker";

export const metadata = { title: "Promotions" };

/** The preview and who may own new parts there, or why there is none, in words for the person. */
async function compare(actor: Awaited<ReturnType<typeof currentActor>>, to: string) {
  try {
    const [preview, owners] = await Promise.all([previewPromotion(actor, { targetWorkspaceId: to }), promotionOwners(actor, to)]);
    return { preview, owners, refusal: null };
  } catch (e) {
    const refusal = forPeople(e);
    if (refusal === null) throw e;
    return { preview: null, owners: [], refusal };
  }
}

export default async function PromotionsPage({ searchParams }: { searchParams: Promise<{ to?: string; kind?: string; part?: string }> }) {
  const [actor, params] = await Promise.all([currentActor(), searchParams]);
  if (actor.role !== "owner" || (await isDemo())) redirect("/settings");
  const [targets, history] = await Promise.all([promotionTargets(actor), listPromotions(actor)]);
  const to = targets.find((t) => t.id === params.to)?.id ?? (targets.length === 1 ? targets[0].id : null);
  const found = to ? await compare(actor, to) : null;
  return (
    <FormPage title="Promotions" sub="Bring parts of this Workspace into another one of your Organisation. Values are never copied.">
      {targets.length === 0 ? (
        <p className="text-sm text-muted-foreground">You need to be an Owner of a second Workspace in the same Organisation to promote.</p>
      ) : (
        <TargetPicker targets={targets} value={to} />
      )}
      {found?.refusal && <p role="alert" className="text-sm">{found.refusal}</p>}
      {found?.preview && <PromoteForm key={found.preview.target.id} preview={found.preview} owners={found.owners} first={params.kind && params.part ? `${params.kind}:${params.part}` : null} />}
      <History records={history} />
    </FormPage>
  );
}
