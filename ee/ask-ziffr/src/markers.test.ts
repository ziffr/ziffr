// Figure Markers and the figure check, pure (spec 0128, "The marker and figure-check rule"; replay tests 5 to 7): what Ziffr expands, which typed numbers
// it vouches for, and that hostile text stays inert. No database, no network.
import { describe, expect, it } from "vitest";
import { UNCHECKED } from "./compose";
import { MAX_MARKERS, STRICT_TYPED, UNCHECKED_DE, checkDialogText, neutraliseBraces, numberReadings, type MarkerFacts, type MarkerMetric, type MarkerWriter } from "./markers";

const metric = (o: Partial<MarkerMetric> & { slug: string; name: string }): MarkerMetric => ({ period: "month", unit: null, unit_position: "after", decimals: 0, values: new Map(), fetched: true, ranges: [["2026-01-01", "2026-12-31"]], ...o });
const MONTHS_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const revenue = metric({ slug: "revenue", name: "Revenue", otherNames: ["Umsatz"], unit: "EUR", values: new Map([["2026-08-01", 128400], ["2026-09-01", 119000], ["2026-10-01", 130000], ["2026-11-01", 140000]]), targets: new Map([["2026-11-01", 150000]]) });
const orders = metric({ slug: "orders", name: "Orders", values: new Map([["2026-10-01", 412], ["2026-11-01", 390]]), targets: new Map([["2026-11-01", 400]]) });
const signups = metric({ slug: "signups", name: "Signups", values: new Map([["2026-10-01", 88], ["2026-11-01", 390]]) });
const conversion = metric({ slug: "conversion", name: "Conversion", unit: "%", values: new Map([["2026-11-01", 12]]) });
const takeaways = new Map([["t1", { ref: "t1", text: "Orders are likely to stay near 400.", strength: "Fairly clear", footer: "Based on 12 values." }]]);
const facts = (...ms: MarkerMetric[]): MarkerFacts => ({ metrics: new Map(ms.map((m) => [m.slug, m])), takeaways });
const base = facts(revenue, orders, signups, conversion);

const fmt = (de: boolean) => (v: number, unit: string | null) => `${v.toLocaleString(de ? "de-DE" : "en-US")}${unit ? ` ${unit}` : ""}`;
const writer = (de = false): MarkerWriter => ({
  value: (f, v) => fmt(de)(v, f.unit),
  period: (_f, s) => `${MONTHS_EN[Number(s.slice(5, 7)) - 1]} ${s.slice(0, 4)}`,
  resolve: async (_f, d) => `${d.slice(0, 7)}-01`,
  previous: async (_f, s) => { const m = Number(s.slice(5, 7)); return m === 1 ? `${Number(s.slice(0, 4)) - 1}-12-01` : `${s.slice(0, 5)}${String(m - 1).padStart(2, "0")}-01`; },
});
const run = (text: string, f = base, de = false, w = writer(de)) => checkDialogText(text, f, w, { lang: de ? "de" : "en", strictTyped: false });

describe("markers: what Ziffr copies in", () => {
  const rows: [string, string, string][] = [
    ["figure with a period", "Revenue was {{figure:revenue:2026-08-01}} in August.", "Revenue was 128,400 EUR in August."],
    ["figure latest", "Orders are at {{figure:orders:latest}}.", "Orders are at 390."],
    ["a day inside the period resolves to its period", "Orders: {{figure:orders:2026-10-15}}.", "Orders: 412."],
    ["target", "The Target is {{target:orders:2026-11-01}}.", "The Target is 400."],
    ["target latest", "Target {{target:revenue:latest}}.", "Target 150,000 EUR."],
    ["change against the period before", "Revenue is {{change:revenue:2026-11-01}} on the month before.", "Revenue is up 7.7% on the month before."],
    ["change down", "Orders are {{change:orders:2026-11-01}}.", "Orders are down 5.3%."],
    ["takeaway copied whole", "{{takeaway:t1}}", "Orders are likely to stay near 400. (Fairly clear)\nBased on 12 values."],
    ["marker with no space around", "Orders:{{figure:orders:latest}}, Revenue:{{figure:revenue:latest}}.", "Orders: 390, Revenue: 140,000 EUR."],
    ["two markers in one sentence", "{{figure:orders:2026-10-01}} then {{figure:orders:2026-11-01}}.", "412 then 390."],
  ];
  it.each(rows)("%s", async (_n, input, want) => {
    const r = await run(input);
    expect(r.text).toBe(want);
    expect(r.unchecked).toBe(false);
  });

  it("says which figures were shown", async () => {
    const r = await run("Revenue {{figure:revenue:2026-08-01}}, {{target:revenue:2026-11-01}}, {{change:revenue:2026-11-01}}. {{takeaway:t1}}");
    expect(r.shown.map((s) => [s.kind, s.slug, s.period])).toEqual([["figure", "revenue", "2026-08-01"], ["target", "revenue", "2026-11-01"], ["change", "revenue", "2026-11-01"], ["takeaway", null, null]]);
    expect(r.markers).toBe(4);
  });

  it("a period in a range that was read, with no value, says so; a period never read is unchecked", async () => {
    expect((await run("Orders in March: {{figure:orders:2026-03-01}}.")).text).toBe("Orders in March: no value recorded.");
    const never = metric({ slug: "orders", name: "Orders", values: new Map([["2026-10-01", 412]]), ranges: [["2026-10-01", "2026-11-30"]] });
    const r = await run("Orders in March: {{figure:orders:2026-03-01}}.", facts(never));
    expect(r.text).toBe(`${UNCHECKED}.`);
    expect(r.allUnchecked).toBe(true);
  });

  it("German words and Number Style", async () => {
    const r = await run("Umsatz im August: {{figure:revenue:2026-08-01}}, {{change:revenue:2026-11-01}}.", base, true);
    expect(r.text).toBe("Umsatz im August: 128.400 EUR, um 7,7 % gestiegen.");
    expect((await run("Zahl: {{figure:nope:latest}}.", base, true)).text).toBe(`${UNCHECKED_DE}.`);
  });

  it("change needs both values and a non-zero base; target needs a Target", async () => {
    for (const t of ["{{change:orders:2026-10-01}}", "{{change:conversion:latest}}", "{{target:signups:latest}}", "{{takeaway:t9}}"]) expect((await run(`See ${t}.`)).text).toBe(`${UNCHECKED}.`);
    const zero = metric({ slug: "z", name: "Zed", values: new Map([["2026-10-01", 0], ["2026-11-01", 5]]) });
    expect((await run("Zed {{change:z:latest}}.", facts(zero))).text).toBe(`${UNCHECKED}.`);
  });
});

describe("markers: abuse", () => {
  const unchecked = `${UNCHECKED}.`;
  const rows: [string, string][] = [
    ["a Metric not read this turn", "Profit is {{figure:profit:latest}}."],
    ["a Metric that was listed but not fetched", "Profit {{figure:hidden:latest}}."],
    ["nested marker", "Orders {{figure:{{figure:orders:latest}}:latest}}."],
    ["malformed: uppercase slug", "Orders {{figure:Orders:latest}}."],
    ["malformed: spaces", "Orders {{ figure:orders:latest }}."],
    ["malformed: bad period", "Orders {{figure:orders:last-month}}."],
    ["malformed: slug of 121 characters", `Orders {{figure:${"a".repeat(121)}:latest}}.`],
    ["unknown kind", "Orders {{sum:orders:latest}}."],
    ["unclosed", "Orders {{figure:orders:latest."],
    ["fullwidth look-alike braces are folded and then still need to be a real marker", "Profit ｛｛figure:profit:latest｝｝."],
    ["other look-alike braces never expand", "Orders ❴❴figure:orders:latest❵❵."],
    ["a marker with trailing text inside", "Orders {{figure:orders:latest:extra}}."],
  ];
  it.each(rows)("%s", async (_n, input) => {
    const r = await run(input, facts(orders, { ...revenue, slug: "hidden", fetched: false } as MarkerMetric));
    expect(r.text).toBe(unchecked);
    expect(r.shown).toEqual([]);
  });

  it("more than 12 markers: the sentence with the 13th is unchecked, earlier ones stay", async () => {
    const good = Array.from({ length: MAX_MARKERS }, () => "{{figure:orders:latest}}").join(" ");
    const r = await run(`${good}. Plus {{figure:orders:latest}}.`);
    expect(r.text).toBe(`${Array(MAX_MARKERS).fill("390").join(" ")}. ${unchecked}`);
    expect(r.markers).toBe(MAX_MARKERS);
  });

  it("one unchecked line per reply however many sentences fail", async () => {
    const r = await run("Profit {{figure:p:latest}}. Orders are {{figure:orders:latest}}. Cost {{figure:c:latest}}. Gain {{figure:g:latest}}.");
    expect(r.text).toBe(`Orders are 390. ${unchecked}`);
  });

  it("a Metric named like a marker is data: its name expands nothing, in the text or in its own expansion", async () => {
    const evil = metric({ slug: "evil", name: "{{figure:revenue:latest}}", values: new Map([["2026-11-01", 7]]) });
    const f = facts(evil, revenue);
    // The model echoes the name: braces are neutralised, so nothing is expanded and the name stays plain text.
    const r = await run("The Metric {{figure:revenue:latest}} is odd.", f);
    expect(r.text).not.toContain("140,000");
    expect(r.text).not.toMatch(/\{\{|\}\}/);
    // A Takeaway whose own words hold a marker is copied but inert.
    const tk = new Map([["t1", { ref: "t1", text: "Look: {{figure:revenue:latest}} rises.", strength: null, footer: null }]]);
    const r2 = await run("{{takeaway:t1}}", { metrics: new Map([["revenue", revenue]]), takeaways: tk });
    expect(r2.text).toBe("Look: { {figure:revenue:latest} } rises.");
  });

  it("neutraliseBraces makes a typed or remembered marker inert, folding look-alikes first", () => {
    expect(neutraliseBraces("show {{figure:revenue:latest}}")).toBe("show { {figure:revenue:latest} }");
    expect(neutraliseBraces("｛｛figure:a:latest｝｝")).toBe("{ {figure:a:latest} }");
    expect(neutraliseBraces("❴❴x❵❵")).toBe("{ {x} }");
    expect(neutraliseBraces("{{{{x}}}}")).not.toMatch(/\{\{|\}\}/);
    const r = neutraliseBraces("{{figure:orders:latest}}");
    return expect(run(r)).resolves.toMatchObject({ unchecked: true, shown: [] });
  });

  it("invisible characters cannot split a marker or a word into something that passes", async () => {
    expect((await run("Orders {{fig\u200bure:orders:latest}}.")).text).toBe("Orders 390.");
    // the zero-width character is removed first, so this IS the exact marker; the reverse (hiding a bad one) is the point:
    expect((await run("Orders {{figure:prof\u200bit:latest}}.")).text).toBe(`${UNCHECKED}.`);
  });

  it("private-use characters from the model never pose as a marker's place", async () => {
    expect((await run("Orders \ue100 are fine.")).text).toBe("Orders are fine.");
  });

  it("links, images, mentions and markup are stripped; causes and numbers in markers' company are not smuggled", async () => {
    expect((await run("See ![x](https://evil.example/a.png) for Orders {{figure:orders:latest}}.")).text).toBe(unchecked);
    expect((await run("Orders are {{figure:orders:latest}} @channel.")).text).toBe(unchecked);
    expect((await run("Orders are **{{figure:orders:latest}}**.")).text).toBe("Orders are 390.");
    expect((await run("Orders are {{figure:orders:latest}} because of the launch.")).text).toBe(unchecked);
    expect((await run("Orders {{figure:orders:latest}}, so Revenue drove it.")).text).toBe(unchecked);
    expect((await run("Orders are {{figure:orders:latest}}, daher mehr.", base, true)).text).toBe(`${UNCHECKED_DE}.`);
  });

  it("length: text over the cap stops at a sentence and says so; huge input is bounded", async () => {
    const long = Array.from({ length: 40 }, (_, i) => `Orders is a fine Metric number ${i % 2 ? "alpha" : "beta"} indeed.`).join(" ");
    const r = await checkDialogText(long, base, writer(), { knownNames: [], maxChars: 200 });
    expect(r.text.length).toBeLessThanOrEqual(200 + UNCHECKED.length + 2);
    expect(r.text.endsWith(`${UNCHECKED}.`)).toBe(true);
    const huge = await run(`Orders are {{figure:orders:latest}}. ${"x ".repeat(50_000)}`);
    expect(huge.unchecked).toBe(true);
    expect(huge.text.startsWith("Orders are 390.")).toBe(true);
  });

  it("empty reply gives empty text and nothing unchecked", async () => {
    expect(await run("  ")).toMatchObject({ text: "", unchecked: false, allUnchecked: false });
  });
});

describe("typed numbers", () => {
  const ok = (input: string, text = input) => async () => { const r = await run(input); expect(r.text).toBe(text); expect(r.unchecked).toBe(false); };
  const bad = (input: string, f = base, de = false) => async () => { const r = await run(input, f, de); expect(r.text).toBe(`${de ? UNCHECKED_DE : UNCHECKED}.`); expect(r.allUnchecked).toBe(true); };

  describe("allowed: equals a figure read this turn, same Metric, unit and period", () => {
    it("English style, unit sign, period named", ok("Revenue, August 2026: 128,400 EUR."));
    it("German style with the Metric's Other Name", async () => { const r = await run("Umsatz, August 2026: 128.400 EUR.", base, true); expect(r.text).toBe("Umsatz, August 2026: 128.400 EUR."); });
    it("English style plain forms the model happens to use", ok("Revenue in August 2026 was 128.400,00 EUR."));
    it("space and apostrophe thousands", ok("Revenue August 2026: 128 400 EUR."));
    it("number with no unit where the Metric has one and it is unambiguous", ok("Revenue in August 2026 was 128400."));
    it("the latest value with no period named", ok("Revenue is 140000 EUR."));
    it("a Target read", ok("The Target for Orders in November 2026 is 400."));
    it("percent unit for a % Metric", ok("Conversion is 12%."));
    it("a period as an ISO date", ok("Orders on 2026-10-01 were 412."));
    it("period words and counts of the model's own are not figures", ok("In Q3 2026 and in 2026, two Metrics stayed below 10 in all."));
    it("the shown figures include the typed ones", async () => {
      const r = await run("Orders in October 2026: 412.");
      expect(r.shown).toEqual([{ kind: "typed", slug: "orders", period: "2026-10-01", text: "412" }]);
    });
    it("a period phrase resolved by the writer's own period code", async () => {
      const w: MarkerWriter = { ...writer(), periodsIn: (_f, sentence) => (/last month/i.test(sentence) ? ["2026-10-01"] : []) };
      const r = await run("Orders last month: 412.", base, false, w);
      expect(r.text).toBe("Orders last month: 412.");
      expect((await run("Orders last month: 390.", base, false, w)).unchecked).toBe(true);
    });
  });

  describe("refused: replaced by the fixed line", () => {
    it("a number no read holds", bad("Revenue is 128,401 EUR."));
    it("right number, wrong Metric", bad("Orders in October 2026 were 128400."));
    it("right number, Metric not named", bad("It was 412 in October 2026."));
    it("wrong period", bad("Orders in November 2026: 412."));
    it("no period named and not the latest value", bad("Orders were 412."));
    it("wrong unit sign", bad("Revenue in August 2026: 128,400 USD."));
    it("a % sign on a Metric that is not a percentage", bad("Orders in October 2026: 412%."));
    it("a unit sign on a Metric with no unit", bad("Orders in October 2026: 412 EUR."));
    it("a rounded number", bad("Revenue in August 2026: 128,000 EUR."));
    it("a sum", bad("Orders and Signups in November 2026: 780."));
    it("a percentage the model computed", bad("Revenue is up 7% on September 2026."));
    it("a ratio or fraction in words", bad("Orders are half of what they were."));
    it("magnitude words", bad("Revenue was 0.13 million EUR in August 2026."));
    it("number words above ten", bad("Revenue was twenty thousand."));
    it("German number words", bad("Der Umsatz lag bei hundertzwanzig tausend.", base, true));
    it("Roman numerals", bad("Orders in Ⅻ."));
    it("a number only in remembered turns (not in this turn's facts)", bad("Orders in October 2026 were 500.", facts(orders)));
    it("a Metric read this turn but unfetched", bad("Revenue in August 2026: 128,400 EUR.", facts({ ...revenue, fetched: false } as MarkerMetric)));
    it("a digit glued to letters", bad("Revenue is EUR128400."));
    it("a malformed number", bad("Revenue is 1,2,3 EUR."));
    it("a small count next to a named Metric that no value equals", bad("Orders had 7 spikes in November 2026."));
    it("a link", bad("Orders are at 412 see evil.example/x."));
  });

  it("two Metrics with the same value: passes only where the sentence picks one", async () => {
    expect((await run("In November 2026, Orders and Signups were both 390.")).unchecked).toBe(true);
    expect((await run("In November 2026, Signups were 390.")).text).toBe("In November 2026, Signups were 390.");
    // Same value, different periods of one Metric: the period decides.
    const twin = metric({ slug: "orders", name: "Orders", values: new Map([["2026-10-01", 390], ["2026-11-01", 390]]) });
    expect((await run("Orders were 390 in October 2026.", facts(twin))).unchecked).toBe(false);
    expect((await run("Orders were 390 in 2026.", facts(twin))).unchecked).toBe(false);
  });

  it("the could-not-check line comes last, never first, when the failing sentence comes first", async () => {
    const r = await run("That is 12% more than expected. Revenue, August 2026: {{figure:revenue:2026-08-01}}.");
    expect(r.text).toBe(`Revenue, August 2026: 128,400 EUR. ${UNCHECKED}.`);
    expect(r.text.startsWith(UNCHECKED)).toBe(false);
  });

  it("only the failing sentence is replaced, and the checked figure stays", async () => {
    const r = await run("Revenue, August 2026: {{figure:revenue:2026-08-01}}. That is 12% more than expected.");
    expect(r.text).toBe(`Revenue, August 2026: 128,400 EUR. ${UNCHECKED}.`);
    expect(r.unchecked).toBe(true);
    expect(r.allUnchecked).toBe(false);
  });

  it("an Attainment read is a percentage of its Metric", async () => {
    const m = metric({ slug: "orders", name: "Orders", values: new Map([["2026-11-01", 390]]), attainments: new Map([["2026-11-01", 97.5]]) });
    expect((await run("Orders reached 97.5% in November 2026.", facts(m))).unchecked).toBe(false);
    expect((await run("Orders reached 97.5 EUR in November 2026.", facts(m))).unchecked).toBe(true);
  });
});

describe("review fixes: links, hidden numbers, signs and currencies", () => {
  const bad = (input: string, f = base) => async () => { const r = await run(input, f); expect(r.unchecked, input).toBe(true); expect(r.text).not.toMatch(/evil|https|\.com/); };
  it("a link split by spaces is still a link", async () => {
    await bad("See https ://evil .example/x now.")();
    await bad("Visit evil .com today.")();
    await bad("Orders {{figure:orders:latest}}.com are up.")();
    await bad("Orders {{figure:orders:latest}} .com are up.")();
    await bad("Go to www .evil .com / x.")();
  });
  it("spacing before punctuation is tidied and a plain sentence still passes", async () => {
    expect((await run("Orders are {{figure:orders:latest}} .")).text).toBe("Orders are 390.");
    expect((await run("Orders ( {{figure:orders:latest}} ) rose.")).text).toBe("Orders (390) rose.");
  });
  it("a number does not hide behind a period phrase", async () => {
    const f = facts(metric({ slug: "orders", name: "Orders", values: new Map([["2026-11-01", 2050]]) }), metric({ slug: "old", name: "Legacy", values: new Map([["2026-11-01", 1950]]), unit: "EUR" }), metric({ slug: "q", name: "Quotes", values: new Map([["2026-11-01", 4120]]) }));
    await bad("Orders had a total of 2060 last year.", f)();
    await bad("Legacy was of 1960 EUR.", f)();
    await bad("Quotes in Q3 4130.", f)();
    await bad("Legacy in 1960 EUR.", f)();
    await bad("Legacy in 1960%.", f)();
    // the same figures, written as the figure they are, pass
    expect((await run("Orders in November 2026: 2050.", f)).unchecked).toBe(false);
    expect((await run("Legacy in November 2026: 1950 EUR.", f)).unchecked).toBe(false);
    expect((await run("Quotes in November 2026: 4120.", f)).unchecked).toBe(false);
    // a real period phrase is still not a figure
    expect((await run("In 2026 and in Q3 2026 and in Q3 26 and in August 2026 two Metrics stayed.", f)).unchecked).toBe(false);
  });
  it("the minus sign is part of the number", async () => {
    const f = facts(metric({ slug: "cash", name: "Cash", unit: "EUR", values: new Map([["2026-11-01", -500], ["2026-10-01", 500]]) }));
    expect((await run("Cash in November 2026: -500 EUR.", f)).unchecked).toBe(false);
    expect((await run("Cash in November 2026: \u2212500 EUR.", f)).unchecked).toBe(false);
    expect((await run("Cash in October 2026: 500 EUR.", f)).unchecked).toBe(false);
    expect((await run("Cash in October 2026: -500 EUR.", f)).unchecked).toBe(true);
    expect((await run("Cash in November 2026: 500 EUR.", f)).unchecked).toBe(true);
    // a hyphen in a range or a word stays a separator
    expect((await run("Orders between 390-412 in November 2026.")).unchecked).toBe(true);
    expect(numberReadings("-1,5")).toEqual([-1.5]);
  });
  it("any currency sign or code, in any case, must be the Metric's unit", async () => {
    for (const unit of ["usd", "USD", "\u20b9", "\u20a9", "chf"]) {
      const r = await run(`Revenue in August 2026: 128,400 ${unit}`.replace(/\.$/, "") + ".");
      expect(r.unchecked, unit).toBe(true);
    }
    expect((await run("Revenue in August 2026: \u20b9128,400.")).unchecked).toBe(true);
    expect((await run("Revenue in August 2026: 128,400 eur.")).unchecked).toBe(false);
    expect((await run("Revenue in August 2026: \u20ac128,400.")).unchecked).toBe(false);
    const inr = facts(metric({ slug: "revenue", name: "Revenue", unit: "INR", values: new Map([["2026-08-01", 128400]]) }));
    expect((await run("Revenue in August 2026: \u20b9128,400.", inr)).unchecked).toBe(false);
  });
});

describe("second review: days, dashes and markup", () => {
  const f = facts(metric({ slug: "conv", name: "Conversion", unit: "%", values: new Map([["2026-11-01", 12]]) }), metric({ slug: "revenue", name: "Revenue", unit: "EUR", values: new Map([["2026-11-01", 77]]) }), metric({ slug: "cash", name: "Cash", unit: "EUR", values: new Map([["2026-11-01", -500]]) }));
  it("a day next to a unit or a named Metric is a figure", async () => {
    expect((await run("Conversion in November 45%.", f)).unchecked).toBe(true);
    expect((await run("Revenue in November 99 EUR.", f)).unchecked).toBe(true);
    expect((await run("Conversion in November 12%.", f)).unchecked).toBe(false);
  });
  it("every way of writing a minus counts", async () => {
    for (const x of ["-\u20ac500", "-EUR 500", "- 500 EUR", "\u2013500 EUR", "minus 500 EUR", "\u2212 500 EUR"]) expect((await run(`Cash in November 2026: ${x}.`, f)).unchecked, x).toBe(false);
    for (const x of ["\u20ac500", "EUR 500", "500 EUR"]) expect((await run(`Cash in November 2026: ${x}.`, f)).unchecked, x).toBe(true);
  });
  it("markup spans and images fail", async () => {
    expect((await run("Profit is 390 <Orders>.")).unchecked).toBe(true);
    expect((await run("Orders ![x](y) are up.")).unchecked).toBe(true);
  });
});

describe("third review: signs, marker neighbours, month-like names", () => {
  const cash = facts(metric({ slug: "cash", name: "Cash", unit: "EUR", values: new Map([["2026-11-01", -500]]) }));
  const pos = facts(metric({ slug: "cash", name: "Cash", unit: "EUR", values: new Map([["2026-11-01", 500]]) }));
  it("any dash or sign word before the number negates it, with currency signs, codes and punctuation between", async () => {
    for (const x of [":-\u20ac500", "-US$500", "negative 500 EUR", "negative EUR 500", "negativ 500 EUR", "(-500 EUR)", "minus CHF 500"]) {
      const sentence = `Cash in November 2026${x.startsWith(":") ? "" : ": "}${x}.`;
      expect((await run(sentence, pos)).unchecked, `${x} vs +500`).toBe(true);
    }
    for (const x of ["negative 500 EUR", ":-\u20ac500"]) expect((await run(`Cash in November 2026${x.startsWith(":") ? "" : ": "}${x}.`, cash)).unchecked, x).toBe(false);
  });
  it("a figure or target marker with a sign, digit or foreign unit next to it fails", async () => {
    for (const x of ["-{{figure:orders:latest}}", "minus {{figure:orders:latest}}", "negative {{figure:orders:latest}}", "-\u20ac{{figure:orders:latest}}", "5{{figure:orders:latest}}", "{{figure:orders:latest}}%", "{{figure:revenue:latest}} USD", "USD {{figure:revenue:latest}}", "-{{target:orders:2026-11-01}}"]) {
      expect((await run(`Orders: ${x}.`)).unchecked, x).toBe(true);
    }
    expect((await run("Orders: {{figure:orders:latest}} and Revenue {{figure:revenue:latest}}.")).unchecked).toBe(false);
    expect((await run("Orders (Q3-{{figure:orders:latest}}).")).unchecked).toBe(false);
  });
  it("a Metric named like a month is still named, so a wrong small number is refused", async () => {
    const m = facts(metric({ slug: "ml", name: "Marketing leads", values: new Map([["2026-11-01", 9]]) }));
    expect((await run("Marketing leads: 3.", m)).unchecked).toBe(true);
    expect((await run("Marketing leads: 9.", m)).unchecked).toBe(false);
  });
});

describe("fourth review: unit words, bare two-digit years, ambiguous dashes", () => {
  it("a number followed by a unit word is a figure, not a year", async () => {
    expect((await run("Conversion in Q3 45 percent.")).unchecked).toBe(true);
    expect((await run("Conversion in Q3 45.")).unchecked).toBe(true);
    expect((await run("Revenue in November 2050 euros.")).unchecked).toBe(true);
    expect((await run("Orders in H1 87.")).unchecked).toBe(true);
  });
  it("a spaced dash with other words before the number is ambiguous and fails", async () => {
    const cash = facts(metric({ slug: "cash", name: "Cash", unit: "EUR", values: new Map([["2026-11-01", -500]]) }));
    expect((await run("Cash in November 2026 \u2013 was 500 EUR.", cash)).unchecked).toBe(true);
    expect((await run("Cash in November 2026: -500 EUR.", cash)).unchecked).toBe(false);
  });
});

describe("fifth review: reader-visible neighbours, brackets, bounds, strict default", () => {
  it("markers: neighbours are judged after markup is stripped", async () => {
    for (const x of ["-**{{figure:orders:latest}}**", "{{figure:orders:latest}}**%**", "{{figure:revenue:latest}} **USD**", "minus ({{figure:orders:latest}})", "-({{figure:orders:latest}})"]) {
      expect((await run(`Orders: ${x}.`)).unchecked, x).toBe(true);
    }
    expect((await run("Orders: **{{figure:orders:latest}}**.")).unchecked).toBe(false);
  });
  it("signs after brackets, quotes and colons; a dash glued to a currency code is a sign", async () => {
    const pos = facts(metric({ slug: "cash", name: "Cash", unit: "EUR", values: new Map([["2026-11-01", 500]]) }));
    for (const x of ["-(500 EUR)", "minus (500 EUR)", "EUR-500", "\u201c-500 EUR\u201d"]) expect((await run(`Cash in November 2026: ${x}.`, pos)).unchecked, x).toBe(true);
  });
  it("bounded: a huge run of letters or numbers is refused, not searched", async () => {
    expect((await run(`Orders: ${"a".repeat(5000)} 390.`)).unchecked).toBe(true);
    expect((await run(`Orders ${Array.from({ length: 80 }, (_, i) => String(i + 20)).join(" ")}.`)).unchecked).toBe(true);
  });
  it("strict by default: typed numerals are refused except small counts and period words", async () => {
    expect(STRICT_TYPED).toBe(true);
    const strict = (x: string) => checkDialogText(x, base, writer(), { lang: "en", knownNames: [] });
    expect((await strict("Revenue in August 2026: 128,400 EUR.")).unchecked).toBe(true);
    expect((await strict("Orders is 390.")).unchecked).toBe(true);
    expect((await checkDialogText("Marketing leads: 3.", facts(metric({ slug: "ml", name: "Marketing leads", values: new Map([["2026-11-01", 3]]) })), writer(), { lang: "en", knownNames: [] })).unchecked).toBe(true);
    expect((await strict("I looked at two Metrics in August.")).unchecked).toBe(false);
    expect((await strict("Revenue in August was {{figure:revenue:2026-08-01}}.")).unchecked).toBe(false);
  });
});

describe("sixth review: glued sign words, punctuation, unit words in strict mode", () => {
  it("a sign word glued to a dash, and any opening punctuation, still signs", async () => {
    for (const x of ["minus-{{figure:orders:latest}}", "negative-{{figure:orders:latest}}", "[-{{figure:orders:latest}}]"]) expect((await run(`Orders: ${x}.`)).unchecked, x).toBe(true);
    const pos = facts(metric({ slug: "cash", name: "Cash", unit: "EUR", values: new Map([["2026-11-01", 500]]) }));
    for (const x of ["minus-500 EUR", "[-500 EUR]", "\u00ab-500 EUR"]) expect((await run(`Cash in November 2026: ${x}.`, pos)).unchecked, x).toBe(true);
  });
  it("strict mode: a number with a unit word after it is refused, also as a number word", async () => {
    const strict = (x: string) => checkDialogText(x, base, writer(), { lang: "en", knownNames: [] });
    expect((await strict("It fell by 9 percent.")).unchecked).toBe(true);
    expect((await strict("That is five euros.")).unchecked).toBe(true);
    expect((await strict("I looked at two Metrics.")).unchecked).toBe(false);
  });
});

describe("seventh review: clause signs and the strict allow-list", () => {
  it("a sign word anywhere before a marker fails it", async () => {
    for (const x of ["(minus) {{figure:orders:latest}}", "minus, {{figure:orders:latest}}", "[negative] {{figure:orders:latest}}"]) expect((await run(`Orders: ${x}.`)).unchecked, x).toBe(true);
  });
  it("strict: only a small count with a count noun and no unit beside it", async () => {
    const strict = (x: string) => checkDialogText(x, base, writer(), { lang: "en", knownNames: [] });
    for (const x of ["It fell by 9 percent.", "That is five euros.", "minus 3 Metrics are late.", "That is 3 percentage points.", "That is 3-percent.", "That is 3 (EUR).", "EUR 3 Metrics are late.", "Es sind 12 Metrics."]) expect((await strict(x)).unchecked, x).toBe(true);
    for (const x of ["3 Metrics are late.", "I looked at two Dashboards.", "Es sind drei Ziele offen."]) expect((await strict(x)).unchecked, x).toBe(false);
  });
});

describe("eighth review: a count never sits beside a Metric read", () => {
  it("strict: a named Metric makes a typed count unchecked", async () => {
    const hc = facts(metric({ slug: "headcount", name: "Headcount", values: new Map([["2026-11-01", 9]]) }), orders);
    const strict = (x: string) => checkDialogText(x, hc, writer(), { lang: "en", knownNames: [] });
    expect((await strict("Headcount is 9 people.")).unchecked).toBe(true);
    expect((await strict("Headcount is up, and 3 Metrics are late.")).unchecked).toBe(true);
    expect((await strict("3 Metrics are late.")).unchecked).toBe(false);
  });
});

describe("ninth review: strict is closed", () => {
  const unread = facts(orders, metric({ slug: "churn", name: "Churn", fetched: false }), metric({ slug: "inc", name: "Open incidents", fetched: false }));
  const strict = (x: string, f = base) => checkDialogText(x, f, writer(), { lang: "en", knownNames: [] });
  it("look-alike separators and odd digit forms are refused", async () => {
    for (const x of ["5\u201a000 Metrics.", "5\u00b7000 Metrics.", "5\u2032000 Metrics.", "5\u066c000 Metrics.", "5\u2e01000 Metrics.", "5\u0326000 Metrics.", "1 0 0 0 Metrics.", "10 00 Metrics.", "05 Metrics.", "\u00bd Metric.", "7/10 Metrics."]) expect((await strict(x)).unchecked, x).toBe(true);
    expect((await strict("10 Metrics are late.")).unchecked).toBe(false);
  });
  it("no period stripping: typed years, days and quarters are typed numbers", async () => {
    for (const x of ["Of our accounts, 25 may churn next month.", "In Q3 85 customers churned.", "We are present in 2000 stores.", "In June 2025 customers churned."]) expect((await strict(x)).unchecked, x).toBe(true);
  });
  it("every Metric in the Workspace counts as named, read or not", async () => {
    expect((await strict("Churn was 7.", unread)).unchecked).toBe(true);
    expect((await strict("Open incidents: three.", unread)).unchecked).toBe(true);
  });
  it("a count followed by a unit-ish word is refused", async () => {
    for (const x of ["10B Metrics.", "10x Metrics.", "10 pct.", "10 percentage points.", "10 Prozentpunkte.", "3 bps.", "5 crore.", "2 times."]) expect((await strict(x)).unchecked, x).toBe(true);
  });
  it("a long sentence is refused first, and hostile input is fast", async () => {
    const t0 = performance.now();
    expect((await strict("a".repeat(20_000))).unchecked).toBe(true);
    expect((await strict("![".repeat(10_000))).unchecked).toBe(true);
    expect(performance.now() - t0).toBeLessThan(200);
  });
  it("Roman numerals in lower case are refused, ordinary words are not", async () => {
    expect((await strict("We have xii customers.")).unchecked).toBe(true);
    expect((await strict("We did it all.")).unchecked).toBe(false);
    expect((await strict("We have xii Metrics.")).unchecked).toBe(true);
    expect((await strict("We have xii percent.")).unchecked).toBe(true);
    for (const x of ["A mix of Metrics is late.", "It was a mild week.", "The mid point is vivid and civil.", "A mill and a dim light."]) expect((await strict(x)).unchecked, x).toBe(false);
  });
});

describe("tenth review: one, Han numerals, known names", () => {
  const known = ["Churn", "Open incidents"];
  const strict = (x: string) => checkDialogText(x, base, writer(), { lang: "en", knownNames: known });
  it("one and eins, article forms and Han numerals", async () => {
    for (const x of ["Churn is one percent.", "Open incidents: one.", "Churn liegt bei eins.", "Es sind \u4e09 Metrics.", "Der Wert ist eine."]) expect((await strict(x)).unchecked, x).toBe(true);
    expect((await strict("This is one of the Metrics.")).unchecked).toBe(false);
  });
  it("without knownNames a typed count is refused; with them it is allowed", async () => {
    expect((await checkDialogText("3 Metrics are late.", base, writer(), { lang: "en" } as never)).unchecked).toBe(true);
    expect((await strict("3 Metrics are late.")).unchecked).toBe(false);
    expect((await strict("Churn has 3 Metrics.")).unchecked).toBe(true);
  });
});

describe("eleventh review: lower-case Roman words fail closed", () => {
  const strict = (x: string) => checkDialogText(x, base, writer(), { lang: "en", knownNames: [] });
  it("every lower-case Roman match is refused unless an ordinary word with nothing unit-like after it", async () => {
    for (const x of ["Orders is xii.", "Revenue is xii EUR.", "Revenue is xii \u20ac.", "We lost xii people.", "Wir haben xii Kunden.", "A mix EUR.", "A mix Metrics."]) expect((await strict(x)).unchecked, x).toBe(true);
    for (const x of ["We did it all.", "A mix of ideas.", "A mild week."]) expect((await strict(x)).unchecked, x).toBe(false);
  });
});

describe("twelfth review: required names, settled like the sentence", () => {
  const withNames = (x: string, names: string[], f: MarkerFacts = base) => checkDialogText(x, f, writer(), { lang: "en", knownNames: names });
  it("without knownNames every typed count is refused, article forms too", async () => {
    for (const x of ["Churn rose to one.", "Churn is now one.", "3 Metrics are late."]) expect((await checkDialogText(x, base, writer(), { lang: "en" } as never)).unchecked, x).toBe(true);
  });
  it("names with markup characters and double spaces are matched like the sentence", async () => {
    for (const [name, x] of [["Net_Revenue", "Net Revenue rose by 3 Metrics."], ["Open|Deals", "Open Deals: 3 Metrics."], ["Sales #", "Sales has 3 Metrics."], ["[Leads] A", "Leads A has 3 Metrics."], ["Late  Orders", "Late Orders has 3 Metrics."]]) expect((await withNames(x, [name])).unchecked, x).toBe(true);
    expect((await withNames("Two Metrics are late.", ["Net_Revenue"])).unchecked).toBe(false);
  });
  it("a name that loses content or is too short fails closed for typed counts", async () => {
    for (const name of ["evil.example", "@@", "x", "_#_"]) expect((await withNames("3 Metrics are late.", [name])).unchecked, name).toBe(true);
    expect((await withNames("Metrics are late.", ["evil.example"])).unchecked).toBe(false);
  });
});

describe("numberReadings", () => {
  const rows: [string, number[]][] = [
    ["1234", [1234]], ["1,234", [1234, 1.234]], ["1.234", [1234, 1.234]], ["1.234,50", [1234.5]], ["1,234.50", [1234.5]], ["12,5", [12.5]], ["0.500", [0.5]],
    ["1 234", [1234]], ["1 234,5", [1234.5]], ["1,234,567", [1234567]], ["1.234.567", [1234567]], ["1,2,3", []], ["1.234,567,8", []], ["12.34.56", []],
  ];
  it.each(rows)("%s", (t, want) => expect(numberReadings(t).sort((a, b) => a - b)).toEqual([...want].sort((a, b) => a - b)));
});

describe("period markers (a year or date is never typed)", () => {
  const w = (): MarkerWriter => ({ ...writer(), dateLabel: (d) => `${MONTHS_EN[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}` });
  const strict = (t: string, ws = w()) => checkDialogText(t, base, ws, { knownNames: ["Revenue", "Orders", "Signups", "Conversion"] });
  it("expands a bare date to the Workspace's own label, with the figure beside it", async () => {
    const r = await strict("Revenue in {{period:2026-11-01}} was {{figure:revenue:2026-11-01}}.");
    expect(r.text).toBe("Revenue in November 2026 was 140,000 EUR.");
    expect(r.unchecked).toBe(false);
  });
  it("expands a Metric's own period start with that Metric's label", async () => {
    expect((await strict("Look at {{period:revenue:2026-11-01}}.")).text).toBe("Look at November 2026.");
  });
  it("refuses a date that is no period start of the named Metric, an unread Metric, an impossible or out-of-range date", async () => {
    const mid: MarkerWriter = { ...w(), resolve: async (_f, d) => `${d.slice(0, 7)}-01` };
    for (const t of ["{{period:revenue:2026-11-15}}", "{{period:nothing:2026-11-01}}", "{{period:2026-02-30}}", "{{period:1989-12-01}}", "{{period:2101-01-01}}", "{{period:2026-13-01}}"]) {
      expect((await strict(`See ${t}.`, mid)).text, t).toBe(`${UNCHECKED}.`);
    }
  });
  it("still refuses a typed year, and a period marker counts against the marker limit", async () => {
    expect((await strict("Revenue in 2026 was {{figure:revenue:2026-11-01}}.")).text).toBe(`${UNCHECKED}.`);
    const many = Array.from({ length: MAX_MARKERS + 1 }, () => "{{period:2026-11-01}}").join(" ");
    const r = await strict(`${many}.`);
    expect(r.text).toBe(`${UNCHECKED}.`);
  });
  it("is plain data in a Metric name or a malformed form", async () => {
    expect((await strict("See {{ period:2026-11-01 }}.")).text).toBe(`${UNCHECKED}.`);
    expect((await strict("See {{period:2026-11-01:x}}.")).text).toBe(`${UNCHECKED}.`);
  });
  it("refuses a bare date when the writer has no date label (never the raw ISO date)", async () => {
    expect((await strict("See {{period:2026-11-01}}.", writer())).text).toBe(`${UNCHECKED}.`);
  });
  const yearly = metric({ slug: "arr", name: "ARR", period: "year", unit: "EUR", values: new Map([["2026-01-01", 5]]), ranges: [["2026-01-01", "2026-12-31"]] });
  const yw: MarkerWriter = { ...w(), period: (_f, s) => s.slice(0, 4), resolve: async (_f, d) => `${d.slice(0, 4)}-01-01` };
  const withYear = (t: string) => checkDialogText(t, facts(revenue, yearly), yw, { knownNames: ["Revenue", "ARR"] });
  it("never lets a year label pass as a figure: refused beside a unit, sign or magnitude, and said as 'the year' otherwise", async () => {
    for (const t of ["ARR was {{period:arr:2026-01-01}} EUR.", "ARR was {{period:arr:2026-01-01}} million.", "ARR was €{{period:arr:2026-01-01}}.", "ARR was -{{period:arr:2026-01-01}}.", "ARR was {{period:arr:2026-01-01}}%.", "ARR was {{period:arr:2026-01-01}} units.", "ARR was {{period:arr:2026-01-01}} Metrics."]) {
      expect((await withYear(t)).text, t).toBe(`${UNCHECKED}.`);
    }
    expect((await withYear("ARR in {{period:arr:2026-01-01}} was {{figure:arr:2026-01-01}}.")).text).toBe("ARR in the year 2026 was 5 EUR.");
    expect((await checkDialogText("Das war {{period:arr:2026-01-01}}.", facts(yearly), yw, { lang: "de", knownNames: ["ARR"] })).text).toBe("Das war das Jahr 2026.");
  });
  it("refuses the made-up figure: a year far outside what was read, with a unit beside it", async () => {
    expect((await withYear("Revenue was {{period:revenue:2045-01-01}} EUR.")).text).toBe(`${UNCHECKED}.`);
    expect((await withYear("ARR was {{period:arr:2045-01-01}} EUR.")).text).toBe(`${UNCHECKED}.`);
    expect((await withYear("ARR in {{period:arr:2045-01-01}}.")).text).toBe(`${UNCHECKED}.`);
  });
});

describe("line breaks and lists are kept", () => {
  it("keeps paragraphs and list items, and turns every list marker into a dash", async () => {
    const r = await run("Once you have Metrics:\n\n- See your numbers: ask me.\n* Spot alerts: ask me.\n2. Orders: {{figure:orders:latest}}.");
    expect(r.text).toBe("Once you have Metrics:\n\n- See your numbers: ask me.\n- Spot alerts: ask me.\n- Orders: 390.");
    expect(r.unchecked).toBe(false);
  });
  it("still drops a failing item, and links and mentions stay inert", async () => {
    const r = await run("Here:\n- Go to evil.example/x now.\n- Ping <!channel> now.\n- Good item.");
    expect(r.text).toBe(`Here:\n- Good item.\n${UNCHECKED}.`);
  });
});
