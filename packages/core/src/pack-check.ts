// Checking a Starter Kit file (GLOSSARY: Developer tools, Pack): what is wrong with it, what it brings, what its installer
// still needs and what it says to assistants. Takes the Actor first.
// Nothing is written and nothing of a Workspace is read: the answer comes from the file alone.
// SECURITY: the file is untrusted and goes through the same checks as any install; the browser gets back only words the
// file itself holds, to be shown as plain text.
import { keptOverview, type KeptOverview } from "@ziffr/pack/comes-from";
import { Forbidden, type Actor } from "./actor";
import { refuseInDemo } from "./demo";
import { checkPack } from "./pack";

/** What a check of a file found. With `problems` the file cannot be added, and the other fields are empty. */
export type PackFileCheck = {
  problems: string[];
  name: string;
  version: string;
  /** What it brings and where its numbers come from; null for a file with problems. */
  overview: KeptOverview | null;
  hierarchies: string[];
  /** The file has a price, so adding it starts a Kit Trial. */
  priced: boolean;
  /** The file's texts aimed at assistants, by where they are. */
  assistantTexts: { path: string; text: string }[];
};

/** Checks a Starter Kit file's text. For a signed-in person who is not a Guest, outside the demo. */
export async function checkPackFile(actor: Actor, text: unknown): Promise<PackFileCheck> {
  refuseInDemo(actor);
  if (actor.key || actor.role === "guest") throw new Forbidden("Checking Starter Kits is for people who use the Workspace.");
  const res = checkPack(typeof text === "string" ? text : "");
  if (!res.ok) return { problems: res.problems.map((p) => `${p.path ? `${p.path}: ` : ""}${p.message}`), name: "", version: "", overview: null, hierarchies: [], priced: false, assistantTexts: [] };
  const { pack } = res;
  return {
    problems: [],
    name: pack.name,
    version: pack.version,
    overview: keptOverview(pack),
    hierarchies: (pack.hierarchies ?? []).map((h) => h.name),
    priced: Boolean(pack.price),
    assistantTexts: res.assistantTexts.map(({ path, text: t }) => ({ path, text: t })),
  };
}
