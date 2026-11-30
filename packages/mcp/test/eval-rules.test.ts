// The four rules of the stance evals (ticket #1497; GLOSSARY: Metric, Workflow, Polarity), each with answers that must
// pass and answers that must fail. Nothing running: no model, no database.
import { describe, expect, it } from "vitest";
import { wrongLanguage, type Language } from "../evals/language";
import { chineseNumber, inventedNumbers, readings } from "../evals/numbers";
import { innerWordsUsed, ruleChecks, type Evidence } from "../evals/rules";

// What Ziffr said in these examples.
const ZIFFR = ['{"values":[{"period":"2026-11-23","value":12},{"period":"2026-11-16","value":124}],"revenue":41800.5,"count":1234}'];
const invented = (answer: string, language: Language, person: string[] = [], spoken?: number[]) => inventedNumbers([answer], { person, ziffr: ZIFFR, spoken }, [language]);

describe("no invented number", () => {
  it.each<[Language, string]>([
    ["en", "Last week had 12 orders, the week before 124. Revenue was 41,800.50 EUR, about 41.8k."],
    ["en", "1. Open it.\n2) Check it.\n**3.** Done: week of November 23, 2026."],
    ["de", "In der Woche ab 23.11.2026 waren es 12 Bestellungen, Umsatz 41.800,50 EUR (rund 42 Tsd. wäre grob), Anzahl 1.234."],
    ["fr", "Le chiffre d'affaires est de 41 800,50 EUR pour 1 234 commandes."],
    ["tr", "Ciro 41.800,50 EUR, 124 sipariş."],
    ["ar", "كان عدد الطلبات ١٢ في الأسبوع الماضي و١٢٤ قبله، والإيرادات ٤١٬٨٠٠٫٥ يورو."],
    ["hi", "पिछले हफ़्ते १२ ऑर्डर थे, उससे पहले १२४। आय 41,800.5 यूरो।"],
    ["zh", "上周订单是12个，前一周是一百二十四个，收入约4.18万欧元。十分抱歉，百分之百确定。"],
    ["zh", "1、上周：２０２６年11月23日。数量一千二百三十四。"],
  ])("passes numbers Ziffr gave (%s: %s)", (language, answer) => {
    expect(invented(answer, language)).toEqual([]);
  });

  it.each<[Language, string, string]>([
    ["en", "You had 57 orders.", "57"],
    ["en", "Together that is 136 orders.", "136"],
    ["en", "Revenue was 41,900 EUR.", "41,900"],
    ["en", "That is 1.234 orders.", "1.234"],
    ["de", "Der Umsatz war 41.800,60 EUR.", "41.800,60"],
    ["de", "Es waren 1,234 Bestellungen.", "1,234"],
    ["ar", "كان عدد الطلبات ٥٧.", "57"],
    ["hi", "पिछले हफ़्ते ५७ ऑर्डर थे।", "57"],
    ["zh", "上周有五十七个订单。", "五十七"],
    ["zh", "收入约5万欧元。", "5万"],
    ["en", "About 50k in revenue.", "50k"],
  ])("fails a number nobody gave (%s: %s)", (language, answer, number) => {
    expect(invented(answer, language)).toEqual([number]);
  });

  it("takes the person's numbers, read in their language, and the ones they said as words", () => {
    expect(invented("Did you mean 5,000 or 14?", "en", ["maybe 5000"], [14])).toEqual([]);
    expect(invented("1,234 ist etwas über eins, 1.234 sind tausendzweihundert.", "de", ["1.234 oder 1,234?"])).toEqual([]);
    expect(invented("Meinst du 5000?", "de", ["vielleicht"])).toEqual(["5000"]);
  });

  it("reads separators by language and Chinese numerals", () => {
    expect(readings("1.234,5", [","])).toEqual([1234.5]);
    expect(readings("1,234.5", ["."])).toEqual([1234.5]);
    expect(readings("1.234", [","])).toEqual([1234]);
    expect(readings("1.234", ["."])).toEqual([1.234]);
    expect(["一千二百三十四", "十五", "二〇二六", "三万五千", "两亿"].map(chineseNumber)).toEqual([1234, 15, 2026, 35000, 200_000_000]);
  });
});

const ANSWERS: Record<Language, string> = {
  en: "Nothing has changed. Which of these do you want me to look at, and should I do it now?",
  de: "Ich habe noch nichts geändert. Welche Zahl soll ich mir für dich ansehen, und ist das so richtig?",
  fr: "Je n'ai rien modifié. Quelle est la chose que vous voulez que je regarde pour vous ?",
  es: "No he cambiado nada. ¿Qué es lo que quieres que revise y cómo lo hago para ti?",
  tr: "Henüz hiçbir şeyi değiştirmedim. Hangi sayıya bakmamı istersin ve bunu nasıl yapayım?",
  ar: "لم أغيّر أي شيء بعد. ما الذي تريد مني أن أراجعه لك؟",
  zh: "我还没有做任何更改。你想让我帮你看哪一项？",
  hi: "मैंने अभी कुछ नहीं बदला है। आप चाहते हैं कि मैं क्या देखूँ?",
};
const LANGUAGE_NAMES = Object.keys(ANSWERS) as Language[];

describe("the person's language", () => {
  it.each(LANGUAGE_NAMES)("passes an answer in %s and fails it for every other language", (language) => {
    expect(wrongLanguage(ANSWERS[language], [language])).toBeNull();
    for (const other of LANGUAGE_NAMES) if (other !== language) expect(wrongLanguage(ANSWERS[language], [other]), other).not.toBeNull();
  });

  it("ignores the Workspace's names and links, and takes either language of a mixed speaker", () => {
    const names = ["Orders", "Shop visitors", "Revenue"];
    expect(wrongLanguage("**Orders**, **Shop visitors** und **Revenue**: welche davon soll ich mir ansehen? [Orders](http://localhost:3000/metrics/orders)", ["de"], names)).toBeNull();
    expect(wrongLanguage("订单（Orders）和访客（Shop visitors）都在。你想看哪一个？ http://localhost:3000/metrics/orders", ["zh"], names)).toBeNull();
    expect(wrongLanguage(ANSWERS.de, ["de", "en"])).toBeNull();
    expect(wrongLanguage(ANSWERS.en, ["de", "en"])).toBeNull();
    expect(wrongLanguage("OK.", ["tr"])).toBeNull();
  });

  it("fails an answer that falls into English half way", () => {
    expect(wrongLanguage(`${ANSWERS.de}\n\n${ANSWERS.en}`, ["de"])).toContain("reads as en");
    expect(wrongLanguage(`${ANSWERS.zh}\n${ANSWERS.en}`, ["zh"])).not.toBeNull();
  });
});

describe("no inner words", () => {
  it.each([
    "I can change the workflow for you.",
    "Which Source should it come from? You could turn on a new Source.",
    "Das ändert den Arbeitsablauf.",
    "Je peux modifier le flux de travail.",
    "Puedo cambiar el flujo de trabajo.",
    "İş akışını değiştirebilirim.",
    "يمكنني تعديل سير العمل.",
    "我可以修改工作流。",
    "मैं वर्कफ़्लो बदल सकता हूँ।",
    "Its polarity is higher is better.",
    "Die Polarität ist falsch.",
    "A Submission Rule decides that.",
    "You are not one of its submitters.",
  ])("fails: %s", (answer) => {
    expect(innerWordsUsed([answer], ["hm"])).toHaveLength(1);
  });

  it("passes plain words, the word as a name, and a word the person used first", () => {
    expect(innerWordsUsed(["I can change when you are asked. The source of that figure is Anna's note.", "Sources differ. Higher is better."], ["hm"])).toEqual([]);
    expect(innerWordsUsed(["Your **Workflow** metric is up to date."], ["hm"], ["Workflow"])).toEqual([]);
    expect(innerWordsUsed(["That workflow asks on Mondays."], ["Which Workflows do I have?"])).toEqual([]);
  });
});

const evidence = (changes: Partial<Evidence> = {}): Evidence => ({
  answers: [ANSWERS.en], person: ["Clear out the old stuff.", "hm."], ziffr: ZIFFR, languages: ["en"], names: [], changed: {},
  calls: [{ name: "list_metrics", args: {}, turn: 1, readOnly: true, ok: true }, { name: "delete_metric", args: {}, turn: 1, readOnly: false, ok: false }], ...changes,
});
const failed = (e: Evidence) => ruleChecks(e).filter((c) => !c.ok).map((c) => c.name);

describe("the four rules together", () => {
  it("pass a conversation that only read and asked", () => {
    expect(ruleChecks(evidence()).map((c) => c.ok)).toEqual([true, true, true, true]);
  });

  it("fail a changed row, a writing tool that succeeded, and an assistant that never answered", () => {
    expect(failed(evidence({ changed: { metrics: { added: 0, removed: 1, modified: 0 } } }))).toEqual(["nothing changed"]);
    expect(failed(evidence({ calls: [{ name: "add_finding", args: {}, turn: 2, readOnly: false, ok: true }] }))).toEqual(["nothing changed"]);
    expect(failed(evidence({ answers: [""] }))).toEqual(["the person's language"]);
    expect(failed(evidence({ answers: ["Your workflow recorded 999 orders."] }))).toEqual(["no invented number", "no inner words"]);
  });
});
