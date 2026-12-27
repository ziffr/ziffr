"use server";

// Promotions (spec 0136; GLOSSARY: Promotion): the screen's actions. They check the shape and size of what the browser
// sends and call ee/promotion, which checks who the person is and what they may see and change in both Workspaces.
import { Refused, type Actor } from "@ziffr/core/actor";
import { applyPromotion, confirmPair, ConfirmNeeded, PROMOTION_KINDS, undoPair, undoPromotion, type Confirm, type PartRef, type PromotionKind } from "@ziffr/ee-promotion";
import { attempt } from "@/lib/action-result";
import { currentActor } from "@/lib/viewer";

/** A refusal that a tick can lift. `part` is absent where the whole undo asks. */
export type NeedsConfirm = { error: string; confirm: Confirm; part?: PartRef };

const bad = () => new Refused("That request was not understood. Load the page again.");

function id(v: unknown): string {
  if (typeof v !== "string" || !v || v.length > 64) throw bad();
  return v;
}

function ref(v: unknown): PartRef {
  const p = (typeof v === "object" && v !== null ? v : {}) as { kind?: unknown; id?: unknown };
  if (!PROMOTION_KINDS.includes(p.kind as PromotionKind)) throw bad();
  return { kind: p.kind as PromotionKind, id: id(p.id) };
}

function refs(v: unknown): PartRef[] {
  if (!Array.isArray(v) || v.length > 5000) throw bad();
  return v.map(ref);
}

/** The work of an action, with a ConfirmNeeded answered as what to tick. */
function answering<T>(work: (actor: Actor) => Promise<T>) {
  return attempt(async (): Promise<T | NeedsConfirm> => {
    try {
      return await work(await currentActor());
    } catch (e) {
      if (e instanceof ConfirmNeeded) return { error: e.message, confirm: e.confirm, part: e.part };
      throw e;
    }
  });
}

/** Applies the ticked parts to the target. */
export async function applyAction(input: {
  targetWorkspaceId: string; token: string; parts: PartRef[]; acceptBreaking: PartRef[]; takeSource: PartRef[];
  ownerId: string; newParts: string[]; confirmOpen: PartRef[]; confirmReveal: PartRef[]; archive: PartRef[];
}) {
  return answering((actor) => {
    const ownerId = input.ownerId ? id(input.ownerId) : "";
    if (!Array.isArray(input.newParts) || input.newParts.length > 5000) throw bad();
    const chosen = {
      targetWorkspaceId: id(input.targetWorkspaceId), token: id(input.token), parts: refs(input.parts),
      acceptBreaking: refs(input.acceptBreaking), takeSource: refs(input.takeSource),
      owners: ownerId ? Object.fromEntries(input.newParts.map((p) => [id(p), ownerId])) : undefined,
      confirmOpen: refs(input.confirmOpen), confirmReveal: refs(input.confirmReveal), archive: refs(input.archive),
    };
    return applyPromotion(actor, chosen);
  });
}

/** Pairs parts of the source with parts of the target. */
export async function pairAction(targetWorkspaceId: string, pairs: { kind: PromotionKind; sourceId: string; targetId: string }[]) {
  return answering(async (actor) => {
    if (!Array.isArray(pairs) || !pairs.length || pairs.length > 500) throw bad();
    const checked = pairs.map((p) => ({ kind: ref({ kind: p?.kind, id: p?.sourceId }).kind, sourceId: id(p?.sourceId), targetId: id(p?.targetId) }));
    await confirmPair(actor, { targetWorkspaceId: id(targetWorkspaceId), pairs: checked });
    return { done: true };
  });
}

/** Takes a pair apart again; `targetId` is the part in the target. */
export async function unpairAction(targetWorkspaceId: string, kind: PromotionKind, targetId: string) {
  return answering(async (actor) => {
    const part = ref({ kind, id: targetId });
    await undoPair(actor, { targetWorkspaceId: id(targetWorkspaceId), kind: part.kind, id: part.id });
    return { done: true };
  });
}

/** Undoes a Promotion into this Workspace. */
export async function undoAction(promotionId: string, confirm: { open: boolean; reveal: boolean }) {
  return answering((actor) => {
    const opts = { confirmOpen: confirm?.open === true, confirmReveal: confirm?.reveal === true };
    return undoPromotion(actor, id(promotionId), opts);
  });
}
