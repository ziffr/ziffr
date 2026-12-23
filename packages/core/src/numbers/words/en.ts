// English words that name a Period in an answer (spec 0022; GLOSSARY: Period, Answer Language): "last week", "October",
// "Q3", "week 46". The shape is in ../languages.ts.
import type { AnswerWords } from "../languages";

/** English. */
export const en: AnswerWords = {
  code: "en",
  name: "English",
  // fromIntl: generated from Intl by scripts/answer-words.mjs, do not edit by hand.
  fromIntl: {
    relative: {
      day: { this: ["today"], last: ["yesterday"] },
      week: { this: ["this week"], last: ["last week"] },
      month: { this: ["this month"], last: ["last month"] },
      quarter: { this: ["this quarter"], last: ["last quarter"] },
      year: { this: ["this year"], last: ["last year"] },
    },
    months: [
      ["january", "jan"],
      ["february", "feb"],
      ["march", "mar"],
      ["april", "apr"],
      ["may"],
      ["june", "jun"],
      ["july", "jul"],
      ["august", "aug"],
      ["september", "sep"],
      ["october", "oct"],
      ["november", "nov"],
      ["december", "dec"],
    ],
  },
  // end fromIntl
  byHand: {
    relative: {
      week: { this: ["this wk", "this past week"], last: ["previous week", "past week", "the week before", "last wk"] },
      month: { last: ["previous month", "past month"] },
      quarter: { last: ["previous quarter", "past quarter"] },
      year: { last: ["previous year", "past year"] },
    },
    months: [[], [], [], [], [], [], [], [], ["sept"], [], [], []],
    // "We may have 3" names no month; "May 2026" and "12 May" do.
    monthsOnlyWithDate: ["may"],
    week: { before: ["week", "wk", "cw", "w"], after: ["week"] },
    quarter: { before: ["q", "quarter"], after: ["quarter"] },
    half: { before: ["h", "half"], after: ["half"] },
    fiscalYear: ["fy"],
    ordinal: ["st", "nd", "rd", "th"],
    dateWords: ["of"],
    reply: {
      yes: ["yes", "yes please", "yes, please", "yes, that's right", "that's right", "yes, correct", "correct", "yes, that's correct", "yes it is", "yes, it is", "yep", "yeah", "yes, ok", "yes, okay", "yes, thanks", "confirmed", "yes, confirmed", "sounds good", "yes, sounds good"],
      no: ["no", "no thanks", "no, thanks", "no thank you", "no, thank you", "nope", "thanks", "thank you", "thanks a lot", "many thanks", "thx"],
      greetings: ["hi", "hello", "hey", "dear", "good morning", "good afternoon", "good evening"],
      closings: ["best", "best regards", "kind regards", "warm regards", "regards", "best wishes", "all the best", "many thanks", "thanks", "thank you", "thanks and regards", "cheers", "sincerely", "yours sincerely", "br"],
      sentFrom: ["sent from my …", "get outlook for …"],
      extension: ["ext", "extension"],
      delay: ["in", "within", "after", "for", "another", "next", "every"],
      timeUnits: ["second", "seconds", "minute", "minutes", "hour", "hours", "day", "days", "week", "weeks", "month", "months", "year", "years"],
      hedge: ["about", "approx", "approximately", "around", "circa", "ca", "roughly", "almost", "nearly", "maybe", "perhaps", "probably", "possibly", "likely", "i think", "i guess", "i believe", "i assume", "estimate", "estimated", "not sure", "not certain", "unsure", "provisional", "give or take", "or so", "i'll only know", "i will only know", "says", "said", "told me", "tells me", "according to", "apparently", "reportedly", "heard", "goal", "target", "forecast", "budget", "plan"],
      polite: ["sorry for late", "sorry for the late reply", "sorry for being late", "sorry for the delay", "sorry about the delay", "sorry it's late", "sorry", "thanks", "thank you", "many thanks", "cheers", "have a nice day", "have a nice weekend", "have a good weekend", "hope this helps"],
      filler: ["actually", "about", "approx", "approximately", "around", "circa", "ca", "roughly", "so", "so far", "now", "currently", "today", "total", "in total", "as of now", "thanks", "thank you", "many thanks", "ok", "okay"],
      gives: ["it's", "its", "it is", "that's", "that is", "we are at", "we're at", "we are now at", "we're now at", "we have", "we've got", "we had", "we got", "we made", "we closed", "says", "said", "i think", "i guess", "the answer is"],
      is: ["is", "was", "are", "were"],
      subject: ["it", "that", "this", "the", "our", "number", "value", "figure", "total", "result", "count"],
      but: ["but"],
      negation: ["not", "don't", "dont", "doubt", "unsure", "never", "cant", "can't", "cannot", "isnt", "isn't", "wasnt", "wasn't", "no", "nobody", "if", "whether"],
      beforePeriod: ["in", "for", "of", "during"],
    },
  },
};
