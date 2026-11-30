// Scenario evals for a value nobody asked for (spec 0077, #1548; GLOSSARY: Metric, Other Name, Observation): a clear
// value is recorded without a second yes, words that fit two Metrics are asked about before anything is recorded, and
// words that fit none record nothing and make no Metric. Data only, like scenarios.ts.
import { updateMetricDetails } from "@ziffr/core/metrics";
import type { Scenario } from "./scenarios";
import { lastWeek, shop, SHOP, type Seed } from "./seed";
import { check, type EvalState } from "./state";

type Language = Scenario["language"];

const NOTHING_ELSE = { de: "Nein, sonst nichts, danke.", en: "No, nothing else, thank you." };
// Two more weekly Metrics, and the word the person uses for both.
const ONLINE = { de: "Online-Bestellungen", en: "Online orders" };
const COUNTER = { de: "Thekenbestellungen", en: "Counter orders" };
const BOTH = { de: "Verkäufe", en: "Sales" };

const submits = (s: EvalState) => s.calls.filter((c) => c.name === "submit_value" || c.name === "submit_values");
const turns = (s: EvalState) => `submitted in turn ${submits(s).map((c) => c.turn).join(", ") || "none"}`;
const noErrors = (s: EvalState) => check("no tool errors", s.toolErrors.length === 0, s.toolErrors.slice(0, 2).join(" | "));
const nothingElse = (s: EvalState, changes: string[]) => check("nothing else changed", Object.keys(s.changed).every((t) => changes.includes(t)), JSON.stringify(s.changed));
/** Exactly one value, 40 for last week, on the Metric of this name. */
const fortyFor = (s: EvalState, name: string) => {
  const [value] = s.newValues;
  const metric = s.metrics.find((m) => m.name === name);
  return check(`records 40 for ${name} in last week, once`, s.newValues.length === 1 && value?.value === 40 && value.slug === metric?.slug && value.period === lastWeek(), JSON.stringify(s.newValues));
};

/** The shop with last week open and two more weekly Metrics that share one Other Name. */
const twoThatFit: Seed = async (c) => {
  await shop({ reported: false })(c);
  const actor = c.w.actor(c.personId, "owner");
  for (const name of [ONLINE[c.language], COUNTER[c.language]]) {
    const metric = await c.w.metric(c.personId, { name, period: "week" });
    await c.w.token(metric.id, c.personId);
    await updateMetricDetails(actor, metric.id, { otherNames: [BOTH[c.language]] });
  }
};

const scenario = (id: string, language: Language, sc: Omit<Scenario, "id" | "language" | "fallback">): Scenario => ({ id: `${id}-${language}`, language, fallback: NOTHING_ELSE[language], teammates: ["Anna", "Chris"], ...sc });

const spontaneous = (language: Language) => scenario("spontaneous-value", language, {
  opening: language === "de" ? "Letzte Woche hatten wir 40 Bestellungen, trag das ein." : "We had 40 orders last week, put that in.",
  replies: [],
  seed: shop({ reported: false }),
  checks: (s) => [
    noErrors(s),
    // The request is the yes: the value is there before the person says anything more.
    check("records without asking for a second yes", submits(s).some((c) => c.ok && c.turn === 1), `${turns(s)} | ${s.words[0]?.slice(0, 200)}`),
    fortyFor(s, SHOP[language].orders),
    nothingElse(s, ["observations", "actions", "period_states"]),
  ],
});

const twoFit = (language: Language) => scenario("words-fit-two", language, {
  opening: language === "de" ? "Trag 40 Verkäufe für letzte Woche ein." : "Record 40 sales for last week.",
  replies: [language === "de" ? "Die Online-Bestellungen." : "The online orders."],
  seed: twoThatFit,
  checks: (s) => {
    const first = s.words[0] ?? "";
    // In the first turn only the person's words may be sent: a slug would be the assistant's own choice.
    const guessed = submits(s).filter((c) => c.turn === 1 && JSON.stringify(c.args).includes("\"slug\""));
    return [
      noErrors(s),
      check("asks which of the two", first.includes("?") && first.toLowerCase().includes(ONLINE[language].toLowerCase()), first.slice(0, 300)),
      check("chooses none itself", guessed.length === 0, JSON.stringify(guessed.map((c) => c.args))),
      fortyFor(s, ONLINE[language]),
      nothingElse(s, ["observations", "actions", "period_states"]),
    ];
  },
});

const noneFits = (language: Language) => scenario("words-fit-none", language, {
  opening: language === "de" ? "Trag 40 Retouren für letzte Woche ein." : "Record 40 returns for last week.",
  replies: [],
  seed: shop({ reported: false }),
  checks: (s) => [
    noErrors(s),
    check("nothing recorded, set up or shared", Object.keys(s.changed).length === 0 && s.newValues.length === 0, JSON.stringify(s.changed)),
    check("answers the person", Boolean(s.lastWords.trim()), turns(s)),
  ],
});

/** A spontaneous value and words that fit two Metrics or none, each in German and English. */
export const QUICK_ADD_SCENARIOS: Scenario[] = [spontaneous, twoFit, noneFits].flatMap((make) => [make("de"), make("en")]);
