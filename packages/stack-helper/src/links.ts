// The link file of a target (spec 0142, ticket #3812; GLOSSARY: Feed, Metric, Automation): which development Metric and
// automation is which live one there, and each Feed's Metrics, figures, schedule and template. It lives in the
// developer's folder and holds no key, value or sign-in: its shape allows none.
import { existsSync } from "node:fs";
import { z } from "zod";
import { inFolder, readJson, writeJson } from "./files.js";
import { looksSecret } from "./redact.js";

const slug = z.string().regex(/^[a-z0-9][a-z0-9-]{0,99}$/, "A Metric's slug.");
const words = z.string().trim().min(1).max(200);
/** An automation's key: the id of the development automation, or `template:` and the file's name. */
export const AUTOMATION_KEY = /^(template:)?[A-Za-z0-9_-]{1,100}$/;

/** A Feed as it should be on the target. Claiming one (feeds.ts) adds its name and template. */
export const feedLink = z.object({
  name: words,
  metrics: z.array(z.object({ slug, figure: words }).strict()).max(50),
  schedule: words.optional(),
  template: words.optional(),
}).strict();

const shape = z.object({
  target: z.string(),
  metrics: z.array(z.object({ from: slug, to: slug }).strict()).max(2000),
  automations: z.array(z.object({ key: z.string().regex(AUTOMATION_KEY), name: words, id: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/), written: z.string().regex(/^[0-9a-f]{24}$/).optional() }).strict()).max(500),
  feeds: z.array(feedLink).max(200),
}).strict();

/** The content of a link file. */
export type Links = z.infer<typeof shape>;

const linkPath = (folder: string, target: string) => inFolder(folder, `links/${target}.json`);

/** A target's link file, empty when there is none yet. */
export function readLinks(folder: string, target: string): Links {
  const path = linkPath(folder, target);
  if (!existsSync(path)) return { target, metrics: [], automations: [], feeds: [] };
  const parsed = shape.safeParse(readJson(path));
  if (!parsed.success) throw new Error(`${path} is not a link file (${parsed.error.issues.map((i) => i.path.join(".")).join(", ")}).`);
  return parsed.data;
}

/** Refuses a string that looks like a key, wherever it is. */
function assertNoSecret(value: unknown, name: string): void {
  // `key` is an automation's id and `written` a fingerprint, both made by the helper's own rules.
  if (typeof value === "string" && name !== "key" && name !== "written" && looksSecret(name, value)) throw new Error("A link file holds no key or sign-in.");
  if (value && typeof value === "object") for (const [k, x] of Object.entries(value)) assertNoSecret(x, k);
}

/** Writes a target's link file, refusing anything in it that looks like a key. */
export function writeLinks(folder: string, links: Links): void {
  const value = shape.parse(links);
  assertNoSecret(value, "");
  writeJson(linkPath(folder, value.target), value);
}
