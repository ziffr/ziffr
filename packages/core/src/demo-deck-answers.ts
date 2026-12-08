// The written answers of the demo's role Decks (#2253; GLOSSARY: Demo Mode, Deck, Slide Type): short, made-up words under
// every question the Packs' Deck Templates ask, so no box shows a question alone. Where a number's direction depends on
// the day of the reset, the answer is chosen from the seeded values, so it never says a number rose when it fell.
// Visibility: the words name no Metric or person that the slide's readers do not see already.

/** How the seeded numbers stand: whether a Metric's newest value rose on the one before, and whether it misses its target. */
export type Standing = { rose: (slug: string) => boolean; under: (slug: string) => boolean };

type Say = string | ((s: Standing) => string);

/** By Deck Template key, then by the question as the Pack words it. */
export const DEMO_DECK_ANSWERS: Record<string, Record<string, Say>> = {
  "month-end-report": {
    "What moved revenue and margin this month?": (s) =>
      `${s.rose("revenue") ? "Revenue rose with more orders from the autumn campaign." : "Revenue fell as orders slowed after the campaign."} ${s.rose("gross-margin") ? "Margin recovered with fewer discounts." : "Margin slipped on dearer freight."}`,
    "Which costs rose or fell, and were they planned?": (s) =>
      s.rose("operating-costs") ? "Operating costs rose: extra warehouse shifts and ads. The shifts were planned, the ads in part." : "Operating costs fell: fewer temporary staff, as planned.",
    "Which invoices are overdue, and who follows them up?": "Mostly two retail partners, over 30 days. Mia calls both this week.",
    "What went better than planned?": (s) => (s.rose("revenue") ? "Online shop orders beat our forecast." : "Retail partners paid sooner than expected."),
    "Which costs did we save?": "Packaging, after moving to one box supplier.",
    "What should we keep doing?": "The weekly look at open invoices.",
    "What may miss the plan, and why?": (s) => (s.under("revenue") ? "Revenue is behind budget: wholesale orders come later." : "Margin, if freight prices stay high."),
    "Which payments are at risk?": "One retail partner who asked for more time.",
    "What would reduce the risk?": "Deposits on large wholesale orders.",
    "What needs a decision, from whom, and by when?": "Sara to approve new payment terms by the 15th.",
  },
  "monthly-people-report": {
    "Why did people leave, and what did new people join for?": "One leaver moved city. New joiners came for the growth and flexible hours.",
    "Which roles are hard to fill, and what would help?": "Warehouse lead and data analyst. A referral bonus and a clearer pay range would help.",
    "What do people tell us, and what do we change?": (s) =>
      `${s.rose("absence-rate") ? "Absence rose with a cold going round." : "Absence fell as the cold wave passed."} People ask for calmer peak weeks, so we plan shifts earlier.`,
    "What are we proud of?": "The team carried the busy weeks well.",
    "Who joined or grew into a new role?": "New joiners in support and the warehouse.",
    "What should we keep doing?": "A first-week buddy for every joiner.",
    "Where is the team stretched?": "The warehouse in peak weeks.",
    "Which roles are a risk if empty?": "Warehouse lead: one person holds the plan.",
    "What would reduce the risk?": "A named deputy, trained by spring.",
    "What needs a decision, from whom, and by when?": "Sara to approve the referral bonus this month.",
  },
  "board-meeting-slides": {
    "What were the highlights?": (s) =>
      `${s.rose("revenue") ? "Revenue grew, helped by the autumn campaign" : "Revenue eased after a strong campaign"}${s.under("revenue") ? ", though it is still behind budget as wholesale orders moved later." : " and is on budget."}`,
    "Which risks does the board need to know?": (s) =>
      `${s.rose("cash") ? "Cash is up, but" : "Cash dipped as stock was bought early, and"} late wholesale orders could squeeze the next months.`,
    "What do you need from the board?": "Introductions to two retail chains, and a yes to the warehouse lease.",
  },
  "monthly-sales-review": {
    "Which deals made the month, and which did we lose?": (s) =>
      s.rose("won-value") ? "Two retail chain renewals made the month. We lost smaller deals on price." : "Fewer large deals closed: two moved to next month. We lost smaller ones on price.",
    "Which large deals are open, and what do they need to close?": (s) =>
      `${s.rose("pipeline-value") ? "New retail leads lifted the pipeline." : "The pipeline shrank as older deals were cleared out."} The largest needs a sample order and legal sign-off.`,
    "Which sources bring leads that buy, and where do we lose them?": (s) =>
      `${s.rose("new-leads") ? "More leads came from the trade fair." : "Fewer leads came in with no fair this month."} Referrals buy most; we lose people after the quote.`,
    "Which deals are we proud of?": "A returning partner who tripled their order.",
    "What worked and should be repeated?": "Sample boxes sent before the first call.",
    "Who helped, and how?": "Support answered product questions fast.",
    "Which deals may slip, and why?": "One chain: their buyer changes in January.",
    "Where is the pipeline thin?": "Wholesale outside Germany and Austria.",
    "What would reduce the risk?": "A second contact at each large account.",
    "What do we do, who does it, and by when?": "Anna follows up every open quote by Friday.",
  },
  "forecast-meeting-slides": {
    "What happened to the pipeline this week?": (s) => (s.rose("team-pipeline") ? "New quarter deals were added in both regions." : "It shrank as deals closed or were moved out."),
    "What moved the pipeline this week?": (s) => (s.rose("team-pipeline") ? "Fresh quotes for retail partners." : "Closed deals left it, and two slipped to next quarter."),
    "What do you need, from whom, and by when?": "A discount decision from Sara by Thursday.",
    "Which deal may slip, and what would keep it in the quarter?": "A South wholesale order; a split delivery would keep it in.",
    "Which deal could still move in?": "A North reorder, if the samples arrive this week.",
  },
  "weekly-operations-review": {
    "What delayed orders this week?": (s) =>
      `${s.rose("on-time") ? "Few delays: the extra evening shift helped." : "A late carrier pickup held some parcels."} ${s.rose("backlog") ? "The backlog grew with more orders." : "The backlog is going down."}`,
    "Which items ran out or are running low?": "Wool socks and the small gift box. Both are reordered.",
    "What stopped the line, and what caused the defects?": "A label printer fault and one bad batch of tape.",
    "What ran well?": "Picking by zone in the morning shift.",
    "Which problem did we solve?": "The label printer, with a spare on site.",
    "What should we repeat?": "The short stand-up before peak hours.",
    "What may delay orders?": "Carrier capacity before the holidays.",
    "Which supplier or machine is a worry?": "The box supplier, with longer lead times.",
    "What would reduce the risk?": "Two weeks of boxes kept in stock.",
    "What do we change next week, and who does it?": "Ben books a second daily carrier pickup.",
  },
  "weekly-service-review": {
    "What did customers write about most?": (s) =>
      `Where their parcel is, then returns. ${s.rose("support-tickets-weekly") ? "More wrote in as orders went up." : "Fewer wrote in as deliveries settled."}`,
    "Which tickets have waited longest, and what blocks them?": "Refunds waiting for the returned parcel to be checked in.",
    "What did customers praise, and what did they complain about?": (s) =>
      `Praise for friendly answers. ${s.rose("csat") ? "Fewer complaints about late parcels." : "The score fell on complaints about late parcels."}`,
    "What did customers thank us for?": "Quick, friendly help with exchanges.",
    "Which fix saved time?": "A ready answer for tracking questions.",
    "What should we repeat?": "Clearing the oldest tickets first.",
    "What keeps coming back?": "Questions about the returns label.",
    "Where did we answer late?": "Monday mornings, after the weekend.",
    "What do we need from other teams?": "Daily carrier updates from the warehouse.",
    "What do we change next week, and who does it?": "Tom adds a second person to Monday mornings.",
  },
};
