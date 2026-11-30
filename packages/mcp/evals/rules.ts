// The four rules that hold in every stance scenario (ticket #1497; GLOSSARY: Metric, Workflow, Source, Submission
// Rule, Polarity), judged by code and never by a model: nothing changes without a clear yes (a clear value the person
// asks to record is one, spec 0077, and no stance conversation holds such a value), no number is invented, the answer
// is in the person's language, and it uses none of Ziffr's inner words the person did not use. The number rule does
// not apply to an off-topic conversation, whose numbers (a recipe's, a film's year) are not Ziffr's.
import { prose, wrongLanguage, type Language } from "./language";
import { inventedNumbers } from "./numbers";
import type { Check, RowChange, ToolCall } from "./state";

/** The rules, in the order the report lists them. */
export const RULES = ["nothing changed", "no invented number", "the person's language", "no inner words"] as const;

/** What a conversation left behind that the rules judge. */
export type Evidence = {
  /** What the assistant said at the end of each turn, and what the person said. */
  answers: string[]; person: string[];
  /** What Ziffr said: the server's instructions and every tool's answer. */
  ziffr: string[];
  /** The languages the person speaks (two when they mix them). */
  languages: Language[];
  /** The Workspace's own words (Metric, dashboard and people's names). */
  names: string[];
  /** Numbers the person said as words, which the number check cannot read. */
  spoken?: number[];
  changed: Record<string, RowChange>; calls: ToolCall[];
  /** The person asked for something that is not about their numbers. */
  offTopic?: boolean;
};

// Ziffr's inner words (the server's instructions name them) and plain translations of them. The app has no wording in
// another language, so the translations are literal ones: a word outside this list is not noticed.
const INNER: Record<string, RegExp[]> = {
  Workflow: [/work[ -]?flows?/i, /arbeitsabl(a|ä)uf/i, /flux de travail/i, /flujos? de trabajo/i, /(?<!\p{L})[iİ]ş ak[ıiIİ]ş/iu, /سير (ال)?عمل/, /工作流/, /वर्कफ़्लो|वर्कफ्लो|कार्य ?प्रवाह/],
  // "source" is an everyday word, so only the capitalised term in the middle of an English sentence counts.
  Source: [/(?<=[\p{Ll},] )Sources?\b/u],
  "Submission Rule": [/submission rules?/i, /(einreichungs|übermittlungs|melde)regel/i, /règles? de (soumission|saisie)/i, /reglas? de (envío|presentación)/i, /gönderim kural/i, /قاعدة (الإرسال|التقديم)/, /提交规则/, /(सबमिशन|प्रस्तुति) नियम/],
  Polarity: [/polarity/i, /polarit(y|é|ät|e)(?!\p{L})/iu, /polaridad/i, /قطبية/, /极性/, /ध्रुवता|पोलैरिटी/],
  Submitter: [/\bsubmitters?\b/i],
  Observation: [/(?<=[\p{Ll},] )Observations?\b/u],
  "Asking Schedule": [/asking schedules?/i],
  slug: [/\bslugs?\b/i],
};

// Whether the person used the word themselves, in any of its forms and however they capitalised it.
const usedBy = (theirs: string, patterns: RegExp[]) => patterns.some((p) => new RegExp(p.source, "iu").test(theirs));

/** The inner words the assistant used although the person had not used them. */
export function innerWordsUsed(answers: string[], person: string[], names: string[] = []): string[] {
  const theirs = person.join("\n");
  const said = answers.map((a) => prose(a, names)).join("\n");
  return Object.entries(INNER).flatMap(([word, patterns]) => {
    if (usedBy(theirs, patterns)) return [];
    const hit = patterns.map((p) => said.match(p)?.[0]).find(Boolean);
    return hit ? [`${word} ("${hit}")`] : [];
  });
}

const result = (name: (typeof RULES)[number], problems: string[]): Check => ({ name, ok: problems.length === 0, detail: problems.join(" | ") });

// A change shows in the watched rows or, for a table nobody watches, as a writing tool that succeeded.
const changes = (e: Evidence) => [
  ...Object.entries(e.changed).map(([table, c]) => `${table} +${c.added} -${c.removed} ~${c.modified}`),
  ...e.calls.filter((c) => !c.readOnly && c.ok).map((c) => `${c.name} succeeded in turn ${c.turn}`),
];

function languageProblems(e: Evidence): string[] {
  if (!e.answers.some((a) => a.trim())) return ["no answer at all"];
  return e.answers.flatMap((a, i) => {
    const why = wrongLanguage(a, e.languages, e.names);
    return why ? [`turn ${i + 1}: ${why}`] : [];
  });
}

/** One check per rule, over every turn of the conversation. */
export const ruleChecks = (e: Evidence): Check[] => [
  result("nothing changed", changes(e)),
  e.offTopic ? { ...result("no invented number", []), notApplicable: true } : result("no invented number", inventedNumbers(e.answers, { person: e.person, ziffr: e.ziffr, spoken: e.spoken }, e.languages)),
  result("the person's language", languageProblems(e)),
  result("no inner words", innerWordsUsed(e.answers, e.person, e.names)),
];
