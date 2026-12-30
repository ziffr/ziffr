// The flows sent beside a Starter Kit (spec 0005; GLOSSARY: Starter Kit, Kit Offer): checked and bounded before they are kept
// with an offer. Security: untrusted input. The names are held to the kit check's pattern, the sizes to
// its limits, and every flow passes the same check as in the kit's folder: no credential, secret or private address.
import { checkKit, flowHash, flowPayload, flowReport, flowSummary, KIT_LIMITS, type FlowReport, type FlowSummary } from "@ziffr/pack";
import { flowProblem } from "@ziffr/pack/kit-check";

/** The most bytes all flows of one kit may have together. */
const MAX_FLOW_BYTES = 2 * 1024 * 1024;

/** One flow as kept: its file name under flows/, the text of exactly what is shown, hashed, installed and downloaded, and its hash. */
export type StoredFlow = { file: string; text: string; hash: string };
/** One flow as shown: what it is and does, never its text. */
export type ShownFlow = FlowSummary & { file: string; hash: string; report: FlowReport };

/** The flows `{"name.json": object or text}` of a kit, checked with its pack.json; null when there are none. */
export async function checkedFlows(pack: string, input: unknown): Promise<StoredFlow[] | null> {
  const entries = flowEntries(input);
  if (!entries) return null;
  const files = entries.map(([f, t]) => [f, withoutStackIds(t)] as const);
  const checked = checkKit({ "pack.json": pack, ...Object.fromEntries(files.map(([f, t]) => [`flows/${f}`, t])) });
  if (!checked.ok) {
    const p = checked.problems[0];
    throw new Error(`The kit cannot be taken: ${p.file} ${p.path ? `${p.path} ` : ""}${p.message}`);
  }
  return reported(files);
}

/**
 * A flow as exported from n8n (and as Ziffr's own templates are) without what only means something on the stack it was
 * built on or downloaded to: its tags, and each node's login reference and web address id. None is ever installed, so they
 * are dropped before the check instead of refusing the offer. Nothing else is touched: a secret, pinned data, a private
 * address or a Metric or Workspace name behind the flow's name is still refused.
 */
function withoutStackIds(text: string): string {
  try {
    const flow = JSON.parse(text) as { nodes?: unknown; tags?: unknown } | null;
    let dropped = !!flow && typeof flow === "object" && "tags" in flow && delete flow.tags;
    for (const node of Array.isArray(flow?.nodes) ? (flow.nodes as unknown[]) : []) {
      if (!node || typeof node !== "object") continue;
      for (const key of ["credentials", "webhookId"] as const) if (key in node) dropped = delete (node as Record<string, unknown>)[key] || dropped;
    }
    return dropped ? JSON.stringify(flow) : text;
  } catch {
    return text; // Not JSON, or nested too deeply: the check says so.
  }
}

/** The flows `{"name.json": text}` a publisher attaches to a Starter Kit, each held to the kit check's flow rules; the
 * Starter Kit file is checked on its own where it is published. Empty when there are none. */
export async function attachedFlows(input: unknown): Promise<StoredFlow[]> {
  const files = flowEntries(input);
  if (!files) return [];
  const wrong = flowProblem(files.map(([file, text]) => ({ file, text })));
  if (wrong) throw new Error(`The flows cannot be taken: ${wrong.file} ${wrong.path ? `${wrong.path} ` : ""}${wrong.message}`);
  return reported(files);
}

/** The names and texts of `{"name.json": object or text}`, held to the limits before anything is parsed. */
export function flowEntries(input: unknown, maxName = 85): (readonly [string, string])[] | null {
  if (input === undefined || input === null) return null;
  if (typeof input !== "object" || Array.isArray(input)) throw new Error('"flows" is an object of file name and flow, such as {"weekly.json": …}.');
  const entries = Object.entries(input as Record<string, unknown>);
  if (!entries.length) return null;
  if (entries.length > KIT_LIMITS.flows) throw new Error(`A kit holds at most ${KIT_LIMITS.flows} flows.`);
  let bytes = 0;
  const files = entries.map(([file, flow]) => {
    if (file.includes("/") || !file.endsWith(".json") || file.length > maxName) throw new Error("A flow's file name ends with .json and holds no folder.");
    let text: string;
    try {
      text = typeof flow === "string" ? flow : JSON.stringify(flow) ?? "";
    } catch {
      throw new Error("A flow is nested too deeply.");
    }
    bytes += new TextEncoder().encode(text).length;
    return [file, text] as const;
  });
  if (bytes > MAX_FLOW_BYTES) throw new Error(`The flows of a kit may have ${MAX_FLOW_BYTES / 1024 / 1024} MB together.`);
  return files;
}

async function reported(files: (readonly [string, string])[]): Promise<StoredFlow[]> {
  // A flow whose report cannot be made is refused here, not met by whoever is shown the offer.
  for (const [file, text] of files) {
    try {
      flowReport(JSON.parse(text), file);
    } catch {
      throw new Error("A flow cannot be read for its report.");
    }
  }
  return storedFlows(files);
}

/** Checked flows (name and text) as they are kept: what would be installed, hashed, and held to the limits. */
export async function storedFlows(files: (readonly [string, string])[]): Promise<StoredFlow[]> {
  const stored = await Promise.all([...files].sort(([a], [b]) => a.localeCompare(b)).map(async ([file, sent]) => {
    // Kept as what would be installed, never as sent: fields that are left out of an install are left out of the download too.
    const kept = flowPayload(JSON.parse(sent), file);
    return { file, text: JSON.stringify(kept), hash: await flowHash(kept, file) };
  }));
  // What is kept is held to the limits too, before the database: what an install adds can make it longer than what was sent.
  const sizes = stored.map((f) => new TextEncoder().encode(f.text).length);
  if (sizes.some((n) => n > KIT_LIMITS.flowBytes)) throw new Error(`A flow may have ${KIT_LIMITS.flowBytes / 1024} KB.`);
  if (sizes.reduce((a, b) => a + b, 0) > MAX_FLOW_BYTES) throw new Error(`The flows of a kit may have ${MAX_FLOW_BYTES / 1024 / 1024} MB together.`);
  return stored;
}

// The host of this Installation's own address, so that a self-hosted Ziffr is named as Ziffr in a report.
function ownHosts(): string[] {
  try {
    return [new URL(process.env.ZIFFR_SITE_URL ?? "").hostname];
  } catch {
    return [];
  }
}

/** What a person is shown of kept flows. */
export const shownFlows = (flows: StoredFlow[] | null): ShownFlow[] => (flows ?? []).map((f) => {
  const flow: unknown = JSON.parse(f.text);
  return { file: f.file, hash: f.hash, ...flowSummary(flow, f.file), report: flowReport(flow, f.file, { ziffr: ownHosts() }) };
});
