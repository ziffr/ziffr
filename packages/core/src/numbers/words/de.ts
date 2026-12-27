// German words that name a Period in an answer (spec 0022; GLOSSARY: Period, Answer Language): "letzte Woche", "Oktober",
// "Q3", "KW 46". The shape is in ../languages.ts.
import type { AnswerWords } from "../languages";

/** German. */
export const de: AnswerWords = {
  code: "de",
  name: "German",
  // fromIntl: generated from Intl by scripts/answer-words.mjs, do not edit by hand.
  fromIntl: {
    relative: {
      day: { this: ["heute"], last: ["gestern"] },
      week: { this: ["diese woche"], last: ["letzte woche"] },
      month: { this: ["diesen monat"], last: ["letzten monat"] },
      quarter: { this: ["dieses quartal"], last: ["letztes quartal"] },
      year: { this: ["dieses jahr"], last: ["letztes jahr"] },
    },
    months: [
      ["januar", "jan"],
      ["februar", "feb"],
      ["märz", "mär"],
      ["april", "apr"],
      ["mai"],
      ["juni", "jun"],
      ["juli", "jul"],
      ["august", "aug"],
      ["september", "sep"],
      ["oktober", "okt"],
      ["november", "nov"],
      ["dezember", "dez"],
    ],
  },
  // end fromIntl
  byHand: {
    relative: {
      // The forms these take after a preposition: "in dieser Woche", "im letzten Quartal", "vom vorigen Monat".
      week: { this: ["dieser woche"], last: ["letzten woche", "vorige woche", "vorigen woche", "vergangene woche", "vergangenen woche", "vorwoche"] },
      month: { this: ["diesem monat", "dieser monat"], last: ["letzter monat", "letztem monat", "vorigen monat", "vorigem monat", "vergangenen monat", "vormonat"] },
      quarter: { this: ["diesem quartal"], last: ["letzten quartal", "letztem quartal", "vorigen quartal", "vorigem quartal", "vergangenen quartal", "vorquartal"] },
      year: { this: ["diesem jahr"], last: ["letzten jahr", "letztem jahr", "vorigen jahr", "vorigem jahr", "vergangenen jahr", "vorjahr"] },
    },
    months: [["jänner"], [], ["maerz", "mrz"], [], [], [], [], [], ["sept"], [], [], []],
    monthsOnlyWithDate: [],
    week: { before: ["kw", "kalenderwoche", "woche"], after: ["kw", "kalenderwoche", "woche"] },
    quarter: { before: ["q", "quartal"], after: ["quartal"] },
    half: { before: ["h", "hj", "halbjahr"], after: ["halbjahr", "hj"] },
    fiscalYear: ["gj", "fy"],
    ordinal: ["."],
    dateWords: [],
    reply: {
      yes: ["ja", "ja bitte", "ja, bitte", "ja, passt", "ja passt", "ja, passt so", "ja passt so", "passt", "passt so", "ja, stimmt", "ja stimmt", "stimmt", "ja, genau", "ja genau", "genau", "ja, richtig", "richtig", "ja, korrekt", "korrekt", "jawohl", "ja, gerne", "ja gerne", "ja, ok", "ja, okay"],
      no: ["nein", "nein danke", "nein, danke", "nö", "danke", "danke schön", "dankeschön", "vielen dank", "danke dir", "danke ihnen"],
      greetings: ["hallo", "hi", "hey", "liebe", "lieber", "liebes", "sehr geehrte", "sehr geehrter", "sehr geehrtes", "guten morgen", "guten tag", "guten abend", "moin", "servus"],
      closings: ["viele grüße", "viele grüsse", "liebe grüße", "liebe grüsse", "beste grüße", "beste grüsse", "schöne grüße", "schöne grüsse", "herzliche grüße", "herzliche grüsse", "freundliche grüße", "freundliche grüsse", "mit freundlichen grüßen", "mit freundlichen grüssen", "mit besten grüßen", "grüße", "gruß", "gruss", "lg", "vg", "mfg", "danke", "vielen dank", "danke und viele grüße", "danke und gruß"],
      sentFrom: ["von meinem … gesendet", "gesendet von meinem …"],
      extension: ["durchwahl", "dw", "apparat"],
      delay: ["in", "nach", "innerhalb von", "für", "nächsten", "alle"],
      timeUnits: ["sekunde", "sekunden", "minute", "minuten", "stunde", "stunden", "tag", "tage", "tagen", "woche", "wochen", "monat", "monate", "monaten", "jahr", "jahre", "jahren"],
      hedge: ["ungefähr", "etwa", "ca", "circa", "zirka", "rund", "knapp", "fast", "schätzungsweise", "geschätzt", "schätze", "vielleicht", "vermutlich", "wahrscheinlich", "eventuell", "evtl", "glaube", "denke", "nicht sicher", "unsicher", "ohne gewähr", "vorläufig", "weiß ich erst", "sagt", "sagte", "meint", "meinte", "laut", "angeblich", "gehört", "ziel", "plan", "prognose", "soll"],
      polite: ["sorry for late", "sorry für die späte antwort", "sorry für die verspätung", "entschuldige die verspätung", "entschuldigung für die verspätung", "sorry", "danke", "vielen dank", "dir auch", "schönen tag", "schönes wochenende", "liebe grüße", "viele grüße"],
      filler: ["eigentlich", "etwa", "ungefähr", "ca", "circa", "zirka", "rund", "so", "bisher", "aktuell", "derzeit", "jetzt", "heute", "insgesamt", "gesamt", "danke", "vielen dank", "ok", "okay", "genau"],
      gives: ["es sind", "es ist", "sind es", "ist es", "das sind", "das ist", "wir sind bei", "sind wir bei", "wir stehen bei", "stehen wir bei", "wir liegen bei", "liegen wir bei", "liegt bei", "steht bei", "wir haben", "haben wir", "wir hatten", "es waren", "sagt", "sagte", "meint", "meinte", "ich glaube", "ich denke"],
      is: ["ist", "sind", "war", "waren", "beträgt", "betrug"],
      subject: ["es", "das", "die", "der", "unser", "unsere", "zahl", "wert", "summe", "stand", "ergebnis", "anzahl"],
      but: ["aber", "allerdings"],
      negation: ["nicht", "kein", "keine", "bezweifle", "unsicher", "nie", "niemand", "keiner", "keinen", "keinem", "ob", "falls", "wenn"],
      beforePeriod: ["in", "im", "für", "fürs", "am", "vom", "von"],
    },
  },
};
