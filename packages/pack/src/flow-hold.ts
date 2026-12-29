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

/** What must be the same for an approved flow to pass again: its destinations and flags and, for a flagged flow, the
 * steps, their wiring and the settings as installed. A flag's words cannot show who a mail goes to or which document is
 * written, so only an unchanged flagged flow passes. */
function approvalMark({ file, text }: Flow, ziffr?: string[]): { report: FlowReport; mark: string } | null {
  try {
    const flow = JSON.parse(text) as unknown;
    const report = flowReport(flow, file, { ziffr });
    const payload = flowPayload(flow, file);
    // Where a node stands and its id change nothing it does.
    const bare = (node: Record<string, unknown>) => Object.fromEntries(Object.entries(node).filter(([key]) => key !== "position" && key !== "id"));
    const steps = report.needsPerson ? { nodes: (payload.nodes as Record<string, unknown>[]).map(bare), connections: payload.connections, settings: payload.settings } : null;
    return { report, mark: canonical({ file, reads: report.reads, sends: report.sends, flags: report.flags.map((f) => canonical(f)).sort(), steps }) };
  } catch {
    return null;
  }
}

/**
 * Whether the listing is held. It is when a flow's report flags anything, unless `approved` (the flows of the same
 * publisher's earlier approved version of this Starter Kit, which the caller looks up) held the same flagged flow: same name,
 * destinations, flags, steps, wiring and settings. A flow that cannot be read holds the listing. `ziffr` names hosts that are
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
