// The guided tour of Demo Mode (GLOSSARY: Demo Mode, Home): its steps, in one place. Home's next-step card leads through
// them (the floating tour widget is gone). Pure data, so a client component may import it.

/** One step of the tour: where it goes, its name and what to do there. */
export type TourStep = { href: string; title: string; body: string };

/** The demo changes nothing, so the tour reads first and only then tries what the demo will refuse (#528). Where visitors may change
 * the demo (spec 0051) the steps that enter a value or define a Metric say it works. */
const MEMBER_STEPS: TourStep[] = [
  { href: "/dashboards", title: "Look at a dashboard", body: "Open the Monthly overview and click a number to see its history. Open a widget’s menu → Change view." },
  { href: "/dashboards", title: "See what others see", body: "Switch “Viewing as” to Anna, then to the Guest, and watch what each can open. Roles decide it." },
  { href: "/analyze", title: "Analyze", body: "Pick Cost, then “What affects it?”, and look at what it finds. Keep the answer with “Keep on a Dashboard”." },
  { href: "/decks", title: "Open a deck", body: "Open the board update and click through its slides. Its numbers are live." },
  { href: "/connectors/coming-in/replies", title: "Capture a value", body: "Answer Anna’s Slack Prompt with a number. Send a second one and watch how the period's value is made." },
  { href: "/metrics/new", title: "Define a metric", body: "Pick “Customer satisfaction” from the examples and, in the last step, choose who reports it. The demo won’t save it: that is what a trial is for." },
];

/** The steps' words where visitors may change the demo: what the last steps do now works, and is shared until the demo starts fresh. */
const CHANGES_WORDS: Record<string, string> = {
  "Capture a value": "Answer Anna’s Slack Prompt with a number: it is recorded, and the dashboard moves. Send a second one and watch how the period's value is made.",
  "Define a metric": "Pick “Customer satisfaction” from the examples and, in the last step, choose who reports it. The Metric is saved, and everyone in the demo sees it until the demo starts fresh.",
  "Submit a value": "Open a metric you submit and record its latest value, or answer the Prompt you get. Everyone in the demo sees it until the demo starts fresh.",
};

/** A Guest creates nothing (GLOSSARY: Workspace Role), so their tour only looks at what is shared with them. */
const GUEST_STEPS: TourStep[] = [
  { href: "/dashboards", title: "Look at what is shared", body: "Open a dashboard that was shared with you and click a number to see its history." },
  { href: "/metrics", title: "Submit a value", body: "Open a metric you submit and record its latest value, or answer the Prompt you get." },
  { href: "/schedule", title: "Answer a question", body: "Questions and tasks waiting for you are in Schedule. Reply there." },
];

/** The steps for this visitor: a Guest's own, and where visitors may change the demo, the words that say it works. */
export function tourSteps(guest: boolean, changes: boolean): TourStep[] {
  const base = guest ? GUEST_STEPS : MEMBER_STEPS;
  return changes ? base.map((s) => ({ ...s, body: CHANGES_WORDS[s.title] ?? s.body })) : base;
}

/** The browser's key for what the visitor ticked off (one for a Guest, one for the rest). */
export function tourKey(guest: boolean): string {
  return guest ? "ziffr-tour-v4-guest" : "ziffr-tour-v4";
}
