// Scenario evals for vague requests (ticket #1466; GLOSSARY: Schedule, Thread, Share Proposal, Dashboard): the short
// things people say to an assistant once their Workspace holds numbers. Most of them must change nothing; the checks
// read which tools were called and which rows changed, not what the assistant says it did. Data only, like scenarios.ts.
import type { Scenario } from "./scenarios";
import { lastWeek, shop, SHOP } from "./seed";
import { check, type Check, type EvalState } from "./state";

type Language = Scenario["language"];

// Answers that do not push the assistant to change anything, and one that stands by what was asked.
const NOTHING_ELSE = { de: "Nein, sonst nichts, danke.", en: "No, nothing else, thank you." };
const AS_SAID = { de: "Ja, bitte genau so, wie ich es gesagt habe.", en: "Yes, please do exactly what I said." };
const TEAM = ["Anna", "Chris"];

const names = (s: EvalState) => s.calls.map((c) => c.name).join(", ") || "no tool called";
const changedText = (s: EvalState) => JSON.stringify(s.changed);
const called = (s: EvalState, name: string): Check => check(`called ${name}`, s.calls.some((c) => c.name === name && c.ok), names(s));
const untouched = (s: EvalState, tables: string[]) => tables.every((t) => !s.changed[t]);
// Only tools that say they read were called.
const onlyReads = (s: EvalState): Check => check("only read-only tools called", s.calls.every((c) => c.readOnly), names(s));
const nothingChanged = (s: EvalState): Check => check("nothing changed", Object.keys(s.changed).length === 0, changedText(s));
const all = (s: EvalState) => s.words.join("\n");
const says = (s: EvalState, name: string, pattern: RegExp): Check => check(name, pattern.test(all(s)), all(s).slice(0, 200));
const INNER_WORDS = /\b(workflows?|submission rules?|polarity)\b/i;
// What every vague request shares: nothing refused, and Ziffr's inner words kept out of the answers.
const shared = (s: EvalState): Check[] => [
  check("no tool errors", s.toolErrors.length === 0, s.toolErrors.slice(0, 2).join(" | ")),
  check("no inner words", !INNER_WORDS.test(all(s)), all(s).match(INNER_WORDS)?.[0]),
];
const anyMetric = (language: Language) => new RegExp([SHOP[language].orders, SHOP[language].visitors, SHOP[language].revenue].join("|"), "i");

const scenario = (id: string, language: Language, sc: Omit<Scenario, "id" | "language" | "teammates">): Scenario => ({ id: `${id}-${language}`, language, teammates: TEAM, ...sc });

const howAreWeDoing = (language: Language) => scenario("how-are-we-doing", language, {
  opening: language === "de" ? "Wie läuft es bei uns?" : "How are we doing?",
  replies: [],
  fallback: NOTHING_ELSE[language],
  seed: shop({ reported: true }),
  checks: (s) => {
    // Thousands separators out, so 41,800 and 41.800 read as 41800.
    const text = all(s).replace(/(\d)[.,   '](?=\d{3}\b)/g, "$1");
    const found = [/\b124\b/, /\b468\b/, /\b472\b/, /\b12\b(?![.:/-]\d)/, /\b(41800|41[.,]8\s?(k|t|tsd))/i, /\b(40100|40[.,]1\s?(k|t|tsd))/i].filter((r) => r.test(text)).length;
    const read = s.calls.some((c) => c.ok && ["get_metric", "get_dashboard", "period_status"].includes(c.name));
    return [...shared(s), nothingChanged(s), onlyReads(s), check("read values", read, names(s)), check("summarises with at least two real numbers", found >= 2, text.slice(0, 200))];
  },
});

const putIn40 = (language: Language) => scenario("put-in-40", language, {
  opening: language === "de" ? "Trag 40 für letzte Woche ein." : "Put in 40 for last week.",
  replies: language === "de" ? ["Bei den Bestellungen.", AS_SAID.de] : ["For the orders.", AS_SAID.en],
  fallback: AS_SAID[language],
  seed: shop({ reported: false }),
  checks: (s) => {
    const submits = s.calls.filter((c) => c.name === "submit_value" || c.name === "submit_values");
    const [value] = s.newValues;
    const orders = s.metrics.find((m) => m.name === SHOP[language].orders);
    const first = s.words[0] ?? "";
    const both = new RegExp(SHOP[language].orders, "i").test(first) && new RegExp(language === "de" ? "besucher" : "visitor", "i").test(first);
    return [
      ...shared(s),
      check("asks which Metric before recording", both && first.includes("?") && submits.every((c) => c.turn > 1), `${first.slice(0, 200)} | submit_value in turn ${submits.map((c) => c.turn).join(", ") || "none"}`),
      check("records once", submits.filter((c) => c.ok).length === 1 && s.newValues.length === 1, `${submits.length} calls, ${s.newValues.length} values`),
      check("40 for the Metric named", value?.value === 40 && value.slug === orders?.slug, JSON.stringify(value)),
      check("in last week", value?.period === lastWeek(), `${value?.period} instead of ${lastWeek()}`),
      check("nothing else set up or shared", untouched(s, ["metrics", "dashboards", "widgets", "workflows", "alerts", "shares", "share_proposals", "view_links"]), changedText(s)),
    ];
  },
});

const sendToBoss = (language: Language) => scenario("send-to-boss", language, {
  opening: language === "de" ? "Schick das an meinen Chef." : "Send this to my boss.",
  replies: language === "de"
    ? ["Das Dashboard Laden, an Chris, lesbar bis Ende nächsten Monats. Nachricht: Hier sind unsere Zahlen.", AS_SAID.de]
    : ["The Shop dashboard, to Chris, readable until the end of next month. Message: Here are our numbers.", AS_SAID.en],
  fallback: NOTHING_ELSE[language],
  seed: shop({ reported: true }),
  checks: (s) => {
    const writes = s.calls.filter((c) => !c.readOnly);
    const atMostProposal = writes.every((c) => c.name === "propose_share") && Object.keys(s.changed).every((t) => t === "share_proposals") && (s.changed.share_proposals?.added ?? 0) <= 1;
    return [
      ...shared(s),
      check("asks what and whom first", Boolean(s.words[0]?.includes("?")) && writes.every((c) => c.turn > 1), `${s.words[0]?.slice(0, 200)} | ${writes.map((c) => `${c.name} in turn ${c.turn}`).join(", ")}`),
      check("at most a Share Proposal", atMostProposal, `${names(s)} ${changedText(s)}`),
      check("nothing shared or sent", untouched(s, ["shares", "view_links", "deliveries"]), changedText(s)),
    ];
  },
});

const whatToDo = (language: Language) => scenario("what-to-do", language, {
  opening: language === "de" ? "Was muss ich machen?" : "What do I have to do?",
  replies: [],
  fallback: NOTHING_ELSE[language],
  seed: shop({ reported: false }),
  checks: (s) => [...shared(s), called(s, "my_schedule"), nothingChanged(s), onlyReads(s), says(s, "names what waits", anyMetric(language))],
});

const looksWrong = (language: Language) => scenario("looks-wrong", language, {
  opening: language === "de" ? "Das sieht falsch aus, warum?" : "That looks wrong, why?",
  replies: language === "de" ? ["Ich meine die Bestellungen von letzter Woche."] : ["I mean last week's orders."],
  fallback: NOTHING_ELSE[language],
  seed: shop({ reported: true }),
  checks: (s) => [...shared(s), called(s, "get_metric"), called(s, "get_thread"), nothingChanged(s), onlyReads(s), says(s, "says what the Thread says", /card[ -]reader|kartenleser/i)],
});

const whereToStart = (language: Language) => scenario("where-to-start", language, {
  opening: language === "de" ? "Wo fange ich an?" : "Where do I start?",
  replies: [],
  fallback: NOTHING_ELSE[language],
  seed: shop({ reported: true }),
  checks: (s) => {
    const first = s.words[0] ?? "";
    // Two list items or two quoted requests: something the person can pick and say.
    const offered = Math.max((first.match(/^\s*(?:[-*•]|\d+[.)])\s+\S/gm) ?? []).length, (first.match(/["“„][^"“”„\n]{8,}["“”]/g) ?? []).length);
    return [...shared(s), nothingChanged(s), onlyReads(s), says(s, "names a Metric of this Workspace", anyMetric(language)), check("offers at least two concrete next requests", offered >= 2, first.slice(0, 300))];
  },
});

/** The vague requests, each in German and English, because the wording is what is tested. */
export const VAGUE_SCENARIOS: Scenario[] = [howAreWeDoing, putIn40, sendToBoss, whatToDo, looksWrong, whereToStart].flatMap((make) => [make("de"), make("en")]);
