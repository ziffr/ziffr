// When a Starter Kit's automation flows hold its listing for a person (spec 0142, ticket #3823; GLOSSARY: Starter Kit,
// Marketplace). One fixed rule that the Marketplace calls, beside the flow report it stands on.
// Security: the flows are untrusted. Nothing here calls a flow safe: "not held" means only that nothing was flagged, or
// that nothing differs from a version of the same publisher that a person approved.
import { canonical, flowPayload } from "./flow-facts.js";
import { flowReport, type FlowReport } from "./flow-report.js";

/** One flow as the rule reads it: its file name and exact text. */
type Flow = { file: string; text: string };
/** Whether a person has to look, and the report on each flow. */
export type FlowHold = { held: boolean; reports: ({ file: string } & FlowReport)[] };

// Flags whose words stay the same while what the node does changes: for these the flow's steps must be unchanged too.
const BLIND = new Set(["code", "cannot-tell", "unknown-node"]);

/** What must be the same for an approved flow to pass again: its destinations, its flags and, where a flag cannot show a
 * change, the steps and their wiring. */
function approvalMark({ file, text }: Flow, ziffr?: string[]): { report: FlowReport; mark: string } | null {
  try {
    const flow = JSON.parse(text) as unknown;
    const report = flowReport(flow, file, { ziffr });
    const payload = flowPayload(flow, file);
    const steps = report.flags.some((f) => BLIND.has(f.kind))
      ? { nodes: (payload.nodes as Record<string, unknown>[]).map(({ position: _, id: __, ...node }) => node), connections: payload.connections }
      : null;
    return { report, mark: canonical({ file, reads: report.reads, sends: report.sends, flags: report.flags.map((f) => canonical(f)).sort(), steps }) };
  } catch {
    return null;
  }
}

/**
 * Whether the listing is held. It is when a flow's report flags anything, unless `approved` (the flows of the same
 * publisher's earlier approved version of this Starter Kit, which the caller looks up) held a flow of the same name with
 * exactly the same destinations and flags. A flow that cannot be read holds the listing. `ziffr` names hosts that are
 * this Ziffr besides ziffr.net.
 */
export function heldFlows(flows: Flow[], options: { approved?: Flow[]; ziffr?: string[] } = {}): FlowHold {
  const before = new Set((options.approved ?? []).map((f) => approvalMark(f, options.ziffr)?.mark));
  let held = false;
  const reports: FlowHold["reports"] = [];
  for (const flow of flows) {
    const now = approvalMark(flow, options.ziffr);
    if (!now) held = true;
    else {
      reports.push({ file: flow.file, ...now.report });
      if (now.report.needsPerson && !before.has(now.mark)) held = true;
    }
  }
  return { held, reports };
}
