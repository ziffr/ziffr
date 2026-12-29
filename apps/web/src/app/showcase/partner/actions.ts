"use server";
// What a Showcase Builder or Admin does on the Partner's screen (GLOSSARY: Showcase Partner, Access Word, Showcase Key; spec 0101
// ticket 13): extend or delete a Showcase, revoke a Key, make or revoke an Access Word. Each only calls the core, which checks the
// person's role in the Partner on every call; the Partner's id from the form is a request, not a fact. A refusal is shown in the
// core's own plain words, anything else as "went wrong". An Access Word is in the answer of making it once and nowhere else.
import { revalidatePath } from "next/cache";
import { Refused } from "@ziffr/core/actor";
import { StaleSignIn } from "@ziffr/core/installation-admins";
import { extendShowcase } from "@ziffr/core/showcase-expiry";
import { revokeShowcaseKey } from "@ziffr/core/showcase-keys";
import { ShowcaseNotFound, assertShowcaseChangeIsRecent, deleteShowcase } from "@ziffr/core/showcase-service";
import { ShowcaseRefused } from "@ziffr/core/showcase-switch";
import { makePartnerWord, revokePartnerWord } from "@ziffr/core/showcase-word-api";
import { partnerActor } from "@/lib/showcase-partner";

/** What a form on the screen shows afterwards: a plain line, a refusal, and (for a new Access Word only) the word, once. */
export type PartnerState = { message?: string; error?: string; word?: string };

const text = (fd: FormData, k: string) => String(fd.get(k) ?? "");

/** Runs one action as the signed-in person for the form's Partner and turns the answer into what the form shows. */
async function run(fd: FormData, what: (actor: NonNullable<Awaited<ReturnType<typeof partnerActor>>>) => Promise<PartnerState>): Promise<PartnerState> {
  const actor = await partnerActor(fd.get("partner"));
  if (!actor) return { error: "Sign in to do this." };
  try {
    // Every action here changes something.
    await assertShowcaseChangeIsRecent(actor);
    const done = await what(actor);
    revalidatePath("/showcase/partner");
    return done;
  } catch (e) {
    if (e instanceof Refused || e instanceof StaleSignIn || e instanceof ShowcaseRefused || e instanceof ShowcaseNotFound) return { error: e.message };
    return { error: "That did not work. Try again in a moment." };
  }
}

/** Adds 30 days to a Showcase. */
export async function extendShowcaseAction(_: PartnerState, fd: FormData): Promise<PartnerState> {
  return run(fd, async (a) => ({ message: `Now ends on ${(await extendShowcase(a, text(fd, "name"), 30)).expiresAt.slice(0, 10)}.` }));
}

/** Deletes a Showcase's record once it is taken down; the core says if it is not. */
export async function deleteShowcaseAction(_: PartnerState, fd: FormData): Promise<PartnerState> {
  return run(fd, async (a) => { await deleteShowcase(a, text(fd, "name")); return { message: "Deleted." }; });
}

/** Revokes a Showcase Key for good. */
export async function revokeKeyAction(_: PartnerState, fd: FormData): Promise<PartnerState> {
  return run(fd, async (a) => { await revokeShowcaseKey(a, text(fd, "id")); return { message: "Revoked." }; });
}

/** Makes an Access Word for a person of the Showcase File; the word is shown once. */
export async function makeWordAction(_: PartnerState, fd: FormData): Promise<PartnerState> {
  return run(fd, async (a) => {
    const days = text(fd, "days").trim();
    const tag = text(fd, "lookupTag").trim();
    const made = await makePartnerWord(a, text(fd, "name"), { person: text(fd, "person").trim(), label: text(fd, "label"), ...(days ? { days: Number(days) } : {}), ...(tag ? { lookupTag: tag } : {}) });
    return { message: `Made for ${made.person}. Copy it now: it is not shown again.`, word: made.word };
  });
}

/** Revokes an Access Word of a Showcase; the visits it opened end on their next request. */
export async function revokeWordAction(_: PartnerState, fd: FormData): Promise<PartnerState> {
  return run(fd, async (a) => { await revokePartnerWord(a, text(fd, "name"), text(fd, "id")); return { message: "Revoked." }; });
}
