// The two tiers of the Showcase skill text (GLOSSARY: Showcase File, Showcase Key, Showcase Partner; issue #2812). Everyone gets the
// basic text packaged with the kit. A standard Showcase Key of a Partner (never an ephemeral CI key) gets the richer Partner text, which is
// NOT in this repository: the operator writes it as a plain markdown file in the app container and names it in the Installation setting
// ZIFFR_SHOWCASE_SKILL_FILE (the environment variable of the same name is the fallback). If the file is absent, unreadable, too big or not
// text, the basic text is served and the answer says which tier it is and why not the richer one.
// SECURITY: the file is the operator's, so only its size and shape are checked; the only untrusted input is the key. The text is read
// fresh on every call (no server-side cache) and every fetch by a key is written to the Installation audit as key prefix, Partner, tier
// and version digest, never the text.
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, statSync } from "node:fs";
import { SKILL_TEXT, SKILL_VERSION } from "@ziffr/showcase";
import { db } from "./db";
import { auditWords, recordInstallationEvent } from "./installation-admins";
import type { ShowcaseKeyAuth } from "./showcase-keys";

/** The most bytes of the richer text the server serves. */
export const RICH_SKILL_MAX_BYTES = 100_000;
/** The Installation setting that names the file with the richer text. */
export const SKILL_FILE_SETTING = "ZIFFR_SHOWCASE_SKILL_FILE";

/** Which text was served. */
export type SkillTier = "basic" | "partner";
/** What the skill route answers: the text, its version (a digest of the text), the tier and, for the basic tier, why not richer. */
export type SkillAnswer = { version: string; text: string; tier: SkillTier; why?: string };

const NO_KEY_REASON = "The richer text is for a registered Partner's own Showcase Key.";

/** Reads the richer text from `path`; says why not when it cannot be used. Pure of the database. */
export function readRichSkill(path: string | null | undefined): { text: string } | { why: string } {
  if (!path || typeof path !== "string" || path.length > 500) return { why: "This server has no richer text set up." };
  try {
    // A link is refused: the file must be a plain file the operator put there, not a pointer to somewhere else.
    if (!lstatSync(path).isFile()) return { why: "The richer text file is not a regular file." };
    const st = statSync(path);
    if (st.size === 0) return { why: "The richer text file is empty." };
    if (st.size > RICH_SKILL_MAX_BYTES) return { why: `The richer text file is larger than ${RICH_SKILL_MAX_BYTES / 1000} KB.` };
    const bytes = readFileSync(path);
    if (bytes.length > RICH_SKILL_MAX_BYTES) return { why: `The richer text file is larger than ${RICH_SKILL_MAX_BYTES / 1000} KB.` };
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      return { why: "The richer text file is not text." };
    }
    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text) || text.trim().length === 0) return { why: "The richer text file is not text." };
    return { text };
  } catch {
    return { why: "The richer text file could not be read." };
  }
}

/** A version for a text: ten hex characters of its SHA-256. */
export const skillDigest = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 10);

async function skillFilePath(): Promise<string | null> {
  const { data } = await db().from("installation_settings").select("value").eq("name", SKILL_FILE_SETTING).maybeSingle();
  const v = String(data?.value ?? process.env[SKILL_FILE_SETTING] ?? "").trim();
  return v === "" ? null : v;
}

/** The skill text this key gets, and a line in the Installation audit. Called once the key is right, holds showcase:read and is within its limit. */
export async function showcaseSkillFor(auth: Pick<ShowcaseKeyAuth, "prefix" | "partnerSlug" | "personId" | "kind">): Promise<SkillAnswer> {
  let answer: SkillAnswer;
  if (auth.kind === "ephemeral") {
    answer = { version: SKILL_VERSION, text: SKILL_TEXT, tier: "basic", why: "A key made for a pipeline gets the basic text. " + NO_KEY_REASON };
  } else {
    let rich: ReturnType<typeof readRichSkill>;
    try { rich = readRichSkill(await skillFilePath()); } catch { rich = { why: "This server has no richer text set up." }; }
    answer = "text" in rich ? { version: skillDigest(rich.text), text: rich.text, tier: "partner" } : { version: SKILL_VERSION, text: SKILL_TEXT, tier: "basic", why: rich.why };
  }
  await recordInstallationEvent(auth.personId, "showcase.skill_read", auditWords(`${auth.partnerSlug}/${auth.prefix} ${answer.tier} ${answer.version}`));
  return answer;
}
