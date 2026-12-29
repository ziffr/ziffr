// The automation flows that travel beside a Starter Kit file (spec 0142; GLOSSARY: Starter Kit, Marketplace): the file
// lists each by name and SHA-256 (`ziffr.pack/9`), so the Marketplace's signature over the file covers them. This checks
// the texts that travel against that list. Node only, as it hashes.
// Security: the file and the flows are untrusted. The set must match exactly, sizes are held before anything is hashed
// or parsed, and each flow passes the kit check's rules (no credentials, no run data, no secret, no personal address).
import { createHash } from "node:crypto";
import { isWholeText } from "./file-text.js";
import { checkKit } from "./kit-check.js";
import { PACK_FLOW_LIMITS, type Pack, type PackFlowRef } from "./pack.js";

/** One flow as it travels: its name under flows/ and its exact text. */
export type CarriedFlow = { file: string; text: string };

/** The most UTF-8 bytes the travelling flows take as JSON, where escaping can double them. */
export const CARRIED_FLOWS_BYTES = PACK_FLOW_LIMITS.totalBytes * 2 + 4_096;

/** The entry a Starter Kit file lists for one flow. */
export const flowRef = ({ file, text }: CarriedFlow): PackFlowRef => ({ file, sha256: createHash("sha256").update(text).digest("hex") });

/** Holds the flows that travelled beside `packText` to the list in the Pack: none for a Pack that lists none, else
 * exactly those listed, each with its SHA-256 and within the limits. Answers them in the list's order, or why not. */
export function checkCarriedFlows(packText: string, pack: Pack, carried: unknown): { ok: true; flows: CarriedFlow[] } | { ok: false; problem: string } {
  const refuse = (problem: string) => ({ ok: false as const, problem });
  const listed = pack.flows ?? [];
  if (carried === undefined || carried === null) return listed.length ? refuse("The Starter Kit lists flows, but none came with it.") : { ok: true, flows: [] };
  if (!Array.isArray(carried) || carried.length > PACK_FLOW_LIMITS.flows) return refuse(`At most ${PACK_FLOW_LIMITS.flows} flows travel with a Starter Kit.`);
  if (carried.length !== listed.length) return refuse("The flows that came with the Starter Kit are not the ones it lists.");
  const given = new Map<string, string>();
  let total = 0;
  for (const entry of carried) {
    const { file, text } = (entry && typeof entry === "object" ? entry : {}) as { file?: unknown; text?: unknown };
    if (typeof file !== "string" || typeof text !== "string" || given.has(file) || !isWholeText(text)) return refuse("A flow that came with the Starter Kit is not a named text.");
    const bytes = text.length > PACK_FLOW_LIMITS.fileBytes ? Infinity : new TextEncoder().encode(text).length;
    total += bytes;
    if (bytes > PACK_FLOW_LIMITS.fileBytes || total > PACK_FLOW_LIMITS.totalBytes) return refuse("The flows are too large.");
    given.set(file, text);
  }
  const flows: CarriedFlow[] = [];
  for (const ref of listed) {
    const text = given.get(ref.file);
    if (text === undefined || flowRef({ file: ref.file, text }).sha256 !== ref.sha256) return refuse("The flows that came with the Starter Kit are not the ones it lists.");
    flows.push({ file: ref.file, text });
  }
  if (flows.length) {
    const checked = checkKit({ "pack.json": packText, ...Object.fromEntries(flows.map((f) => [`flows/${f.file}`, f.text])) });
    // Only what is wrong with a flow: the Pack file itself is held to its own checks by whoever read it.
    const wrong = checked.ok ? undefined : checked.problems.find((p) => p.file !== "pack.json");
    if (wrong) return refuse(`${wrong.file}: ${wrong.path ? `${wrong.path} ` : ""}${wrong.message}`);
  }
  return { ok: true, flows };
}
