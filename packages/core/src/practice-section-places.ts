// Where the Sections and cards of the demo's dashboards go (GLOSSARY: Section, Practice Workspace): as the demo has them after
// its seed and the Starter Kits' dashboards, with each card named by its kind and its Metric's name (a copy keeps names, not slugs).
// Held here and not read from the demo: a refilled demo lacks the role dashboards until the next Demo Reset, while older copies have
// them. practice-sections.db.test.ts fails when this and the demo differ.

/** A card: its kind, its first Metric's name ("" for none), then x, y, width and height. */
export type CardPlace = readonly [template: string, metric: string, x: number, y: number, w: number, h: number];
/** A Section heading: its title, its row, and whether it starts folded. Each is one row high and as wide as the dashboard. */
export type SectionPlace = readonly [title: string, y: number, folded?: true];

/** The eight dashboards of the demo that have Sections, by name. */
export const PRACTICE_SECTION_PLACES: Readonly<Record<string, { sections: readonly SectionPlace[]; cards: readonly CardPlace[] }>> = {
  "Goals": {
    sections: [["Where we stand", 0], ["Needs attention", 9], ["Over time", 18], ["Each Goal", 27, true]],
    cards: [
      ["goals-overview", "", 0, 1, 6, 8],
      ["goals-changes", "", 6, 1, 6, 8],
      ["goals-below-target", "", 0, 10, 6, 8],
      ["goals-check-ins", "", 6, 10, 6, 8],
      ["goals-then-now", "", 0, 19, 6, 8],
      ["goals-heatmap", "", 6, 19, 6, 8],
      ["goal", "Team health check", 0, 28, 4, 6],
      ["goal", "Project confidence", 4, 28, 4, 6],
      ["goal", "Sprint goal met", 8, 28, 4, 6],
      ["goal", "Customer satisfaction", 0, 34, 4, 6],
      ["goal", "Onboarding experience", 4, 34, 4, 6],
    ],
  },
  "Monthly overview": {
    sections: [["This month", 0], ["Detail", 5]],
    cards: [
      ["number", "Revenue", 0, 1, 3, 4],
      ["number", "Margin", 3, 1, 3, 4],
      ["gauge", "Cost", 6, 1, 3, 4],
      ["number", "Support tickets", 9, 1, 3, 4],
      ["line", "Cost", 0, 6, 8, 7],
      ["table", "Revenue", 8, 6, 4, 7],
    ],
  },
  "Finance monthly": {
    sections: [["This month", 0], ["Over the months", 5], ["Against target", 18], ["Goal", 37]],
    cards: [
      ["number", "Revenue", 0, 1, 3, 4],
      ["gauge", "Gross margin", 3, 1, 3, 4],
      ["number", "Net result", 6, 1, 3, 4],
      ["number", "Cash balance", 9, 1, 3, 4],
      ["line", "Revenue", 0, 6, 8, 6],
      ["number", "Overdue invoices", 8, 6, 4, 6],
      ["bars", "Operating costs", 0, 12, 12, 6],
      ["variance-table", "Revenue", 0, 19, 12, 9],
      ["streak", "Gross margin", 0, 28, 6, 9],
      ["running-total", "Revenue", 6, 28, 6, 9],
      ["goal", "Enough cash for the months ahead", 0, 38, 6, 6],
    ],
  },
  "Sales monthly": {
    sections: [["This month", 0], ["Over the months", 5], ["Goal", 18]],
    cards: [
      ["number", "Deals won", 0, 1, 3, 4],
      ["number", "Closed-won value", 3, 1, 3, 4],
      ["gauge", "Win rate", 6, 1, 3, 4],
      ["number", "Pipeline value", 9, 1, 3, 4],
      ["line", "Closed-won value", 0, 6, 8, 6],
      ["number", "Sales cycle", 8, 6, 4, 6],
      ["bars", "New leads", 0, 12, 12, 6],
      ["goal", "Enough in the pipeline for next quarter", 0, 19, 6, 6],
    ],
  },
  "Weekly forecast meeting": {
    sections: [["This quarter", 0], ["Week by week", 9], ["Coverage and commit", 22], ["Goal", 30]],
    cards: [
      ["number", "Team commit", 0, 1, 3, 4],
      ["number", "Quota", 3, 1, 3, 4],
      ["number", "Commit gap to quota", 6, 1, 3, 4],
      ["number", "Pipeline coverage", 9, 1, 3, 4],
      ["number", "Team best case", 0, 5, 4, 4],
      ["number", "Team closed this quarter", 4, 5, 4, 4],
      ["number", "Team pipeline value", 8, 5, 4, 4],
      ["line", "Commit as share of quota", 0, 10, 12, 6],
      ["line", "Team commit", 0, 16, 6, 6],
      ["line", "Team best case", 6, 16, 6, 6],
      ["line", "Pipeline coverage", 0, 23, 6, 7],
      ["progress", "Commit, North", 6, 23, 6, 7],
      ["goal", "The quarter is on track", 0, 31, 6, 6],
    ],
  },
  "Operations weekly": {
    sections: [["This week", 0], ["Shipping", 5], ["Production", 12], ["Goal", 19]],
    cards: [
      ["number", "Orders shipped", 0, 1, 3, 4],
      ["gauge", "On-time delivery", 3, 1, 3, 4],
      ["number", "Order backlog", 6, 1, 3, 4],
      ["gauge", "Defect rate", 9, 1, 3, 4],
      ["line", "Orders shipped", 0, 6, 8, 6],
      ["number", "Downtime", 8, 6, 4, 6],
      ["bars", "Units produced", 0, 13, 12, 6],
      ["goal", "Ready for the coming weeks", 0, 20, 6, 6],
    ],
  },
  "Support weekly": {
    sections: [["Right now", 0], ["Over the weeks", 5], ["Tickets in and out", 12], ["Goal", 19]],
    cards: [
      ["number", "Open tickets", 0, 1, 3, 4],
      ["number", "First response time", 3, 1, 3, 4],
      ["gauge", "Customer satisfaction", 6, 1, 3, 4],
      ["number", "Tickets open over 7 days", 9, 1, 3, 4],
      ["line", "Open tickets", 0, 6, 6, 6],
      ["line", "First response time", 6, 6, 6, 6],
      ["bars", "Support tickets", 0, 13, 6, 6],
      ["bars", "Tickets closed", 6, 13, 6, 6],
      ["goal", "Customers get help in good time", 0, 20, 6, 6],
    ],
  },
  "People monthly": {
    sections: [["This month", 0], ["Team over time", 5], ["Goal", 18]],
    cards: [
      ["number", "Headcount", 0, 1, 3, 4],
      ["number", "Hires", 3, 1, 3, 4],
      ["number", "Leavers", 6, 1, 3, 4],
      ["number", "Attrition rate", 9, 1, 3, 4],
      ["line", "Headcount", 0, 6, 6, 6],
      ["gauge", "Absence rate", 6, 6, 3, 6],
      ["number", "Open roles", 9, 6, 3, 6],
      ["bars", "Leavers", 0, 12, 12, 6],
      ["goal", "The team is doing well", 0, 19, 6, 6],
    ],
  },
};

/** A dashboard's places as they were before cards of these kinds were added: those sit below the others, under a heading of their own,
 * so nothing else moves. */
function before(name: string, added: string[]) {
  const { sections, cards } = PRACTICE_SECTION_PLACES[name]!;
  const from = Math.min(...cards.filter(([template]) => added.includes(template)).map((c) => c[3]));
  return { sections: sections.filter(([, y]) => y < from - 1), cards: cards.filter(([template]) => !added.includes(template)) };
}

/** The places of dashboards that have had cards added since: an older copy still holds only the earlier cards. First the copies
 * from before the Goal tiles, then "Finance monthly" from before its comparisons too. */
export const PRACTICE_EARLIER_PLACES: readonly (typeof PRACTICE_SECTION_PLACES)[] = [
  Object.fromEntries(Object.keys(PRACTICE_SECTION_PLACES).filter((n) => PRACTICE_SECTION_PLACES[n]!.sections.some(([title]) => title === "Goal")).map((n) => [n, before(n, ["goal"])])),
  { "Finance monthly": before("Finance monthly", ["goal", "variance-table", "streak", "running-total"]) },
];
