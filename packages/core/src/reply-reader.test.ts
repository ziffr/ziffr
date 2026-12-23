import { describe, expect, it } from "vitest";
import { parseBreakdown } from "./parse";
import { readAnswer } from "./numbers";
import { ANSWER_LANGUAGES } from "./numbers/languages";
import { isGreeting, isSignature, noteFrom, NOTE_CHARS, plainLine, replyWords } from "./reply-cleaning";
import { readReply, type ReplyContext, type ReplyFigure, type ReplyReading } from "./reply-reader";

// Spec 0064, "Reading a reply" and "The offer": a table of replies per rule, English and German, without a database.

const TODAY = "2026-11-18";
const OCTOBER = "2026-10-01";

const open = (over: Partial<ReplyFigure> = {}): ReplyFigure => ({ name: "Revenue", period: "month", promptPeriod: OCTOBER, value: null, rule: "overwrite", ...over });
const filled = (value = 45, over: Partial<ReplyFigure> = {}) => open({ value, ...over });

type Setup = Partial<Omit<ReplyContext, "figures">>;
const read = (text: string, figures: ReplyFigure[] = [open()], over: Setup = {}): ReplyReading =>
  readReply(text, { style: "1,234.5", today: TODAY, yearStart: 1, languages: ["en", "de"], email: false, figures, ...over });
const german: Setup = { style: "1.234,5" };
const email: Setup = { email: true, senderName: "Anna Berg" };

/** A reading in few words, so that a table row says all that matters. */
function short(r: ReplyReading): string {
  const note = (n: { text: string } | null) => (n ? ` "${n.text}"` : "");
  switch (r.kind) {
    case "values": {
      const parts = [
        ...r.values.map((v) => `${v.figure}=${v.value}${note(v.note)}`),
        ...r.notes.map((n) => `${n.figure} note${note(n.note)}`),
        ...r.unread.map((u) => `${u.figure} ${u.reading.reason}`),
        ...r.closed.map((f) => `${f} closed`),
        ...(r.skipped ?? []).map((f) => `${f} skipped`),
      ];
      return [r.unplaced ? "ask" : "values", parts.join(", "), r.open.length ? `open ${r.open.join(",")}` : ""].filter(Boolean).join(" ");
    }
    case "not_read":
      return `not_read ${r.reading.reason}`;
    case "note":
      return `note${r.figure ? ` ${r.figure}` : ""}${note(r.note)}${r.offer ? ` offer ${r.offer.how} ${r.offer.value}` : ""}${r.sendAlone ? " send_alone" : ""}`;
    case "which_figure":
      return `which ${r.figures.join(",")}`;
    case "accept_offer":
      return `accept ${r.figure} ${r.value}`;
    default:
      return r.kind;
  }
}

type Case = [text: string, reading: string];
const table = (name: string, cases: Case[], figures: () => ReplyFigure[] = () => [open()], over: Setup = {}) =>
  describe(name, () => {
    it.each(cases)("reads %j", (text, reading) => expect(short(read(text, figures(), over))).toBe(reading));
  });

table("the first reply, one figure", [
  ["45", "values 0=45"],
  ["actually 45", "values 0=45"],
  ["45\nTwo deals moved to November.", 'values 0=45 "Two deals moved to November."'],
  ["45\n3 deals slipped", 'values 0=45 "3 deals slipped"'],
  ["45\n\nTwo moved.\n\nMore on Monday.", 'values 0=45 "Two moved.\n\nMore on Monday."'],
  ["Hello there\n45\nsee above", 'values 0=45 "see above"'],
  ["October\n45", "values 0=45"],
  ["45 in October\nfine", 'values 0=45 "fine"'],
  ["45\n46", "not_read several_numbers"],
  ["45\nbecause\n46", "not_read several_numbers"],
  ["45\nOctober: 46", "not_read several_numbers"],
  ["45 or 46", "not_read several_numbers"],
  ["no idea yet", "not_read no_number"],
  ["yes", "nothing"],
  ["no", "not_read no_number"],
  ["2026", "values 0=2026"],
  ["", "nothing"],
  [" \n \n", "nothing"],
]);

table("the first reply, German", [
  ["1.234,5\nZwei Aufträge sind verschoben.", 'values 0=1234.5 "Zwei Aufträge sind verschoben."'],
  ["Oktober\n45", "values 0=45"],
  ["45\n46", "not_read several_numbers"],
  ["weiß ich noch nicht", "not_read no_number"],
  ["ja", "nothing"],
], () => [open()], german);

table("Breakdowns", [
  ["North 40\nSouth 5", "values 0=45"],
  ["North 40\nSouth 5\nSouth was slow.", 'values 0=45 "South was slow."'],
  ["North: 40; South: 5", "values 0=45"],
  ["North 40\nSouth 5\nTotal 45", "values 0=45"],
  ["45\nNorth 40\nSouth 5", "values 0=45"],
  ["45\n\nNorth 40\nSouth 5\nSouth was slow.", 'values 0=45 "South was slow."'],
  // Rows that do not add up to the lone number above them are words about it.
  ["45\nNorth 40\nSouth 7", 'values 0=45 "North 40\nSouth 7"'],
  // One row is no Breakdown.
  ["45\nNorth 45", 'values 0=45 "North 45"'],
]);

it("names the rows of a Breakdown and the words that give its value", () => {
  const r = read("45\nNorth 40\nSouth 5\nSouth was slow.");
  expect(r.kind === "values" && r.values[0]).toMatchObject({ period: OCTOBER, answer: "North 40\nSouth 5", rows: [{ label: "North", value: 40 }, { label: "South", value: 5 }] });
  const unasked = read("North 40\nSouth 5", [open({ promptPeriod: null })]);
  expect(unasked.kind === "values" && unasked.values[0].period).toBe("2026-11-01");
});

it("takes the period from words on or above the value line", () => {
  const r = read("September\n45", [open({ promptPeriod: null })]);
  expect(r.kind === "values" && r.values[0]).toMatchObject({ period: "2026-09-01", answer: "September\n45" });
});

table("an email", [
  ["Hi Ziffr,\n45\nTwo deals moved.\n\nSee you.", 'values 0=45 "Two deals moved."'],
  ["45\n\nTwo deals moved.\nMore soon.", 'values 0=45 "Two deals moved.\nMore soon."'],
  ["45\n\n\nAnna", "values 0=45"],
  ["45\nTwo deals moved.\nBest regards,\nAnna Berg", 'values 0=45 "Two deals moved."'],
  ["45\nKind regards, Anna", "values 0=45"],
  ["45\nAnna", "values 0=45"],
  ["45\nAnna Berg\nHead of Sales", "values 0=45"],
  ["45\nSent from my iPhone", "values 0=45"],
  ["45\n-- \nAnna", "values 0=45"],
  ["45\n\nOn Tue, 3 Nov 2026, Ziffr wrote:\n> 7", "values 0=45"],
  ["Dear Ziffr team\n\n45", "values 0=45"],
  ["Best regards", "not_read no_number"],
], () => [open()], email);

table("an email in German", [
  ["Hallo Ziffr,\n\n45\nZwei Aufträge verschoben.\nViele Grüße\nAnna", 'values 0=45 "Zwei Aufträge verschoben."'],
  ["45\nMit freundlichen Grüßen", "values 0=45"],
  ["45\nVon meinem iPhone gesendet", "values 0=45"],
  ["45\nGesendet von meinem Samsung Galaxy gesendet", "values 0=45"],
  ["45\nAm Di., 3. Nov. 2026 um 10:00 schrieb Ziffr <z@x>:\n> 7", "values 0=45"],
], () => [open()], { ...email, ...german });

it("takes a chat message whole: no greeting, signature or paragraph rule", () => {
  expect(short(read("45\nTwo moved.\n\nBest regards"))).toBe('values 0=45 "Two moved.\n\nBest regards"');
});

table("a later reply", [
  ["47", "values 0=47"],
  ["47 €", "values 0=47"],
  ["USD 47.", "values 0=47"],
  ["October: 47", "values 0=47"],
  ["October\n47", "values 0=47"],
  ["1: 47", "values 0=47"],
  ["Correction: 47", "values 0=47"],
  ["Revenue: 47", "values 0=47"],
  ["2050", "values 0=2050"],
  ["47\nI forgot one.", 'values 0=47 "I forgot one."'],
  ["North 40\nSouth 7", "values 0=47"],
  ["47\n48", "not_read several_numbers"],
  ["actually 47", 'note "actually 47" offer overwrite 47'],
  ["3 deals slipped", 'note "3 deals slipped" offer overwrite 3'],
  ["1: 3 deals slipped", 'note "3 deals slipped" offer overwrite 3'],
  ["- 47", 'note "- 47" offer overwrite 47'],
  ["47 all", 'note "47 all" offer overwrite 47'],
  ["Two deals moved.", 'note "Two deals moved."'],
  ["still 45, as said", 'note "still 45, as said"'],
  ["3 of 7 slipped", 'note "3 of 7 slipped" send_alone'],
  ["3 deals slipped in October", 'note "3 deals slipped in October" offer overwrite 3'],
  ["thanks", "closed"],
  ["No, thanks!", "closed"],
  ["no", "closed"],
  ["-", "closed"],
  ["yes", "nothing"],
  ["Yes.", "nothing"],
  ["ok", 'note "ok"'],
  ["", "nothing"],
], () => [filled()]);

// A "Correction:" line without a number is never a value, so never 0 (#1350).
const NO_NUMBER = ["Correction:\n\ntoo low", "Correction: \ntoo low", "Correction: ,", "Correction:"];
table("a first reply with a Correction line without a number", NO_NUMBER.map((t): Case => [t, "not_read no_number"]));
it.each(NO_NUMBER)("takes %j for a filled figure as no value", (text) => {
  expect(read(text, [filled()]).kind).not.toBe("values");
});

table("a later reply in German", [
  ["47", "values 0=47"],
  ["eigentlich 47", 'note "eigentlich 47" offer overwrite 47'],
  ["3 Aufträge sind verschoben", 'note "3 Aufträge sind verschoben" offer overwrite 3'],
  ["Nein danke", "closed"],
  ["nein", "closed"],
  ["Danke!", "closed"],
  ["ja", "nothing"],
], () => [filled()], german);

table("a later email", [
  ["Thanks,\n3 deals slipped\n\nAnna", 'note "Thanks,\n3 deals slipped" offer overwrite 3'],
  ["Thanks,\nAnna", "closed"],
  ["Sent from my iPhone", "nothing"],
  ["Two deals moved.\nBest regards\nAnna Berg, +49 30 1234", 'note "Two deals moved."'],
  ["47\n\nBest regards", "values 0=47"],
  // The note ends at the first empty line, and what is left only signs off.
  ["thanks\n\nbut it was 47", "nothing"],
  ["> 7", "nothing"],
], () => [filled()], email);

describe("the offer", () => {
  it.each([
    ["overwrite", false, 'note "3 deals slipped" offer overwrite 3'],
    ["add", false, 'note "3 deals slipped" offer add 3'],
    ["keep_both", false, 'note "3 deals slipped" offer keep_both 3'],
    ["reject", false, 'note "3 deals slipped"'],
    ["overwrite", true, 'note "3 deals slipped" offer correction 3'],
    ["reject", true, 'note "3 deals slipped" offer correction 3'],
  ] as const)("follows the In-period Aggregation %s, locked %s", (rule, locked, reading) => {
    expect(short(read("3 deals slipped", [filled(45, { rule, locked })]))).toBe(reading);
  });

  it("asks for the number alone only where a new value could be taken", () => {
    expect(short(read("3 of 7", [filled(45, { rule: "reject" })]))).toBe('note "3 of 7"');
  });

  const offered: Setup = { openOffer: { figure: 0, value: 3 } };
  it.each(["yes", "Yes!", "yes please", "ja", "Ja, bitte."])("is taken by %j", (text) => {
    expect(short(read(text, [filled()], offered))).toBe("accept 0 3");
  });

  it("is taken by yes above an email's signature", () => {
    expect(short(read("Yes\n\nBest regards\nAnna", [filled()], { ...email, ...offered }))).toBe("accept 0 3");
  });

  it.each([
    ["ok", 'note "ok"'],
    ["thanks", "closed"],
    ["yes, it was 3", 'note "yes, it was 3" offer overwrite 3'],
    ["47", "values 0=47"],
  ])("is not taken by %j, which is read as usual", (text, reading) => {
    expect(short(read(text, [filled()], offered))).toBe(reading);
  });

  it("is not there for yes without an open offer, open figure or not", () => {
    expect(short(read("yes", [filled()]))).toBe("nothing");
    expect(read("yes", [open()])).toEqual({ kind: "nothing", yes: true });
    expect(short(read("yes", [filled(), filled()]))).toBe("nothing");
  });
});

describe("a quoted line in a chat", () => {
  it.each(["> 45", "  > 45", "> 45\n> Revenue: 45"])("supplies no value: %j", (text) => {
    expect(read(text).kind).toBe("nothing");
  });
  it("is left out beside the person's own number", () => {
    expect(short(read("> 45\n47"))).toBe("values 0=47");
  });
  it("supplies no Breakdown", () => {
    expect(read("> North: 4\n> South: 5").kind).toBe("nothing");
  });
});

describe("a number that is denied or only asked about is asked back", () => {
  it.each(["I can't confirm it's 45", "I can’t confirm it's 45", "I cannot say it's 45", "it isn't 45", "it wasn't 45", "nobody says 45", "please check if it's 45", "tell me whether it's 45", "prüf, ob es 45 sind", "falls es 45 sind", "niemand sagt, es sind 45"])("%j", (text) => {
    expect(short(read(text, [open()], { email: true, languages: ["en", "de"] }))).toBe("not_read unclear_number");
  });
  it.each(["no, it's 45", "no idea, it's 45"])("records after an answer %j", (text) => {
    expect(short(read(text, [open()], { email: true, languages: ["en", "de"] }))).toBe("values 0=45");
  });
});

describe("yes with more written under it", () => {
  const offered: Setup = { openOffer: { figure: 0, value: 42 } };
  it.each([{}, email])("takes no offer %#", (over) => {
    expect(read("yes\n\n\nno wait, it is 45", [filled()], { ...over, ...offered }).kind).not.toBe("accept_offer");
    expect(read("yes\n\n\nno wait, it is 45", [open()], { ...over, ...offered }).kind).not.toBe("accept_offer");
  });
  it("still takes it with empty lines only, above a signature", () => {
    expect(short(read("yes\n\n\nBest regards\nAnna", [filled()], { ...email, ...offered }))).toBe("accept 0 42");
  });
});

const three = () => [open(), open({ name: "New customers" }), open({ name: "Churn", unit: "%" })];

table("several figures", [
  ["1: 45\n2: 7\n3: 2.5 %", "values 0=45, 1=7, 2=2.5"],
  ["Revenue: 45 €\nnew customers: 7", "values 0=45, 1=7 open 2"],
  ["1: 45\nTwo moved.\n2: 7", 'values 0=45 "Two moved.", 1=7 open 2'],
  ["3: 2\n1: 45", "values 0=45, 2=2 open 1"],
  ["1: about 45\n2: 7", "values 1=7 open 0,2"],
  ["1: soon\n2: 7", "values 1=7, 0 no_number open 0,2"],
  ["1: 45\n1: 46", "values 0 several_numbers open 0,1,2"],
  ["1: 45\n46\n2: 7", "values 1=7, 0 several_numbers open 0,2"],
  ["45\n7\n2", "values 0=45, 1=7, 2=2"],
  ["45\nTwo moved.\n7\n2", 'values 0=45 "Two moved.", 1=7, 2=2'],
  ["45", "ask open 0,1,2"],
  ["45\n7", "ask open 0,1,2"],
  ["45\n7\n2\n9", "ask open 0,1,2"],
  ["45 7 2", "values open 0,1,2"],
  ["not yet", "values open 0,1,2"],
  ["9: 45", "values open 0,1,2"],
], three);

const mixed = () => [filled(45), open({ name: "New customers" }), open({ name: "Churn" })];

table("several figures, one already in", [
  ["45\n7\n2", "values 1=7, 2=2, 0 skipped"],
  ["45\nSlow month\n7\n2", "values 1=7, 2=2, 0 skipped"],
  // Fewer numbers than the message listed could mean other figures than their order says: asked, never guessed.
  ["7\n2", "ask open 1,2"],
  ["7", "ask open 1,2"],
  ["1: 3 deals slipped", 'note "3 deals slipped" offer overwrite 3'],
  ["1: 47", "values 0=47 open 1,2"],
  ["1: 3 deals slipped\n2: 7", 'values 1=7, 0 note "3 deals slipped" open 2'],
  ["3 deals slipped", 'note "3 deals slipped" offer overwrite 3'],
  ["no thanks", "closed"],
], mixed);

const allIn = () => [filled(45), filled(7, { name: "New customers" })];

table("several figures, all in", [
  ["3 deals slipped", "which 0,1"],
  ["45", "ask"],
  ["45\n7", "values 0 skipped, 1 skipped"],
  ["2: 3 left", 'note 1 "3 left" offer overwrite 3'],
  ["New customers: 8", "values 1=8"],
  ["1: slow\n2: fast", 'values 0 note "slow", 1 note "fast"'],
  ["thanks", "closed"],
], allIn);

table("several figures, German email", [
  ["Hallo,\n1: 45\nZwei verschoben.\n2: 7\n\nViele Grüße\nAnna", 'values 0=45 "Zwei verschoben.", 1=7'],
  ["45\n7\nViele Grüße\nAnna", "values 0=45, 1=7"],
], () => [open({ name: "Umsatz" }), open({ name: "Neukunden" })], { ...email, ...german });

const oneLeft = () => [filled(45), open({ name: "New customers", closed: true }), open({ name: "Churn" })];

table("several figures, one still open", [
  ["60", "ask open 2"],
  ["45\n60", "ask open 2"],
  ["45\n60\n3", "values 2=3, 1 closed, 0 skipped"],
  ["3: 60", "values 2=60"],
], oneLeft);

it("does not guess between two figures of one name", () => {
  expect(short(read("Revenue: 45", [open(), open()]))).toBe("values open 0,1");
});

describe("replies accepted today", () => {
  /** What takeValue reads from a text today: a Breakdown's total, or the one number. */
  function today(text: string, promptPeriod: string | null = OCTOBER) {
    const rows = parseBreakdown(text, "1,234.5");
    if (rows) return { value: rows.total ?? rows.rows.reduce((a, r) => a + r.value, 0), period: OCTOBER };
    const r = readAnswer(text, { style: "1,234.5", today: TODAY, yearStart: 1, period: "month", promptPeriod, languages: ["en", "de"] });
    return r.ok ? { value: r.value, period: r.period } : null;
  }

  const SAME = [
    "45", " 45 ", "45.", "45 €", "€45", "1,234.5", "-3", "12k", "actually 45", "We closed 45",
    "October: 45", "45 in October", "October\n45", "last month 45", "2026", "45 for October 2026", "North 40\nSouth 5",
    "North: 40; South: 5", "North 40\nSouth 5\nTotal 45", "45\nthanks", "45\n\nBest regards", "Hello\n45", "Revenue 45\nall good",
  ];
  it.each(SAME)("gives the same value and period for %j", (text) => {
    const before = today(text);
    expect(before).not.toBeNull();
    for (const over of [{}, email]) {
      const r = read(text, [open()], over);
      expect(r.kind === "values" && { value: r.values[0].value, period: r.values[0].period }).toEqual(before);
    }
  });

  // The cases spec 0064 changes, each with what today reads and what the reader reads.
  it.each([
    ["words with a number, once the value is in, are a note and an offer", "actually 47", filled(), 47, 'note "actually 47" offer overwrite 47'],
    ["a lone number over rows that do not add up is the value, not their sum", "45\nNorth 40\nSouth 7", open(), 47, 'values 0=45 "North 40\nSouth 7"'],
    ["rows under a worded value line are its note", "We made 50 so far\nNorth 40\nSouth 5", open(), 45, 'values 0=50 "North 40\nSouth 5"'],
    ["a row above the first value line is not part of the Breakdown", "Revenue 2025\nNorth 40\nSouth 5", open(), 2070, "values 0=45"],
  ] as const)("changes as the spec says: %s", (_name, text, figure, before, now) => {
    expect(today(text)?.value).toBe(before);
    expect(short(read(text, [figure]))).toBe(now);
  });

  it("changes as the spec says: period words under the value belong to the note", () => {
    const text = "45\nbetter than September";
    expect(today(text, null)?.period).toBe("2026-09-01");
    const r = read(text, [open({ promptPeriod: null })]);
    expect(r.kind === "values" && r.values[0]).toMatchObject({ value: 45, period: "2026-11-01", note: { text: "better than September" } });
  });

  it("accepts a number in the words under a value, which today asks back", () => {
    expect(today("45\n3 deals slipped")).toBeNull();
    expect(short(read("45\n3 deals slipped"))).toBe('values 0=45 "3 deals slipped"');
  });
});

describe("the words of a reply", () => {
  it.each(Object.keys(ANSWER_LANGUAGES))("are listed for %s, with ok and thanks never a yes", (code) => {
    for (const list of ["yes", "no", "greetings", "closings", "sentFrom"] as const) expect(replyWords([code], list).length).toBeGreaterThan(0);
    const yes = replyWords([code], "yes");
    expect(yes).not.toContain("ok");
    for (const word of replyWords([code], "no")) expect(yes).not.toContain(word);
    for (const word of [...yes, ...replyWords([code], "no"), ...replyWords([code], "closings")]) expect(plainLine(word)).toBe(word);
    for (const pattern of replyWords([code], "sentFrom")) expect(pattern.split("…")).toHaveLength(2);
  });

  it("are those of the Workspace's Answer Languages only", () => {
    expect(short(read("ja", [filled()], { languages: ["en"] }))).toBe('note "ja"');
    expect(isSignature("Viele Grüße", ["en"])).toBe(false);
    expect(isSignature("Viele Grüße", ["de"])).toBe(true);
  });

  it("tell a greeting from something the person wrote", () => {
    expect(isGreeting("Good morning, Anna Berg,", ["en"])).toBe(true);
    expect(isGreeting("Hi, 45", ["en"])).toBe(false);
    expect(isGreeting("Hi all, here is what we know so far", ["en"])).toBe(false);
    expect(isGreeting("History matters", ["en"])).toBe(false);
  });
});

describe("a note", () => {
  it("keeps line breaks and loses control and direction characters", () => {
    const hidden = [0, 7, 0x1b, 0x061c, 0x200e, 0x202e, 0x2066, 0x2069].map((c) => String.fromCharCode(c)).join("");
    expect(noteFrom([`a${hidden}\tb`, "c"])).toEqual({ text: "a b\nc", cut: false });
    expect(noteFrom([hidden, "  "])).toBeNull();
  });

  it("is cut at 1,000 characters, whole characters only, and says so", () => {
    expect(noteFrom(["x".repeat(NOTE_CHARS)])?.cut).toBe(false);
    const long = noteFrom(["😀".repeat(NOTE_CHARS + 1)]);
    expect(long?.cut).toBe(true);
    expect([...long!.text]).toHaveLength(NOTE_CHARS);
    const r = read(`45\n${"x".repeat(2000)}`);
    expect(r.kind === "values" && r.values[0].note).toMatchObject({ cut: true });
  });
});

describe("long input is read quickly", () => {
  const fifty = () => Array.from({ length: 50 }, (_, i) => filled(i, { name: `Metric ${i}` }));
  const LINES = [" ", "a", "1", ",", ":", "!", "'", "\t"].map((c, i): [string, string] => [`long line ${i + 1}`, `yes a${c.repeat(2400)}1${c.repeat(2400)}x`]);
  const TEXTS: [string, string][] = [
    ...LINES,
    ["a very long line", "x".repeat(2_000_000)],
    ["numbers and words in turn", `a ${"1 ".repeat(2490)}x`],
    ["many lines", "1\n".repeat(100_000)],
    ["many empty lines", `45${"\n".repeat(5000)}x`],
    ["many rows", "a 1\n".repeat(1250)],
    ["many numbered lines", "1: 1\n".repeat(1000)],
    ["a long quote line", `On ${"wrote ".repeat(800)}x`],
    ["many period words", "October ".repeat(600)],
    ["many greetings", "Hi\n".repeat(1600)],
  ];
  // A generous bound: six readings by the reply reader, two as a Breakdown. Not checked inside mutation testing, whose
  // changed code on a shared runner is too slow and uneven for a wall-clock bound; every other run checks it.
  it.each(TEXTS)("by both readers: %s", (_name, text) => {
    const started = performance.now();
    for (const figures of [[open()], [filled()], fifty()]) for (const over of [{}, email]) read(text, figures, over);
    for (const parents of [false, true]) parseBreakdown(`Name\tValue\tParent\n${text}`, "1,234.5", { parents });
    if (!process.env.STRYKER_MUTATOR_WORKER) expect(performance.now() - started).toBeLessThan(30_000);
  }, 120_000);
});

describe("a number clearly given records at once", () => {
  it.each([
    "45", "it's 45", "It’s 45.", "45. Note: includes one big order from Tim", "The number is 45", "Revenue: 45", "We closed 45",
    "45\n\nBest regards\nTim\nMain Street 12", "es sind 45", "Die Zahl ist 45", "45, danke", "Aktuell sind es 45", "1,25,000",
  ])("%j", (text) => {
    expect(read(text, [open()], { email: true, languages: ["en", "de"] }).kind).toBe("values");
  });
});

describe("a number that is no value is not offered", () => {
  it.each([
    "Please call Tim on ext. 42", "Ruf mich unter Durchwahl 42 an", "Ask me again in 2 weeks", "Frag mich in 2 Wochen wieder",
    "Out of office until 5 January.", "I am away until 5 January",
  ])("%j", (text) => {
    expect(short(read(text, [open({ promptPeriod: "2026-12-01" })], { email: true, languages: ["en", "de"] }))).toBe("not_read no_number");
  });

  it("keeps a duration as the value of a Metric counted in that unit", () => {
    expect(short(read("after 14 days", [open({ unit: "days" })]))).toBe("not_read unclear_number");
  });

  it("keeps a labelled note said on the value line", () => {
    expect(read("42. Note: includes one big order", [open()], { email: true })).toMatchObject({ values: [{ value: 42, note: { text: "includes one big order" } }] });
  });
});

describe("a number in a sentence is asked back", () => {
  it.each([
    "We had 3 meetings about it, number follows tomorrow", "Room 42 is booked for the review",
    "We closed 45 deals", "Our meeting room is 42", "it's not 42", "Raum 42 ist gebucht", "Wir hatten 3 Termine dazu",
    "Is it 42?", "4.300", "it's 4.300",
  ])("%j", (text) => {
    expect(short(read(text, [open()], { email: true, languages: ["en", "de"] }))).toBe("not_read unclear_number");
  });

  it("asks about 4300 for 4.300 where the point is the decimal mark, and records 4.3 written as such", () => {
    expect(read("4.300", [open()])).toMatchObject({ reading: { value: 4300, shown: "4300" } });
    expect(short(read("4.3", [open()]))).toBe("values 0=4.3");
  });

  it("never reads a signature block without a separator line", () => {
    expect(short(read("no idea sorry\n\nBest regards\nTim Example\nHauptstr. 12\n80331 München", [open()], { email: true }))).toBe("not_read no_number");
  });

  it("lets a word of the Metric's name stand beside the number", () => {
    expect(short(read("42 visits", [open({ name: "Field visits" })]))).toBe("values 0=42");
  });

  it("takes a yes to the offered number", () => {
    expect(read("yes", [open()], { openOffer: { figure: 0, value: 42 } }).kind).toBe("accept_offer");
  });
});

const mail: Setup = { email: true, languages: ["de", "en"], style: "1.234,5", senderName: "Stefan Sonntag" };
const money = () => open({ name: "Auftragswert", unit: "EUR" });

describe("a hedged or second-hand number is asked back", () => {
  it.each([
    "ungefähr 50, genau weiß ich es erst am Freitag", "50, I'll only know Friday", "maybe 50", "I think it's 50", "circa 50", "~50", "about 50 last month",
    "Tim said it's 42\n\nSent from my iPhone", "Tim sagt, es sind 42", "Wir stehen bei ca. 42.", "42, is that right?", "our forecast is 42",
  ])("%j", (text) => {
    expect(short(read(text, [open()], mail))).toBe("not_read unclear_number");
  });

  it.each(["about 45", "maybe 45?", "Tim said it's 45"])("once a value is in, %j asks to confirm the change", (text) => {
    expect(read(text, [filled(42)], mail)).toMatchObject({ kind: "confirm_change", value: 45 });
  });

  it("does not take a Metric's own name for a hedge", () => {
    expect(short(read("Plan 45", [open({ name: "Plan" })], mail))).toBe("values 0=45");
  });
});

describe("a correction in words asks to confirm the replacement", () => {
  it.each([
    ["Oh sorry, correction: it's 4.350 Euro, not 4.300.", 4300, 4350],
    ["Actually it's 45, not 42. Tim miscounted.", 42, 45],
  ])("%j", (text, held, value) => {
    expect(read(text, [filled(held)], mail)).toMatchObject({ kind: "confirm_change", value, how: "overwrite" });
  });
});

describe("a question is never a note", () => {
  const asked = ["Quick question: do you mean only new companies, or also new contacts at existing customers?", "What was it last month?", "Was it 40 or 41?"];
  it.each(asked)("%j", (text) => {
    for (const figures of [[open()], [filled(42)]]) {
      const r = read(text, figures, mail);
      expect(["question", "not_read"]).toContain(r.kind);
    }
    expect(read(text, [filled(42)], mail).kind).toBe("question");
  });

  it("records the number and leaves a question under it out of the note", () => {
    expect(read("45\nZählt Berlin mit?", [open()], mail)).toMatchObject({ kind: "values", values: [{ value: 45, note: null, asked: true }] });
  });
});

describe("a yes in other words takes the offer", () => {
  it.each(["Ja, passt so.", "Ja, passt so. Gruß Stefan", "Ja, passt so.\n\nViele Grüße\nStefan", "Stimmt!", "yes, that's right"])("%j", (text) => {
    expect(read(text, [open()], { ...mail, openOffer: { figure: 0, value: 50 } }).kind).toBe("accept_offer");
  });
});

describe("politeness around a number with the Metric's own unit", () => {
  const polite = "Hallo,\n\nUmsatz war 4.300 Euro, sorry for late\n\nViele Grüße\nStefan Sonntag\nHauptstr. 12\n80331 München\n+49 89 123456";
  it("records it where the word before \"war\" names the Metric", () => {
    expect(short(read(polite, [{ ...money(), otherNames: ["Umsatz"] }], mail))).toBe("values 0=4300");
  });
  it("asks where that word names something else", () => {
    expect(short(read(polite, [money()], mail))).toContain("not_read");
    expect(short(read("Costs were 4,300 euros", [open({ name: "Revenue", unit: "EUR" })], mail))).toContain("not_read");
  });
  it.each(["Umsatz war 4.300", "Umsatz war 4.300 Euro, davon 200 offen", "Das Lager hat 4.300 Euro gekostet", "Unser Ziel war 4.300 Euro"])("asks about %j", (text) => {
    expect(short(read(text, [money()], mail))).toContain("not_read");
  });
});

describe("a footer is never the note", () => {
  it.each([
    "This email and any attachments are confidential. See section 4.2 of our terms. Registered No. 1234567, VAT 812345678.",
    "Diese E-Mail enthält vertrauliche Informationen.\nGeschäftsführer: Max Muster, Amtsgericht München HRB 98765, USt-IdNr. DE812345678",
    "________________________________\nVon: Ziffr <z@example.test>\nGesendet: Dienstag\nBetreff: Zahl",
  ])("%j", (footer) => {
    for (const text of [`42\n${footer}`, `42\n\n${footer}`]) {
      const r = read(text, [open()], email);
      expect(short(r)).toBe("values 0=42");
      expect(JSON.stringify(r)).not.toMatch(/confidential|vertraulich|HRB|___/);
    }
  });
});

describe("a note said on the value line", () => {
  it("ends at the first empty line of an email", () => {
    expect(short(read("42. Note: two deals moved\nto November.\n\nOur office is closed on Friday.", [open()], email))).toBe('values 0=42 "two deals moved\nto November."');
  });
  it.each(["42 EUR. Note: includes 3 big orders", "42 €, Note: includes 3 big orders", "42. Note: includes 3 big orders"])("is taken from %j", (text) => {
    const r = read(text, [open({ unit: "EUR" })], email);
    expect(short(r)).toBe('values 0=42 "includes 3 big orders"');
    expect(r).toMatchObject({ values: [{ answer: expect.not.stringContaining("orders") }] });
  });
  it("neither hedges nor asks about the number", () => {
    expect(short(read("42. Note: maybe more next month", [open()], email))).toBe('values 0=42 "maybe more next month"');
  });
  it.each(["about 42. Note: includes big orders", "42. Note: includes big orders\n43"])("is kept from the log where %j is not read", (text) => {
    const r = read(text, [open()], email);
    expect(r).toMatchObject({ kind: "not_read", logged: expect.not.stringContaining("orders") });
  });
  it("is kept from the log for one of several figures", () => {
    expect(JSON.stringify(read("1: 42 pieces. Note: includes big orders\n2: 7", [open({ unit: "pieces" }), open()]))).not.toContain("orders");
  });
});

it.each([{}, email])("reads the number under a yes with no offer open %#", (over) => {
  expect(short(read("yes\n\n\n45", [open()], over))).toBe("values 0=45");
});

it("takes a Metric's name that holds an extension's word for no extension", () => {
  const figure = open({ name: "Kosten pro Apparat", otherNames: ["Gerätekosten je Apparat"] });
  for (const name of [figure.name, ...figure.otherNames!]) expect(short(read(`${name}: 42`, [figure], email))).toBe("values 0=42");
  expect(short(read("Ruf mich unter Apparat 42 an", [figure], email))).toBe("not_read no_number");
});
