// The router's ladder, row by row from spec 0119 (no database, no model).
import { describe, expect, it } from "vitest";
import type { CaptureContext, CaptureFigure } from "./capture-reading";
import { cannotAnswerHere, languageOf, readActCommand, readsAsQuestion, routeMessage, type Routed, asksForNewMetric, createMetricReply, routeWords } from "./chat-router";

const context: CaptureContext = { style: "1,234.5", today: "2026-11-18", languages: ["en", "de"], yearStartOf: () => 1 };
let next = 0;
const figure = (name: string, over: Partial<CaptureFigure> = {}): CaptureFigure => ({ id: ++next, name, otherNames: [], unit: "", format: "number", period: "month", rule: "overwrite", ...over });
const revenue = figure("Revenue", { otherNames: ["Umsatz"] });
const orders = figure("Orders");
const churn = figure("Churn");
const visits = figure("How many visits");
const figures = [revenue, orders, churn, visits];
const route = (text: string, reply = false): Routed => routeMessage({ app: "telegram", text, reply, figures, context });
const at = (text: string) => { const r = route(text); return r.step === 3 ? r.kind : r.step === 2 ? `2:${r.command}` : r.step === 4 ? `4:${r.shape}` : `${r.step}`; };

describe("a yes that names a change", () => {
  it("keeps the named change, in both languages, and a bare yes names none", () => {
    expect(readActCommand("yes send back")).toEqual({ verb: "yes", confirms: "send_back" });
    expect(readActCommand("ja zurückgeben")).toEqual({ verb: "yes", confirms: "send_back" });
    expect(readActCommand("yes approve")).toEqual({ verb: "yes", confirms: "approve" });
    expect(readActCommand("ja genehmigen")).toEqual({ verb: "yes", confirms: "approve" });
    expect(readActCommand("ja erledigt")).toEqual({ verb: "yes", confirms: "done" });
    expect(readActCommand("yes close")).toEqual({ verb: "yes", confirms: "close" });
    expect(readActCommand("ja antworten")).toEqual({ verb: "yes", confirms: "reply" });
    for (const t of ["yes", "ja", "ok"]) expect(readActCommand(t)).toEqual({ verb: "yes" });
  });
});

describe("routeMessage", () => {
  it.each([
    ["undo", "2:undo"], ["help", "2:help"], ["hilfe", "2:help"], ["/help", "2:help"], ["stop", "2:stop"],
    ["what is waiting for me", "2:waiting"], ["my tasks", "2:waiting"], ["was wartet auf mich", "2:waiting"], ["done 2", "2:act"], ["reply 1 on it", "2:act"], ["send back 3 check the date", "2:act"], ["yes", "2:act"], ["ja", "2:act"], ["ok", "2:act"], ["yes approve", "2:act"], ["ja genehmigen", "2:act"], ["round-up", "2:round_up"], ["week", "2:round_up"], ["month", "2:round_up"], ["/ziffr", "2:round_up"], ["/ziffr week", "2:round_up"], ["my week", "2:my_week"], ["/ziffr my week", "2:my_week"],
    ["how can you help me", "2:help"], ["How can you help me?", "2:help"], ["what can you do", "2:help"], ["was kannst du", "2:help"], ["Was kannst du?", "2:help"], ["wie kannst du mir helfen", "2:help"],
    ["which metrics do i have", "2:my_metrics"], ["list my metrics", "2:my_metrics"], ["my metrics", "2:my_metrics"], ["welche Metriken habe ich?", "2:my_metrics"], ["meine Metriken", "2:my_metrics"],
    ["forget this", "2:forget"], ["Forget that!", "2:forget"], ["forget everything", "2:forget"], ["forget our conversation.", "2:forget"], ["start over", "2:forget"],
    ["vergiss das", "2:forget"], ["Vergiss es!", "2:forget"], ["vergiss alles", "2:forget"], ["vergiss unser Gespräch", "2:forget"], ["neu anfangen", "2:forget"],
    ["hi", "2:greeting"], ["Hallo", "2:greeting"], ["thanks!", "2:thanks"], ["danke", "2:thanks"],
    ["/workspace Club", "2:workspace"], ["workspace", "2:workspace"],
    ["Orders 42", "unasked_value"], ["Umsatz 1.234,50 August", "unasked_value"], ["42", "unasked_value"], ["revenue august 12", "unasked_value"],
    ["how are we doing?", "4:home"], ["wie läuft es?", "4:home"], ["how is churn?", "4:one_metric"], ["revenue august", "4:one_metric"],
    ["what is due", "4:my_week"], ["was ist fällig?", "4:my_week"], ["who has not answered?", "4:who_not_answered"],
    ["why is churn up?", "4:why"], ["warum steigt Churn?", "4:why"],
    ["what should we do about churn?", "5"], ["Was sollen wir gegen Abwanderung tun?", "5"], ["comment ça va ?", "5"], ["tell me a joke", "5"],
    ["revenue 42?", "did_you_mean"], ["Umsatz 42?", "did_you_mean"], ["what is 42 for revenue", "did_you_mean"],
  ])("%s -> %s", (text, expected) => expect(at(text)).toBe(expected));

  it.each([
    ["how we are going this month?", "4:home"], ["how are we going?", "4:home"], ["how we are doing?", "4:home"], ["how we are doing", "4:home"], ["how we doing", "4:home"], ["how are we doing", "4:home"],
    ["Hello, how we are doing?", "4:home"], ["hi how we are doing", "4:home"], ["Hallo, wie wir stehen", "4:home"],
    ["what you can do", "2:help"], ["And what you can do for me?", "2:help"], ["Hello, what you can do for me?", "2:help"], ["Hallo, was du kannst?", "2:help"],
    ["which numbers I have", "2:my_metrics"], ["Which numbers I have here?", "2:my_metrics"], ["Hi Ziffr, which metrics do I have?", "2:my_metrics"], ["welche Zahlen ich habe", "2:my_metrics"],
    ["Hello, which numbers I have here? And what you can do for me?", "2:my_metrics"],
  ])("non-native wording: %s -> %s", (text, expected) => expect(at(text)).toBe(expected));

  it("asks for both when both are asked", () => {
    expect(route("Hello, which numbers I have here? And what you can do for me?")).toMatchObject({ command: "my_metrics", argument: "help" });
    expect(route("which numbers I have")).toMatchObject({ argument: "" });
  });

  it("a greeting in front never makes a sentence record or change anything", () => {
    for (const t of ["hello, undo", "hi stop", "hello yes", "hi, forget this", "hello done 2", "hello, approve 1"]) expect(["2:undo", "2:stop", "2:act", "2:forget"], t).not.toContain(at(t));
    expect(at("Hello, Orders 42")).toBe("unasked_value");
    expect(at("hi, which numbers I have? Orders 42")).toBe("unasked_value");
    for (const t of ["which numbers I have to send", "what you can do about churn", "tell them how we are doing the invoicing", "hello, which numbers I have here and delete them"]) expect(at(t), t).toBe("5");
  });

  it("'forget this' is the whole message: a longer question about a Metric is not it", () => {
    for (const t of ["forget this Metric", "please forget this", "should we forget this deal?", "vergiss das Budget nicht"]) expect(at(t)).not.toBe("2:forget");
  });

  it("a Metric named like 'my metrics' is looked up by its name, not listed", () => {
    const mine = figure("Meine Kennzahlen");
    const r = routeMessage({ app: "telegram", text: "Meine Kennzahlen", reply: false, figures: [mine, ...figures], context });
    expect(r.step === 2 && r.command === "my_metrics").toBe(false);
    expect(route("Meine Kennzahlen").step === 2).toBe(true);
  });

  it("a reply or button press is step 1, whatever it says", () => {
    expect(route("why is churn up?", true)).toEqual({ step: 1 });
  });

  it("never returns unasked_value for a question", () => {
    for (const q of ["revenue 42?", "what is 42?", "wie viel ist 42?", "is 5 ok", "Orders 5?"]) {
      const r = route(q);
      expect(r.step === 3 && r.kind === "unasked_value", q).toBe(false);
    }
  });

  it("keeps the number and Metric of a did-you-mean", () => {
    expect(route("revenue 42?")).toMatchObject({ step: 3, kind: "did_you_mean", metricId: revenue.id, number: "42", keep: "Revenue 42" });
  });

  it("does not offer a record where a period or a second number would be lost", () => {
    expect(route("revenue 42 in august?")).not.toMatchObject({ kind: "did_you_mean" });
    expect(route("revenue 42 or 43?")).not.toMatchObject({ kind: "did_you_mean" });
  });

  it("a Metric's own name that starts like a question word is a name", () => {
    expect(readsAsQuestion("How many visits 12", figures)).toBe(false);
    expect(at("How many visits 12")).toBe("unasked_value");
    expect(at("How many visits 12?")).toBe("did_you_mean");
  });

  it("text without a digit that Quick add could not use goes to step 4 or 5, with a digit stays Quick add's", () => {
    expect(at("some words")).toBe("5");
    expect(at("something 7")).toBe("unasked_value");
  });

  it("long text is never a step 4 shape", () => {
    expect(route(`how are we doing? ${"x".repeat(310)}`)).toMatchObject({ step: 5 });
  });

  it("the fixed reply is in the language of the question", () => {
    expect(languageOf("wie läuft es?")).toBe("de");
    expect(languageOf("how are we doing")).toBe("en");
    expect(cannotAnswerHere("en")).toContain("I cannot answer that here");
  });
});

describe("languageOf is strict about German", () => {
  it("reads English with 'was', 'die', 'an', 'in' as English", () => {
    for (const t of ["Revenue for the period starting 2026-11-01 was 1,900, right?", "What was the revenue in November?", "Did the plan die in review?", "He was in an office", "It was in the die cast", "Orders was up"]) expect(languageOf(t), t).toBe("en");
  });
  it("reads German as German, by one German-only word or several shared function words", () => {
    for (const t of ["Wie hoch war der Umsatz für den Zeitraum ab 2026-11-01?", "Wie hoch war der Umsatz im November?", "Und der Monat davor?", "Was ist der Umsatz?", "Wer hat die Zahlen", "Zeig mir die Bestellungen für den Monat", "Hilfe", "Danke"]) expect(languageOf(t), t).toBe("de");
  });
});

describe("forget this, language", () => {
  it("answers the German forget words in German", () => {
    for (const t of ["vergiss das", "vergiss es", "vergiss alles", "neu anfangen", "vergiss unser gespraech"]) expect(languageOf(t)).toBe("de");
    expect(languageOf("forget this")).toBe("en");
  });
});


describe("acting on the waiting list reads numbers and a plain yes, never an id or a code", () => {
  it("reads a number, a plain yes in both languages and the words after a number", () => {
    expect(readActCommand("approve 2")).toEqual({ verb: "approve", n: 2 });
    expect(readActCommand("genehmigen 1")).toEqual({ verb: "approve", n: 1 });
    expect(readActCommand("send back 2 please check the VAT")).toEqual({ verb: "send_back", n: 2, body: "please check the VAT" });
    expect(readActCommand("antworten 3 ja, stimmt")).toEqual({ verb: "reply", n: 3, body: "ja, stimmt" });
    for (const y of ["yes", "Yes!", "ja", "ok", "okay."]) expect(readActCommand(y)).toEqual({ verb: "yes" });
  });
  it("reads no typed id, hash or code", () => {
    for (const t of ["yes approve 4711", "yes 4711", "ja done 4711", "yes approve 4711 a1b2c3", "yes approve a1b2c3", "yes reply 4711 words", "yes send back 4711 a1b2c3 check", "approve 4711 a1b2c3", "done 12345"]) expect(readActCommand(t)).toBeNull();
  });
});

describe("a request for a new Metric", () => {
  const bread = "ok please make for me new number: bread I sell each day. Today was 120.";
  it("is told apart from a value, in English and German", () => {
    for (const t of [bread, "please make for me new number bread", "I want a new metric", "can you create a new KPI for bread?", "add one new number", "new number: bread 120", "how do I add a metric?", "I need to have new number for bread", "create metric bread today 120",
      "bitte erstelle eine neue Kennzahl: Brot, heute 120", "mach mir bitte neue Zahl für Brot", "ich möchte eine neue Zahl anlegen", "lege eine Metrik an", "kannst du mir eine neue Metrik erstellen?", "neue Metrik"]) {
      expect(routeWords("slack", t, false), t).toMatchObject({ step: 2, command: "create_metric" });
    }
    for (const t of ["new number 42", "Orders 42", "add 42", "add a number: 42", "what is new?", "the new metric is 42", "neue Zahl 42", "which numbers I have", "undo"]) {
      expect(routeWords("slack", t, false), t).not.toMatchObject({ command: "create_metric" });
    }
    expect(routeWords("slack", bread, true)).toEqual({ step: 1 });
  });
  it("is not read where it names a Metric the person has", () => {
    const figures = [{ id: 1, name: "Bread", otherNames: [], unit: null, format: null, period: "day", rule: "single" }] as unknown as Parameters<typeof asksForNewMetric>[1];
    expect(asksForNewMetric("add a new number for Bread: 42", figures)).toBe(false);
    expect(asksForNewMetric("add a new number for Cake: 42", figures)).toBe(true);
  });
  it("is answered with how to, and that nothing was recorded", () => {
    for (const l of ["en", "de"] as const) expect(createMetricReply(l, "https://z.test")).toContain("https://z.test/metrics/new");
    expect(createMetricReply("en", "")).toContain("nothing was recorded");
    expect(createMetricReply("en", "")).toContain("MCP");
  });

  it("points at the MCP guide where the docs site serves it (ticket #3259)", () => {
    for (const l of ["en", "de"] as const) for (const said of [createMetricReply(l, ""), cannotAnswerHere(l)]) expect(said).toContain("https://docs.ziffr.net/mcp/guide/");
  });
});
