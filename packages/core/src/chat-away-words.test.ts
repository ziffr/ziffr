import { describe, expect, it } from "vitest";
import { readAwayMessage } from "./chat-away-words";

// A Monday.
const TODAY = "2026-12-21";
const read = (m: string) => readAwayMessage(m, TODAY);
const set = (starts: string, ends: string) => expect.objectContaining({ kind: "set", starts, ends });

describe("chat words about one's own Away dates", () => {
  it.each([
    "/back", "I'm back", "I’m back", "i am back", "I AM BACK!", "Back again.", "I'm back again", "I'm available again", "I am no longer away",
    "no longer away", "not away anymore", "I'm not away any more...", "I'm in the office again", "I am back in the office", "/away off", "/ziffr back", "/back@ziffr_bot",
  ])("clears on %j", (m) => expect(read(m)).toEqual({ kind: "clear", language: "en" }));

  it.each(["Ich bin wieder da", "bin zurück.", "Wieder da!", "ich bin nicht mehr abwesend", "bin wieder im Büro"])("clears on %j", (m) =>
    expect(read(m)).toEqual({ kind: "clear", language: "de" }));

  it.each(["/away", "/ziffr away", "/away@ziffr_bot"])("shows on %j", (m) => expect(read(m)).toEqual({ kind: "show", language: "en" }));

  it.each([
    ["/away 24 Dec to 2 Jan", "2026-12-24", "2027-01-02"],
    ["/away 24 December - 2 January", "2026-12-24", "2027-01-02"],
    ["/away from Dec 24 until Jan 2nd", "2026-12-24", "2027-01-02"],
    ["/away 24-28 Dec", "2026-12-24", "2026-12-28"],
    ["/away 24.12. bis 2.1.", "2026-12-24", "2027-01-02"],
    ["/away 24.12.-2.1.", "2026-12-24", "2027-01-02"],
    ["/away 2026-12-24 to 2026-12-28", "2026-12-24", "2026-12-28"],
    ["/away 2026-12-24", "2026-12-24", "2026-12-24"],
    ["/away until Friday", "2026-12-21", "2026-12-25"],
    ["/away until Monday", "2026-12-21", "2026-12-21"],
    ["/away tomorrow", "2026-12-22", "2026-12-22"],
    ["/away today", "2026-12-21", "2026-12-21"],
    ["/away tomorrow to Friday", "2026-12-22", "2026-12-25"],
    ["/away next week", "2026-12-28", "2027-01-03"],
    ["/ziffr away until 2 Jan", "2026-12-21", "2027-01-02"],
    ["away until 2 Jan", "2026-12-21", "2027-01-02"],
    ["Away from 24 Dec to 2 Jan.", "2026-12-24", "2027-01-02"],
    ["I'm away tomorrow", "2026-12-22", "2026-12-22"],
    ["I am away until Friday!", "2026-12-21", "2026-12-25"],
  ])("sets on %j", (m, starts, ends) => expect(read(m)).toEqual(set(starts, ends)));

  it.each([
    ["abwesend bis 2. Januar", "2026-12-21", "2027-01-02"],
    ["Ich bin vom 24.12. bis 2.1. weg", "2026-12-24", "2027-01-02"],
    ["bin bis Freitag abwesend", "2026-12-21", "2026-12-25"],
    ["/away morgen", "2026-12-22", "2026-12-22"],
  ])("sets in German on %j", (m, starts, ends) => expect(read(m)).toEqual(expect.objectContaining({ kind: "set", language: "de", starts, ends })));

  it.each(["/away soon", "/away 31.2.", "/away 2 Jan to", "/away 24", "away until 45 Dec"])("asks again on %j", (m) => expect(read(m)?.kind).toBe("unclear"));
  it.each(["/away 1 Dec", "/away until 2026-12-01", "away until 20.12."])("refuses past dates: %j", (m) => expect(read(m)?.kind).toBe("past"));

  // Near-misses: anything that is not the whole message, a number, or a question stays what it was.
  it.each([
    "I'm back to 500", "back", "back to school", "we are back again soon", "Sales are back again", "I'm back?", "I'm back, revenue was 500", "500", "1.200,50", "24.12.",
    "away", "away game was great", "away days: 3", "away 3", "3 days away", "I'm away from my desk", "he is away until Friday", "away until further notice", "not away", "/awayday", "/backup",
    "Are you away tomorrow?", "weg damit", "ich bin weg", "constructor", "/ziffr", "/ziffr week",
  ])("leaves %j alone", (m) => expect(read(m)).toBeNull());
});
