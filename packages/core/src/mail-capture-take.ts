// Giving an email's words to Quick add and wording what came of them (spec 0077, "Capture"; GLOSSARY: Quick add), for a
// mail the provider vouched for (mail-capture.ts) and for one its sender confirmed (held-replies.ts).
// Visibility: the words come from the capture's outcome, which names only what the sender may be told. A link to a
// Metric goes in only where that person may open it and undo there.
import type { Actor } from "./actor";
import { captureValue, type CapturedPart } from "./capture";
import { captureAnswer } from "./capture-words";
import { linkTo } from "./deliveries";
import { formatValue } from "./format";
import { submissionEffects, type SubmissionEffects } from "./submissions";
import { undoOffers } from "./undo-offer";
import { getMetrics } from "./workspace-data";
import { numberStyleOf } from "./workspace-settings";

/** What came of an email's words: whether any value went in, what to say, and the one page to open for it. */
export type TakenCapture = { went: boolean; text: string; link?: string };

const went = (p: CapturedPart) => p.kind === "recorded" || p.kind === "proposed";

/** Captures the words as the actor's, sent by email from `address` (their address on file). */
export async function takeCapture(actor: Actor, words: string, address: string, effects: SubmissionEffects = submissionEffects): Promise<TakenCapture> {
  const { parts } = await captureValue(actor, { message: words, source: "mail", sender: address }, effects);
  const [metrics, style] = await Promise.all([getMetrics(actor.workspaceId), numberStyleOf(actor.workspaceId)]);
  const bySlug = new Map(metrics.map((m) => [m.slug, m]));
  const format = (slug: string, value: number) => {
    const m = bySlug.get(slug);
    return m ? formatValue(m, value, style) : String(value);
  };
  const said: string[] = [];
  const links = new Map<string, string>();
  for (const part of parts) {
    const { text, choices, undo } = captureAnswer(part, format);
    // An email has no buttons: the choices are named, and the value is sent again.
    const more = choices.length
      ? `\nThe choices: ${choices.map((c) => c.label).join("; ")}.\nSend this value again in a new email to your Ziffr address, ${part.kind === "which_period" ? "with the period" : "with the full name of the Metric"}.`
      : "";
    said.push(text + more);
    const metric = undo ? bySlug.get(undo.metric) : undefined;
    // The value is in: a link that cannot be worked out is left out, never turned into a failure.
    if (undo && metric && (await undoOffers(actor, metric.id, undo.period).catch(() => [])).length) links.set(metric.name, linkTo(`/metrics/${metric.slug}`));
  }
  const open = [...links].map(([name, url]) => `To undo, open ${name} in Ziffr:\n${url}`);
  return { went: parts.some(went), text: [...said, ...open].join("\n\n"), ...(links.size === 1 ? { link: [...links.values()][0] } : {}) };
}
