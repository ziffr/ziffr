// A Partner's own Access Words, sign-in links and visit log (GLOSSARY: Showcase Partner, Access Word, Showcase Visit; spec 0101
// ticket 10, decisions 34, 36 to 40): what a Showcase Builder or a Showcase Key does for a Showcase of the Partner's own, over the API.
// SECURITY: every function takes the Partner's actor, checks the role and the key's scope (`showcaseGate`), and finds the Showcase by the
// Partner id the key carries, never by anything the request says; another Partner's Showcase and a missing one are the same
// ShowcaseNotFound. A word is shown once, when it is made, and written nowhere. A word or a link opens only the made-up person the Showcase
// File names, in a Workspace the Showcase's own mark proves; the core checks that again (issueAccessWord, issueShowcaseLink).
import { Refused } from "./actor";
import { db } from "./db";
import { storedFile } from "./showcase-job";
import { ShowcaseNotFound, showcaseGate, type ShowcaseServiceActor } from "./showcase-service";
import { ShowcaseRefused } from "./showcase-switch";
import { issueShowcaseLink, readVisitLog, type ShowcaseVisitRow } from "./showcase-visit";
import { endAccessWord, issueAccessWord, readAccessWords, type AccessWordInfo } from "./showcase-word";

const NAME = /^[a-z][a-z0-9-]{0,38}$/;
const PERSON = /^[a-z][a-z0-9-]{0,39}$/;

/** The Showcase of the actor's Partner by this name, after the role and scope checks. ShowcaseNotFound for another's or none. */
async function own(actor: ShowcaseServiceActor, name: unknown, scope: "showcase:build" | "showcase:words"): Promise<{ uuid: string; showcaseId: string }> {
  const { partner } = await showcaseGate(actor, "builder", scope);
  if (typeof name !== "string" || !NAME.test(name) || (actor.viaKey?.onlyShowcase && actor.viaKey.onlyShowcase !== name)) throw new ShowcaseNotFound();
  const { data } = await db().from("showcases").select("id, showcase_id").eq("partner_id", partner.id).eq("name", name).maybeSingle();
  if (!data) throw new ShowcaseNotFound();
  return { uuid: data.id as string, showcaseId: data.showcase_id as string };
}

/** Which Workspace and address the file gives a made-up person, as the command line reads them (showcase-cli.ts). */
async function personOfFile(uuid: string, showcaseId: string, person: unknown, workspace: unknown): Promise<{ workspaceSlug: string; email: string }> {
  if (typeof person !== "string" || !PERSON.test(person)) throw new Refused("Name a person of the Showcase File by their id.");
  if (workspace !== undefined && (typeof workspace !== "string" || !PERSON.test(workspace))) throw new Refused("A Workspace is named by its slug.");
  const { file } = await storedFile(uuid);
  const found = file.workspaces.flatMap((w) => (workspace === undefined || w.slug === workspace ? (w.people ?? []).filter((p) => p.id === person).map((p) => ({ workspaceSlug: w.slug, email: p.email })) : []));
  if (found.length === 0) throw new ShowcaseRefused("That is not a written-out person of the Showcase File.");
  if (found.length > 1) throw new ShowcaseRefused(`More than one Workspace has that person: name the Workspace too (${found.map((f) => f.workspaceSlug).join(", ")}).`);
  return { workspaceSlug: found[0].workspaceSlug, email: found[0].email.replace(/\.invalid$/i, `.${showcaseId}.invalid`) };
}

/** Makes an Access Word for a person of the Showcase File; the word is in the answer once. Scope showcase:words. */
export async function makePartnerWord(actor: ShowcaseServiceActor, name: unknown, input: { person: unknown; label: unknown; days?: unknown; lookupTag?: unknown; workspace?: unknown }) {
  const s = await own(actor, name, "showcase:words");
  const who = await personOfFile(s.uuid, s.showcaseId, input?.person, input?.workspace);
  if (input.days !== undefined && typeof input.days !== "number") throw new Refused("Days are a number.");
  if (input.lookupTag !== undefined && typeof input.lookupTag !== "string") throw new Refused("A lookup tag is text, without @ (it must not name a person).");
  return issueAccessWord(actor, { showcase: s.showcaseId, ...who, label: typeof input.label === "string" ? input.label : "", ...(input.days === undefined ? {} : { days: input.days as number }), ...(input.lookupTag === undefined ? {} : { lookupTag: input.lookupTag as string }) });
}

/** The words of one Showcase of the Partner; never a word or its hash. Scope showcase:words. */
export async function listPartnerWords(actor: ShowcaseServiceActor, name: unknown): Promise<AccessWordInfo[]> {
  return readAccessWords((await own(actor, name, "showcase:words")).showcaseId);
}

/** Revokes a word of one Showcase of the Partner, and ends the visits it opened on their next request. Scope showcase:words. */
export async function revokePartnerWord(actor: ShowcaseServiceActor, name: unknown, id: unknown): Promise<void> {
  const s = await own(actor, name, "showcase:words");
  // A word of another Showcase is "no such word" here, the same as one that is not there.
  try {
    await endAccessWord(actor, String(id), [s.showcaseId]);
  } catch (e) {
    if (e instanceof Refused) throw new ShowcaseNotFound();
    throw e;
  }
}

/** The visit log of one Showcase of the Partner (decision 38). Scope showcase:words. */
export async function partnerVisits(actor: ShowcaseServiceActor, name: unknown): Promise<ShowcaseVisitRow[]> {
  return readVisitLog((await own(actor, name, "showcase:words")).showcaseId);
}

/** A one-time sign-in link for a person of the Showcase File, as the web address to open it. Scope showcase:build. */
export async function makePartnerLink(actor: ShowcaseServiceActor, name: unknown, input: { person: unknown; workspace?: unknown }): Promise<{ url: string; expiresAt: string; person: string }> {
  const s = await own(actor, name, "showcase:build");
  const who = await personOfFile(s.uuid, s.showcaseId, input?.person, input?.workspace);
  const link = await issueShowcaseLink(actor, { showcase: s.showcaseId, ...who });
  const site = (process.env.ZIFFR_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
  return { url: `${site}/showcase/enter?t=${link.token}`, expiresAt: link.expiresAt, person: link.person };
}
