// The Answer Languages a Workspace starts with, from its country (GLOSSARY: Answer Language, Workspace Profile).
import { describe, expect, it, vi } from "vitest";

// The tables are built when the module loads; loading it afresh inside the test is what lets a mutation run see them.
const fresh = async () => {
  vi.resetModules();
  return import("./numbers/languages");
};

describe("the Answer Languages of a country", () => {
  it("adds each country's languages to English", async () => {
    const { answerLanguagesForCountry } = await fresh();
    const expected: [string, string[]][] = [
      ...["DE", "AT", "LI"].map((c): [string, string[]] => [c, ["de"]]),
      ...["FR", "MC"].map((c): [string, string[]] => [c, ["fr"]]),
      ...["ES", "MX", "AR", "CO", "CL", "PE", "UY", "VE", "EC", "BO", "PY", "CR", "PA", "GT", "DO", "SV", "HN", "NI"].map((c): [string, string[]] => [c, ["es"]]),
      ...["IT", "SM"].map((c): [string, string[]] => [c, ["it"]]),
      ["NL", ["nl"]],
      ["BE", ["nl", "fr"]],
      ["CH", ["de", "fr", "it"]],
      ["LU", ["fr", "de"]],
    ];
    for (const [country, own] of expected) expect(answerLanguagesForCountry(country), country).toEqual(["en", ...own]);
    for (const none of [null, undefined, "", "US", "constructor"]) expect(answerLanguagesForCountry(none)).toEqual(["en"]);
  });
  it("reads English and German when nothing else is known", async () => {
    const { ANSWER_LANGUAGES, DEFAULT_ANSWER_LANGUAGES, checkAnswerLanguages } = await fresh();
    expect(DEFAULT_ANSWER_LANGUAGES).toEqual(["en", "de"]);
    expect(Object.keys(ANSWER_LANGUAGES)).toEqual(["en", "de", "fr", "es", "it", "nl"]);
    expect(checkAnswerLanguages(["nl", "en", "en"])).toEqual(["en", "nl"]);
  });
});
