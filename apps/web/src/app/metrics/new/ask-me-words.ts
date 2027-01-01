// The words beside "Ask me now, when I save" on New metric (GLOSSARY: Submitter, Prompt, Workflow): where the request goes
// and, unticked, when the first one would otherwise come.

/** What the words need: the person's own proven address, the ways a request reaches them, and each Workflow's next day. */
export type AskMe = { email: string | null; ways: string[]; workflowId: string; workflows: { id: number; name: string; asks?: string | null }[] };

const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });

/** One or two sentences for the ticked or unticked choice, with the Workflow chosen in the form ("" for none). */
export function askMeWords({ email, ways, workflows }: AskMe, now: boolean, workflowId: string): string {
  if (now) {
    const to = email ? ` (your address: ${email})` : "";
    return `A request goes to you ${ways.length ? `by ${ways.join(" and ")}` : "by chat or mail"}${to}.`;
  }
  const w = workflows.find((x) => String(x.id) === workflowId);
  if (!w) return "Nothing is sent to you now. This Metric has no Workflow, so Ziffr will not ask you by itself.";
  return `Nothing is sent to you now.${w.asks ? ` The first request comes on ${day(w.asks)}.` : ""}`;
}
