// POST and GET /api/showcase/v1/showcases/{name}/words (spec 0101 ticket 10, decision 34): make an Access Word, list the Showcase's words.
// POST takes {person, label, days?, lookupTag?, workspace?} and answers the word once; GET never shows a word or its hash.
import { listPartnerWords, makePartnerWord } from "@ziffr/core/showcase-word-api";
import { readLimited } from "@/lib/limited-body";
import { showcaseError, showcaseJson, showcaseRoute } from "@/lib/showcase-api";

type Ctx = { params: Promise<{ name: string }> };

/** Makes a word, with a Showcase Key that holds showcase:words. The word is in this answer and nowhere else. */
export const POST = showcaseRoute<Ctx>("showcase:words", async (actor, req, ctx) => {
  const text = await readLimited(req, 4096);
  if (text === null) return showcaseError(400, "body_too_big", "The request is larger than 4 KB.");
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return showcaseError(400, "bad_json", "The request is not JSON.");
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) return showcaseError(400, "bad_json", "The request is an object.");
  const b = body as Record<string, unknown>;
  const made = await makePartnerWord(actor, (await ctx.params).name, { person: b.person, label: b.label, days: b.days, lookupTag: b.lookupTag, workspace: b.workspace });
  return showcaseJson({ id: made.id, word: made.word, expiresAt: made.expiresAt, person: made.person }, 201);
});

/** Lists the Showcase's words, with a Showcase Key that holds showcase:words. */
export const GET = showcaseRoute<Ctx>("showcase:words", async (actor, _req, ctx) => showcaseJson({ words: await listPartnerWords(actor, (await ctx.params).name) }));
