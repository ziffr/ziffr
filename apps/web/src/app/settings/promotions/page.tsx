// Promotions (spec 0136; GLOSSARY: Promotion, Stage): an Owner carries parts of this Workspace into another one, sees
// what would change first, and reads or undoes earlier Promotions. `?to=` is the target; `?kind=&part=` ticks one part;
// `?from=` is the Workspace a link starts from, and nothing is compared in another one.
// The preview, the Members and the history come from ee/promotion, which serves only what the person may see.
import { redirect } from "next/navigation";
import { listPromotions, previewPromotion, promotionOwners, promotionTargets } from "@ziffr/ee-promotion";
import { FormPage } from "@/components/page-templates";
import { forPeople } from "@/lib/action-result";
import { isDemo } from "@/lib/auth";
import { currentActor, myWorkspaces } from "@/lib/viewer";
import { History } from "./history";
import { SwitchSource } from "./switch-source";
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

export default async function PromotionsPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; kind?: string; part?: string }> }) {
  const [actor, params] = await Promise.all([currentActor(), searchParams]);
  if (await isDemo()) redirect("/settings");
  const sub = "Bring parts of this Workspace into another one of your Organisation. Values are never copied.";
  if (params.from && params.from !== actor.workspaceId) {
    // Only a Workspace of the person's own is named.
    const source = (await myWorkspaces(actor.personId)).find((w) => w.id === params.from);
    return (
      <FormPage title="Promotions" sub={sub}>
        {source ? <SwitchSource source={{ id: source.id, name: source.name }} to={params.to} kind={params.kind} part={params.part} />
          : <p role="alert" className="text-sm">This link promotes from a Workspace you cannot open.</p>}
      </FormPage>
    );
  }
  if (actor.role !== "owner") redirect("/settings");
  const [targets, history] = await Promise.all([promotionTargets(actor), listPromotions(actor)]);
  // A target that was named is that one or none: it is never replaced by another.
  const to = params.to ? targets.find((t) => t.id === params.to)?.id ?? null : targets.length === 1 ? targets[0].id : null;
  const found = to ? await compare(actor, to) : null;
  return (
    <FormPage title="Promotions" sub={sub}>
      {targets.length === 0 ? (
        <p className="text-sm text-muted-foreground">You need to be an Owner of a second Workspace in the same Organisation to promote.</p>
      ) : (
        <TargetPicker targets={targets} value={to} />
      )}
      {params.to && !to && targets.length > 0 && <p role="alert" className="text-sm">You cannot promote into the Workspace this link names. Choose one.</p>}
      {found?.refusal && <p role="alert" className="text-sm">{found.refusal}</p>}
      {found?.preview && <PromoteForm key={found.preview.target.id} preview={found.preview} owners={found.owners} first={params.kind && params.part ? `${params.kind}:${params.part}` : null} />}
      <History records={history} />
    </FormPage>
  );
}
