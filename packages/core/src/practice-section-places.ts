// Where the Sections and cards of the demo's dashboards go (GLOSSARY: Section, Practice Workspace): the places of migration
// 20271244000000_finance_section_places.sql, with each card named by its kind and its Metric's name (a copy keeps names, not slugs).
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
    sections: [["Result", 0], ["Cash and costs", 29]],
    cards: [
      ["number", "Revenue", 0, 1, 4, 4],
      ["gauge", "Gross margin", 4, 1, 4, 4],
      ["number", "Net result", 8, 1, 4, 4],
      ["line", "Revenue", 0, 5, 12, 6],
      ["variance-table", "Revenue", 0, 11, 12, 9],
      ["streak", "Gross margin", 0, 20, 6, 9],
      ["running-total", "Revenue", 6, 20, 6, 9],
      ["number", "Cash balance", 0, 30, 6, 4],
      ["number", "Overdue invoices", 6, 30, 6, 4],
      ["bars", "Operating costs", 0, 34, 12, 6],
    ],
  },
  "Sales monthly": {
    sections: [["Closed", 0], ["Coming", 11]],
    cards: [
      ["number", "Deals won", 0, 1, 4, 4],
      ["number", "Closed-won value", 4, 1, 4, 4],
      ["gauge", "Win rate", 8, 1, 4, 4],
      ["line", "Closed-won value", 0, 5, 8, 6],
      ["number", "Sales cycle", 8, 5, 4, 6],
      ["number", "Pipeline value", 0, 12, 4, 6],
      ["bars", "New leads", 4, 12, 8, 6],
    ],
  },
  "Weekly forecast meeting": {
    sections: [["Will we make the quarter?", 0], ["What could close it", 9], ["How the forecast moved", 14, true]],
    cards: [
      ["number", "Team commit", 0, 1, 3, 4],
      ["number", "Quota", 3, 1, 3, 4],
      ["number", "Commit gap to quota", 6, 1, 3, 4],
      ["number", "Team closed this quarter", 9, 1, 3, 4],
      ["progress", "Commit, North", 0, 5, 12, 4],
      ["number", "Team best case", 0, 10, 4, 4],
      ["number", "Team pipeline value", 4, 10, 4, 4],
      ["number", "Pipeline coverage", 8, 10, 4, 4],
      ["line", "Commit as share of quota", 0, 15, 12, 6],
      ["line", "Team commit", 0, 21, 6, 6],
      ["line", "Team best case", 6, 21, 6, 6],
      ["line", "Pipeline coverage", 0, 27, 12, 7],
    ],
  },
  "Operations weekly": {
    sections: [["Delivering", 0], ["Production", 11]],
    cards: [
      ["number", "Orders shipped", 0, 1, 4, 4],
      ["gauge", "On-time delivery", 4, 1, 4, 4],
      ["number", "Order backlog", 8, 1, 4, 4],
      ["line", "Orders shipped", 0, 5, 12, 6],
      ["gauge", "Defect rate", 0, 12, 6, 4],
      ["number", "Downtime", 6, 12, 6, 4],
      ["bars", "Units produced", 0, 16, 12, 6],
    ],
  },
  "Support weekly": {
    sections: [["Right now", 0], ["Trend", 5]],
    cards: [
      ["number", "Open tickets", 0, 1, 3, 4],
      ["number", "First response time", 3, 1, 3, 4],
      ["gauge", "Customer satisfaction", 6, 1, 3, 4],
      ["number", "Tickets open over 7 days", 9, 1, 3, 4],
      ["line", "Open tickets", 0, 6, 6, 6],
      ["line", "First response time", 6, 6, 6, 6],
      ["bars", "Support tickets", 0, 12, 6, 6],
      ["bars", "Tickets closed", 6, 12, 6, 6],
    ],
  },
  "People monthly": {
    sections: [["Team", 0], ["Keeping people", 11]],
    cards: [
      ["number", "Headcount", 0, 1, 4, 4],
      ["number", "Hires", 4, 1, 4, 4],
      ["number", "Open roles", 8, 1, 4, 4],
      ["line", "Headcount", 0, 5, 12, 6],
      ["number", "Leavers", 0, 12, 4, 4],
      ["number", "Attrition rate", 4, 12, 4, 4],
      ["gauge", "Absence rate", 8, 12, 4, 4],
      ["bars", "Leavers", 0, 16, 12, 6],
    ],
  },
};

const finance = PRACTICE_SECTION_PLACES["Finance monthly"]!;
/** How far up the rows below move without the added cards. */
const up = (y: number) => (y < 11 ? y : y - 18);

/** The places of dashboards that have had cards added since: an older copy still holds only the earlier cards. */
export const PRACTICE_EARLIER_PLACES: typeof PRACTICE_SECTION_PLACES = {
  "Finance monthly": {
    sections: finance.sections.map(([title, y]) => [title, up(y)] as const),
    cards: finance.cards.filter(([template]) => !["variance-table", "streak", "running-total"].includes(template))
      .map(([template, metric, x, y, w, h]) => [template, metric, x, up(y), w, h] as const),
  },
};
