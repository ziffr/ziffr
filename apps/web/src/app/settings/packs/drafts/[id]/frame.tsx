import "server-only";
// What the pages of a Pack Draft's steps share (spec 0073; GLOSSARY: Pack Draft): who may be here, a draft the core
// refuses said in its words, and the heading with the steps. Its creator's alone: anyone else's draft is not found, as
// one that does not exist.
import { notFound } from "next/navigation";
import Link from "next/link";
import { Forbidden, Refused, type Actor } from "@ziffr/core/actor";
import { mayHavePackDrafts } from "@ziffr/core/pack-drafts";
import { currentActor } from "@/lib/viewer";
import { isDemo } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";
import { DesktopOnly } from "@/components/desktop-only";
import { DraftSteps, type DraftStep } from "../../draft-steps";

/** The person on a draft's page and the draft's id; not found for whoever may have no drafts, and in the demo. */
export async function draftViewer(params: Promise<{ id: string }>): Promise<{ id: string; actor: Actor }> {
  const [{ id }, actor] = await Promise.all([params, currentActor()]);
  if ((await isDemo()) || !mayHavePackDrafts(actor)) notFound();
  return { id, actor };
}

/** What the core answers about a draft, or its words where it refuses; someone else's draft is not found. */
export async function readOrSay<T>(read: Promise<T>): Promise<{ read: T; says?: never } | { says: string; read?: never }> {
  try {
    return { read: await read };
  } catch (e) {
    if (e instanceof Forbidden) notFound();
    if (e instanceof Refused) return { says: e.message };
    throw e;
  }
}

const back = <Link href="/settings/packs" className="inline-flex min-h-11 items-center text-sm underline">Back to Packs</Link>;

/** A draft's page that cannot be shown, with the reason. */
export function DraftRefused({ says }: { says: string }) {
  return (
    <>
      {back}
      <PageHeader title="Pack Draft" />
      <p role="alert" className="text-sm [overflow-wrap:anywhere]">{says}</p>
    </>
  );
}

/** One step of a draft: the way back, the draft's name, the steps and the step itself. */
export function DraftFrame({ id, name, step, children }: { id: string; name: string; step: DraftStep; children: React.ReactNode }) {
  const path = `/settings/packs/drafts/${id}`;
  return (
    <>
      {back}
      <PageHeader title={name} sub="A Pack Draft. Only you see it." />
      <DesktopOnly path={step === 1 ? path : `${path}/${["about", "questions", "preview"][step - 2]}`} />
      <DraftSteps id={id} step={step} />
      {children}
    </>
  );
}
