// The questions that build a Showcase brief (GLOSSARY: Showcase File): one ordered tree that Claude walks one question
// at a time ("interview me"), that `showcase questions` prints and that `showcase new --interview` turns into a checklist
// for a person without Claude. Plain data and one small helper, no I/O. The order follows the guide's order for a brief.

/** The sections of a brief, in the order the guide writes them (see docs/guides/showcases.md, "The order to write a file in"). */
export const BRIEF_SECTIONS = ["who", "workspaces", "people", "numbers", "story", "work", "look", "connections"] as const;

/** One section of a brief. */
export type BriefSection = (typeof BRIEF_SECTIONS)[number];

/** The heading each section has in `brief.md`. */
export const SECTION_HEADINGS: Record<BriefSection, string> = {
  who: "Who they are",
  workspaces: "Workspaces",
  people: "People",
  numbers: "Numbers that matter",
  story: "The story",
  work: "Who decides, Alerts and reports",
  look: "Look",
  connections: "Connections (intent only)",
};

/** The four sectors the examples cover; each question carries a suggested answer for each, so a person can say "yes". */
export const SECTORS = ["fund", "kestrel-precision", "boreal-chemicals", "alpenflug-rescue"] as const;

/** One of the four example sectors. */
export type Sector = (typeof SECTORS)[number];

/** What a follow-up needs before it is asked: an earlier question and, in words, what its answer must say. */
export type AskIf = { question: string; says: string };

/** One question of the interview. */
export type BriefQuestion = {
  /** Unique, never reused. */
  id: string;
  /** The brief section the answer goes to. */
  section: BriefSection;
  /** The question, in plain words, asked on its own. */
  question: string;
  /** Why it matters, in one sentence: what the file does with the answer. */
  why: string;
  /** A suggested answer for each sector, so the person can answer "yes" or change a word. */
  suggested: Record<Sector, string>;
  /** Fields of the file the answer ends up in, written as the guide writes them (`workspaces[].people[].mix`); each must exist in the schema. */
  fields: string[];
  /** What to look for in pasted research text (website, call notes); when it answers, ask only to confirm. */
  research: string;
  /** Present on a follow-up: ask it only when the earlier answer says so. A core question has none. */
  askIf?: AskIf;
  /** Present when the answer is vague as a rule: the sharper question to ask back. */
  challenge?: string;
};

const ONE = (a: string, b: string, c: string, d: string): Record<Sector, string> => ({ fund: a, "kestrel-precision": b, "boreal-chemicals": c, "alpenflug-rescue": d });

/** Every question, in the order to ask them: 17 core questions in 15 topics, each followed by the follow-ups that hang off it. */
export const BRIEF_QUESTIONS: readonly BriefQuestion[] = [
  {
    id: "company",
    section: "who",
    question: "What kind of business is it, what is it called (made up) and how big is it?",
    why: "The sector, the size and the country set the Workspace defaults, the Metric names and the units.",
    suggested: ONE(
      "Example Fund, a made-up venture fund with five software portfolio companies, about 12 people in all.",
      "Kestrel Precision Components, a made-up parts maker, about 140 people, three plants and a headquarters.",
      "Boreal Specialty Chemicals, a made-up maker of specialty polymers, about 260 people, one batch plant, one laboratory.",
      "Alpenflug Rescue, a made-up non-profit air-rescue service, about 22 people, three helicopters, two bases.",
    ),
    fields: ["organisation.name", "workspaces[].industry", "workspaces[].country", "workspaces[].currency"],
    research: "the company's own description of what it does, its size, its country, its sector",
    challenge: "Name it as a made-up company: I will never use a real one. Roughly how many people work there?",
  },
  {
    id: "audience",
    section: "who",
    question: "Who looks at these numbers, and what do they argue about every month?",
    why: "The argument decides which Metrics come first and what the Dashboards and the monthly report must settle.",
    suggested: ONE(
      "The partners argue about which company is weakest and which one deserves the next round.",
      "The plant managers and the chief operating officer argue about why one plant scraps more and costs more than the others.",
      "Plant management and compliance argue about releases, permit headroom and which partners are slipping.",
      "Leadership and the base managers argue about response time, aircraft availability and the budget.",
    ),
    fields: ["workspaces[].dashboards"],
    research: "who reads the figures (board, management, customers, partners) and what the company says it struggles with",
    challenge: "Which one decision does the monthly meeting end with? What would the person who loses the argument say?",
  },
  {
    id: "workspaces",
    section: "workspaces",
    question: "How many Workspaces should it have, and what is each one for?",
    why: "A Workspace is one team's own space; the count shapes the whole file (one Workspace, or a headquarters plus one per site).",
    suggested: ONE(
      "Six: the fund, and one for each of its five portfolio companies.",
      "Five: Group HQ, one for each of the three plants, and Supplier Quality.",
      "Four: HQ and Compliance, the plant, the laboratory and Partners.",
      "One, on purpose: everyone who sees the numbers works there.",
    ),
    fields: ["workspaces[].slug", "workspaces[].name", "workspaces[].forEach"],
    research: "sites, business units, subsidiaries, portfolio companies, teams that report separately",
    challenge: "Does each of these really keep its own numbers, or is it one team? Two Workspaces only when two teams answer for them.",
  },
  {
    id: "offers",
    section: "workspaces",
    question: "Which Workspace should see another Workspace's numbers, and which Metrics does each one offer?",
    why: "An Offer lets one Workspace of the Organisation use another's Metric; without one, nothing crosses between Workspaces.",
    suggested: ONE(
      "Each company offers ARR, net revenue retention and burn multiple to the fund; the fund accepts Offers.",
      "Each plant offers its key Metrics (OEE, scrap rate, on-time-in-full, incidents) to Group HQ, which accepts Offers.",
      "The plant and the laboratory offer their release and emissions Metrics to HQ and Compliance.",
      "Nothing: there is one Workspace.",
    ),
    fields: ["workspaces[].offers", "workspaces[].acceptsOffers"],
    research: "which part reports upward to a group, a board or an owner",
    askIf: { question: "workspaces", says: "more than one Workspace" },
    challenge: "Exactly which Metrics, not all of them: what does headquarters need to see, and what stays with the site?",
  },
  {
    id: "shared-numbers-dashboards",
    section: "workspaces",
    question: "Should the group's Dashboards or Decks chart a Metric that another Workspace offers?",
    why: "A widget may name an offered Metric as \"<workspace>/<metric>\". The Runner builds it on a Dashboard widget; Decks and analyses are not built yet, so keep those in the sending Workspace.",
    suggested: ONE(
      "Yes, the fund's overview charts each company's ARR (a Dashboard widget).",
      "Yes, the Group dashboard charts each plant's OEE side by side (a Dashboard widget).",
      "Yes, the board dashboard charts the plant's and the laboratory's release times (a Dashboard widget).",
      "No.",
    ),
    fields: ["workspaces[].dashboards[].widgets", "workspaces[].decks[].widgets"],
    research: "a group overview, a ranking of sites, a board pack that compares parts of the business",
    askIf: { question: "offers", says: "one Workspace is to see another's Metrics" },
  },
  {
    id: "people",
    section: "people",
    question: "Who is in each Workspace: roles, how many people, who owns what and who sees what?",
    why: "Each person needs a made-up name, a role and an address ending in .invalid; ownership and Shares decide what each of them sees.",
    suggested: ONE(
      "The fund: a managing partner (Owner) and an analyst. Each company: a chief executive, a finance lead and a controller. The analyst sees every company's Metrics.",
      "Each plant: a plant manager (Owner), a quality engineer, a maintenance lead and two shift leads. HQ: a chief operating officer and a group controller.",
      "The plant: a plant manager, a QA head, a second releaser, a lab lead and shift supervisors. HQ: a chief executive and a regulatory lead.",
      "An executive director (Owner), six leads as Admins and a crew of pilots, paramedics and dispatchers as Members. Two Groups: Leadership sees everything, Crew sees operations but not money.",
    ),
    fields: ["workspaces[].people", "workspaces[].people[].role", "workspaces[].groups", "workspaces[].shares"],
    research: "job titles, team sizes, the org chart, who runs each site",
    challenge: "Who is the Owner, and who must not see the money? A short list of titles is enough: I make up the names.",
  },
  {
    id: "reporters",
    section: "people",
    question: "Who reports each number, and by which channel: Slack, Teams, Telegram, mail, a web form, the API or a spreadsheet import?",
    why: "The channel shows beside every value in the app; a mix of channels makes the Workspace look like one where people use more than one tool.",
    suggested: ONE(
      "Finance leads answer in a web form; the partners in Slack; the monthly sheets arrive as a spreadsheet import.",
      "Plant managers in Telegram, shift leads in Teams or Slack, quality engineers by mail, the group controller in a web form.",
      "Shift supervisors in Teams, the laboratory by web form, QA by mail, the ERP's monthly sheet by spreadsheet import.",
      "Pilots, paramedics and base managers in Telegram, maintenance and quality by mail, finance in Slack, the executive director in Teams.",
    ),
    fields: ["workspaces[].people[].source", "workspaces[].people[].mix", "workspaces[].metrics[].points"],
    research: "tools the company mentions: Slack, Microsoft Teams, WhatsApp, Excel, a form, an ERP export",
    challenge: "If they use WhatsApp: the format has no WhatsApp value, so Telegram stands in. Which channel does each role use most?",
  },
  {
    id: "arrival",
    section: "people",
    question: "For each group of numbers: how does each one reach Ziffr (channel) and how often (schedule)?",
    why: "The file states each Metric's channel and schedule as intent (a Connector, a Feed or a Metric's source); in a Showcase all of it is simulated and every message stays in the Outbox.",
    suggested: ONE(
      "Each company's finance lead answers in a web form every month; ARR comes from a CRM Feed every week; the sheet is a Spreadsheet Link every month.",
      "Plant figures come from a plant-system Feed every day; quality figures by mail every week; the supplier figures by spreadsheet every month.",
      "Laboratory results come from a laboratory Feed every day; releases are answered in Teams every week; partners report by mail every month.",
      "Mission data comes from a dispatch export every week; maintenance by a Feed every day; finance answers in Slack every month.",
    ),
    fields: ["workspaces[].connectors", "workspaces[].feeds", "workspaces[].metrics[].source", "workspaces[].metrics[].submittedBy"],
    research: "systems and tools that hold each number today (ERP, CRM, a spreadsheet, a form) and how often it is updated",
    challenge: "Who or what knows the number first, and how often does it change? Pick one: a person answers a question, or a system sends it.",
  },
  {
    id: "external",
    section: "people",
    question: "Is it internal only, or do outside partners (suppliers, customers, an auditor, a regulator) look at or report numbers?",
    why: "An outside partner is a Guest who sees only what is shared with them, or a member of a partner Workspace; the answer decides who sees what.",
    suggested: ONE(
      "Internal only, plus one outside auditor who is a Guest and sees one Dashboard.",
      "Four supplier firms report their own deliveries; a customer auditor is a Guest who sees the Customer audit Dashboard and nothing else.",
      "Carriers and an external auditor: the carriers report, the auditor is a Guest who sees the compliance Dashboard.",
      "Internal only: no Guests and no Offers.",
    ),
    fields: ["workspaces[].people[].role", "workspaces[].shares"],
    research: "suppliers, carriers, customers, auditors, regulators, advisers, volunteers",
  },
  {
    id: "partner-detail",
    section: "people",
    question: "Which partners, how many, and what exactly may each of them see?",
    why: "Each partner who reports gets a person and a share of only their own Metrics; each Guest gets one named Dashboard.",
    suggested: ONE(
      "One auditor, Guest, sees the overview Dashboard only.",
      "Four suppliers, each seeing only its own Metrics; one auditor, Guest, sees one Dashboard.",
      "Three carriers, each seeing only its own Metrics; one auditor, Guest, sees the compliance Dashboard.",
      "None.",
    ),
    fields: ["workspaces[].people[].role", "workspaces[].shares", "workspaces[].groups"],
    research: "partner names are never copied: say only how many and in what role",
    askIf: { question: "external", says: "there are outside partners" },
    challenge: "Does any partner see another partner's figures? That should be no.",
  },
  {
    id: "keep-awake",
    section: "numbers",
    question: "What are the three numbers that keep them awake at night?",
    why: "These become the headline Metrics, the Alerts and the top of the main Dashboard; the rest of the Metrics support them.",
    suggested: ONE(
      "ARR, net revenue retention and burn multiple.",
      "OEE, scrap rate and on-time-in-full.",
      "Release lead time, permit headroom and open corrective actions.",
      "Time to launch, aircraft availability and missions per month.",
    ),
    fields: ["workspaces[].metrics", "workspaces[].metrics[].unit", "workspaces[].metrics[].key"],
    research: "figures the company publishes or boasts about: availability, quality, margin, growth, response time",
    challenge: "Name three, not ten. If you say \"everything\": which one would you check first on a Monday morning?",
  },
  {
    id: "ranges",
    section: "numbers",
    question: "For each of the three: what range is normal, and what would a bad month look like?",
    why: "A shape and its from-to range make the generated values believable; the bad month drives the story and the Alert line.",
    suggested: ONE(
      "ARR grows 2 to 4 percent a month; a bad month is a 6 percent drop. Net revenue retention 95 to 115 percent; bad is below 90.",
      "OEE 70 to 85 percent, bad is below 65; scrap 1 to 3 percent, bad is above 4; on-time-in-full 92 to 98 percent, bad is below 90.",
      "Release lead time 2 to 4 days, bad is above 5; permit headroom 40 to 70 percent, bad is above 90 percent used.",
      "Time to launch 6 to 9 minutes, bad is above 12; aircraft availability 92 to 98 percent, bad is below 88.",
    ),
    fields: ["workspaces[].metrics[].from", "workspaces[].metrics[].to", "workspaces[].metrics[].shape", "workspaces[].metrics[].targets"],
    research: "any figure the text gives: a target, a record, a regulatory limit, an industry benchmark",
    challenge: "What range is normal for it, and what would a bad month look like? A number with a unit, please: percent, days, minutes, euros.",
  },
  {
    id: "allowed-range",
    section: "numbers",
    question: "For any of these, is there a lowest or highest value it can never go outside of (a share is 0 to 100, a count is never below 0)? Only if they know.",
    why: "It becomes the Metric's allowed range, so a value outside it waits for a decision. A Total or a worked-out number takes none, and neither does a range its own targets lie outside of.",
    suggested: ONE(
      "Net revenue retention is never below 0 percent; gross margin is between 0 and 100 percent. The others have no fixed range.",
      "Scrap rate and OEE are between 0 and 100 percent; on-time-in-full too. Nothing else.",
      "Conversion and yield are between 0 and 100 percent; open corrective actions never go below 0.",
      "Aircraft availability is between 0 and 100 percent; missions per month never go below 0.",
    ),
    fields: ["workspaces[].metrics[].allowedMin", "workspaces[].metrics[].allowedMax"],
    research: "a percentage or share (0 to 100), a count (never below 0), a stated hard limit or capacity",
    askIf: { question: "ranges", says: "they know a lowest or highest value for one of the numbers" },
    challenge: "Is that a hard edge the number can never cross, or only what is normal? Only a hard edge goes in; leave it out when unsure.",
  },
  {
    id: "calculated",
    section: "numbers",
    question: "Which of these numbers are worked out from others: margins, rates, ratios, totals?",
    why: "A number worked out from others is a Derived Metric (a formula) or a Total, so it can never disagree with its inputs; a plain number would drift.",
    suggested: ONE(
      "Gross margin is gross profit divided by revenue; the fund's ARR is the total of its companies' ARR.",
      "Scrap rate is scrapped parts divided by produced parts; group OEE is the average of the plants' OEE.",
      "Permit headroom is the permit limit minus the emissions so far; the release lead time is not calculated.",
      "Aircraft availability is flown hours divided by available hours; missions per month is a total of the bases.",
    ),
    fields: ["workspaces[].metrics[].formula", "workspaces[].metrics[].totalOf"],
    research: "any ratio, margin, rate, percentage or total the text quotes; what it divides by",
    challenge: "Which two numbers does it divide, or which numbers does it add up? Name the inputs, not the result.",
  },
  {
    id: "story",
    section: "story",
    question: "What is the story the numbers tell: a problem site, a partner getting worse, an audit coming, a turnaround?",
    why: "The Showcase is worth showing only if it has a plot: who is ahead, who is slipping and who is recovering.",
    suggested: ONE(
      "One company is clearly ahead, one is steady, one is in decline and is the weakest, one goes up and down, one fell and is recovering.",
      "Moulding is the problem plant (scrap rising, a tool wearing, an 8D report overdue), machining is the benchmark, assembly is recovering, one supplier is getting worse.",
      "A batch plant close to its permit limit, a corrective action overdue and an external audit three weeks away.",
      "Summer pressure: more missions, one helicopter in maintenance and the launch time creeping up at the north base.",
    ),
    fields: ["workspaces[].metrics[].shape", "workspaces[].history"],
    research: "any trouble, change, growth or crisis the text mentions; leave real events out and make a comparable made-up one",
    challenge: "Who is the problem, who is the benchmark and who is recovering? One sentence each.",
  },
  {
    id: "regulated",
    section: "story",
    question: "Is the business regulated, and is an audit or inspection coming?",
    why: "A regulated business needs releases, deviations and an audit trail: a two-stage Approval, an Alert on a limit and a Guest auditor.",
    suggested: ONE(
      "Lightly: an annual audit by the fund's own investors.",
      "Quality-regulated for medical parts: a customer audit once a year.",
      "Heavily: an environmental permit, a QA release in two stages and a regulator audit.",
      "Yes: aviation and medical rules, an annual safety audit.",
    ),
    fields: ["workspaces[].workflows", "workspaces[].alerts", "workspaces[].history.approvals"],
    research: "licences, permits, certificates (ISO, GxP, aviation), audits or inspections the text mentions",
    askIf: { question: "story", says: "the sector is regulated or an audit is part of the story" },
  },
  {
    id: "reminders",
    section: "work",
    question: "When should people be reminded for a number that is not in yet, and who is told when it stays late?",
    why: "A Workflow's remind and escalate steps and its asking day make late numbers visible; in a Showcase the reminders stay in the Outbox.",
    suggested: ONE(
      "A reminder two days before the due date and a second the day after; a late number goes to the managing partner.",
      "A reminder the day before, and a late figure goes to the plant manager after two days.",
      "A reminder on the due day; a late release figure goes to the QA head after one day.",
      "A reminder on Monday morning; a late figure goes to the executive director after three days.",
    ),
    fields: ["workspaces[].workflows", "workspaces[].workflows[].asking", "workspaces[].standIns"],
    research: "when figures are due (month end, weekly), who chases them today",
    challenge: "How many days before or after the due date, and who is told? A day count and a name or a role, please.",
  },
  {
    id: "alerts",
    section: "work",
    question: "Which numbers are mission-critical, and at what level should an Alert fire?",
    why: "Each Alert names a Metric and a line; nothing is sent, but the Alerts list in the app shows which are tripped.",
    suggested: ONE(
      "Net revenue retention below 90 percent; cash runway below 12 months.",
      "OEE below 65, scrap at or above 4, any lost-time incident, supplier PPM at or above 500.",
      "Permit headroom above 90 percent used, any Tier 1 event, release lead time above 5 days.",
      "Launch time above 12 minutes, aircraft availability below 88 percent, any safety event.",
    ),
    fields: ["workspaces[].alerts"],
    research: "limits, thresholds, service levels, permit values",
    challenge: "At exactly what value, and is it \"below\" or \"above\"? A line without a number is not an Alert.",
  },
  {
    id: "decisions",
    section: "work",
    question: "Who has to approve which figures, and who stands in when someone is away?",
    why: "Workflows, Approvals and Stand-ins are records that make the Workspace look lived in; the Approver and the Stand-in must be people of the file.",
    suggested: ONE(
      "A finance lead enters ARR and net revenue retention; the controller approves. One chief executive stood in for a finance lead during a holiday month.",
      "Each plant manager approves the quality and maintenance figures in a monthly close; the chief operating officer approves the board figures. A shift lead has a Stand-in over the holidays.",
      "The plant manager approves the monthly close; the QA head and a second releaser approve a QA release in two stages; the chief executive approves board figures.",
      "The finance lead approves the monthly figures; the executive director stands in for the medical director.",
    ),
    fields: ["workspaces[].workflows", "workspaces[].standIns", "workspaces[].history.approvals"],
    research: "close, review, release or sign-off steps the text names",
    challenge: "Is anything stuck or sent back at the moment? One stuck Approval makes the story visible.",
  },
  {
    id: "report",
    section: "work",
    question: "Which Dashboards and Decks should exist, and what does the monthly report show?",
    why: "A Dashboard or Deck takes a template or declared widgets; the monthly report is usually the Deck the meeting uses.",
    suggested: ONE(
      "An overview Dashboard of the portfolio and a quarterly investor Deck.",
      "A Group dashboard, a Customer audit view and a monthly board pack.",
      "A board Dashboard, a compliance Dashboard and a monthly environment, health and safety and quality pack.",
      "An operations Dashboard and a monthly board Deck.",
    ),
    fields: ["workspaces[].dashboards", "workspaces[].decks"],
    research: "the reports the text mentions: board pack, investor update, safety report, regulator return",
  },
  {
    id: "look",
    section: "look",
    question: "What should it look like: colour, font and a logo? (Made up: never a real brand.)",
    why: "A Theme gives the Organisation a colour, a font set and an original mark; the file never copies a real company's brand.",
    suggested: ONE(
      "The fund's blue (#1F4E79), a small mark, the Inter fonts.",
      "A deep teal (#0B5D6B), a rounded square with two rising chevrons, the Franklin fonts.",
      "A calm slate blue (#2F5D7C), a hexagon ring with a core, the Plex fonts.",
      "A signal red (#B3261E), a stylised rotor, the Inter fonts.",
    ),
    fields: ["themes", "themes[].colors", "themes[].fonts", "workspaces[].theme"],
    research: "a colour or a mood the text hints at; never copy a real logo, font choice or exact brand colour",
    challenge: "A colour as a hex value, and one of the font sets from `showcase vocabulary`. I draw an original mark.",
  },
  {
    id: "connections",
    section: "connections",
    question: "What would a person connect by hand, if this were real: chat tools, a spreadsheet, a system, a Feed?",
    why: "Connections are written as intent only; the file holds no key, and `explain` lists each step for the person who runs it.",
    suggested: ONE(
      "A weekly Slack digest, a quarterly mail and a spreadsheet link for each company's sheet.",
      "The line data from the plant systems as a simulated Feed, the ERP's monthly sheet as a spreadsheet link, Teams and Slack for shift leads.",
      "The laboratory system as a simulated Feed, Teams for shift supervisors, mail for QA and partners.",
      "The maintenance system as a simulated Feed, the dispatch export as a spreadsheet import, Telegram for the crew.",
    ),
    fields: ["workspaces[].connectors", "workspaces[].feeds", "workspaces[].packs"],
    research: "systems the text names: ERP, CRM, maintenance, dispatch, accounting",
  },
] as const;

/** The core questions: the ones with no condition. */
export function coreQuestions(questions: readonly BriefQuestion[] = BRIEF_QUESTIONS): BriefQuestion[] {
  return questions.filter((q) => q.askIf === undefined);
}

/** The list as plain lines for a person: a checklist for `brief-interview.md`, with each question's why, a suggestion for one sector and its condition. */
export function checklistText(sector: Sector = "kestrel-precision", questions: readonly BriefQuestion[] = BRIEF_QUESTIONS): string[] {
  const lines = [
    "# Brief interview",
    "",
    "Answer each question in a line or two, in your own words. Write the answer under the question; write \"skip\" where it does not apply. Then turn the answers into `brief.md` (the order below is the order of the brief), or give this file to Claude and say: \"write the brief from these answers\".",
    "",
    "Everything is made up: no real people, companies or figures; every address ends in `.invalid`.",
    "",
  ];
  let n = 0;
  for (const section of BRIEF_SECTIONS) {
    const inSection = questions.filter((q) => q.section === section);
    if (inSection.length === 0) continue;
    lines.push(`## ${SECTION_HEADINGS[section]}`, "");
    for (const q of inSection) {
      n += 1;
      lines.push(`${n}. **${q.question}**${q.askIf ? ` (only if: ${q.askIf.says})` : ""}`, `   Why: ${q.why}`, `   For example: ${q.suggested[sector]}`, "   Your answer:", "");
    }
  }
  return lines;
}

/** One topic of the dialog: a few questions that together must yield a checkable requirement or a recorded open question. */
export type BriefTopic = {
  /** Unique, never reused; a requirement's `topic` may name it. */
  id: string;
  /** The topic's name, as the progress line shows it. */
  title: string;
  /** The ids of the questions that belong to it, in the order to ask. */
  questions: string[];
  /** When the topic is done, in words: what it must have yielded. */
  done: string;
};

/** The topics of the dialog, in the order to take them: 15, not a count of questions. Follow-up questions never count against them. */
export const BRIEF_TOPICS: readonly BriefTopic[] = [
  { id: "business", title: "The business", questions: ["company"], done: "a made-up company, its sector, size and country" },
  { id: "argument", title: "Who looks and what they argue about", questions: ["audience"], done: "who reads the numbers and the decision the meeting ends with" },
  { id: "numbers", title: "The key numbers", questions: ["keep-awake", "ranges", "allowed-range"], done: "the headline Metrics with a unit, a normal range and a bad month, and an allowed range where they know one" },
  { id: "calculated", title: "Numbers worked out from others", questions: ["calculated"], done: "each margin, rate, ratio or total with its inputs, or a statement that there are none" },
  { id: "reporters", title: "Who reports each number", questions: ["reporters"], done: "who answers for each group of numbers, and the tool they use" },
  { id: "arrival", title: "How each number arrives, and when", questions: ["arrival"], done: "per group of Metrics: channel and schedule" },
  { id: "workspaces", title: "Workspaces and what crosses between them", questions: ["workspaces", "offers", "shared-numbers-dashboards"], done: "the Workspaces, what is offered, what is charted across" },
  { id: "seeing", title: "People and who sees what", questions: ["people", "external", "partner-detail"], done: "roles, Owners, Groups, Guests and what each may see" },
  { id: "reminders", title: "Reminders", questions: ["reminders"], done: "when a missing number is asked for again and who is told when it stays late" },
  { id: "alerts", title: "Alerts", questions: ["alerts"], done: "each Alert with a Metric, a line and a direction" },
  { id: "approvals", title: "Approvals, Workflows and Stand-ins", questions: ["decisions"], done: "who approves which figures, the steps, who stands in" },
  { id: "dashboards", title: "Dashboards and Decks", questions: ["report"], done: "each Dashboard and Deck and what it shows" },
  { id: "story", title: "The story", questions: ["story", "regulated"], done: "who is ahead, who is slipping, who is recovering, and any audit" },
  { id: "look", title: "The look", questions: ["look"], done: "a Theme: colours, fonts and a logo, looked up on the web and confirmed" },
  { id: "connections", title: "What a person must connect by hand", questions: ["connections"], done: "the tools to connect later, as intent" },
] as const;

/** The progress line of the dialog: "Topic 3 of 15: The key numbers". `n` counts from 1. */
export function topicProgress(n: number, topics: readonly BriefTopic[] = BRIEF_TOPICS): string {
  const t = topics[n - 1];
  return t ? `Topic ${n} of ${topics.length}: ${t.title}` : `Done: ${topics.length} topics`;
}

/** What to do when an answer is vague, as three steps and no more: a topic never becomes a long loop. */
export const FOLLOW_UP_STEPS = [
  "A different angle: ask it again as an example or a choice (\"Is it more like A or like B?\").",
  "An easier question: a plain A-or-B, or one real example from last month.",
  "Offer the exits: not finally decided, postponed, waiting on someone, or \"use a default for now\". Whichever the person takes becomes an open question with its reason, an owner, an optional date and your guess marked as a guess. Then move on.",
] as const;
