// What of an email reply is read (spec 0004, spec 0064; GLOSSARY: Delivery, Correction): HTML as text, the words
// written now, and a "Correction:" line, case by case, and how long a long message may take.
import { parseReply } from "./connectors/types";
import { isSentFrom, newText, noteFrom, replyHtmlText, stripHtml } from "./reply-cleaning";

describe("isSentFrom", () => {
  it.each(["Von meinem iPhone gesendet", "Sent from my iPhone", "Gesendet von meinem iPad", "Get Outlook for iOS"])("takes %s for a mail app's line", (line) => {
    expect(isSentFrom(line)).toBe(true);
  });
  it.each(["Sent from my desk: 42", "Sent from my laptop: October is right", "Inviato da Marco: il numero è giusto", "Sent from my office near the harbour today"])("does not take %s", (line) => {
    expect(isSentFrom(line)).toBe(false);
  });
});

describe("stripHtml", () => {
  it.each([
    ["12", "12"],
    ["<p>12</p><p>13</p>", "12\n13\n"],
    ["<div>a<br>b<br />c</div>", "a\nb\nc\n"],
    ["<b>12</b> deals", "12 deals"],
    ["<style>p { color: red }</style>12", "12"],
    ["1<SCRIPT type=x>let a = '<p>';</Script>2", "12"],
    ["<script>a</style>b</script>c", "c"],
    ["<script>a<style>b</style>c", "ac"],
    ["<style>a</style><style>b", "b"],
    ["a < b", "a < b"],
    ["a <> b", "a <> b"],
    ["<<b>>1", ">1"],
    ["<a href=x>1</a> < 2", "1 < 2"],
    ["&lt;12&gt;&nbsp;&amp;", "<12> &"],
    ["&amp;lt;", "<"],
  ])("%j reads as %j", (html, text) => {
    expect(stripHtml(html)).toBe(text);
  });
});

describe("newText", () => {
  it.each(["Nothing was changed yet. Your value is still 45. To change it to 47, reply yes.", "Nothing was recorded. Did you mean 50? Reply yes, or send the number alone.", "Nothing was changed: that offer is out of date. To give a value, send the number alone."])("takes nothing from an unmarked quote of %j", (quote) => {
    expect(newText(`yes\n\n${quote}`)).toBe("");
  });

  it.each([
    ["12\r\n\r\nOn Tue, 3 Nov 2026, Ziffr <z@x> wrote:\r\n> 7", "12"],
    ["12\nOn Tue Ziffr wrote :  \nold", "12"],
    ["12\nam Di. schrieb Ziffr:\nold", "12"],
    ["12\nOn Tue wrote the team: old:\nold", "12"],
    ["12\nOn wrote:", "12\nOn wrote:"],
    ["12\nOn  wrote:", "12\nOn  wrote:"],
    ["12\nOn Tue Ziffr wrote", "12\nOn Tue Ziffr wrote"],
    ["12\nOn Tue Ziffr wrote: yes", "12\nOn Tue Ziffr wrote: yes"],
    ["12\nOn Tue Ziffr rewrote:", "12\nOn Tue Ziffr rewrote:"],
    ["12\nOn Tue Ziffr wrotex:", "12\nOn Tue Ziffr wrotex:"],
    ["12\nOnly Ziffr wrote:", "12\nOnly Ziffr wrote:"],
    ["12\n> 7", "12"],
    ["12\n-- \nAnn", "12"],
    ["12\n--  Original Message\nold", "12"],
    ["12\nFrom: Ziffr", "12"],
    ["From: the shop, 12", "From: the shop, 12"],
    ["12\nOn Thu, Dec 3, 2026 at 9:00 AM Ziffr <z@x>\nwrote:\n> 7", "12"],
    ["12\nAm Do., 3. Dez. 2026 um 09:00 Uhr schrieb Ziffr\n<z@x>:\n> 7", "12"],
    ["> old\n\n12", "12"],
    ["On Tue Ziffr wrote:\n> old\n\n12\n-- \nAnn", "12"],
    ["​12 ", "12"],
    ["> old\n", ""],
    // The sum below, quoted without any mark, is never read as the lead's own figure.
    ["DACH, March 2026: what is below adds up to 100 (1 of 2 in, 1 still missing).", ""],
    ["DACH, March 2026: nothing is in from below yet (0 of 2 in, 2 still missing).", ""],
    ["> old\n\nDACH, March 2026: what is below adds up to 100 (2 of 2 in).", ""],
  ])("of %j is %j", (text, now) => {
    expect(newText(text)).toBe(now);
  });
});

// The header lines of common mail apps, wrapped as they arrive, above the quoted message.
const APP_HEADERS: [string, string][] = [
  ["Gmail German, name first", "FT Jonas Team via Ziffr <ziffr@ziffr.net> schrieb am Do. 24. Dez. 2026 um\n13:42:"],
  ["Gmail German, address wrapped", "FT Jonas Team via Ziffr\n<ziffr@ziffr.net> schrieb am Do. 24. Dez. 2026 um\n13:42:"],
  ["Gmail German, date first", "Am Do., 24. Dez. 2026 um 13:42 Uhr schrieb Ziffr <\nziffr@ziffr.net>:"],
  ["Gmail English", "On Thu, Dec 24, 2026 at 1:42 PM Ziffr <ziffr@ziffr.net>\nwrote:"],
  ["Gmail French", "Le jeu. 24 déc. 2026 à 13:42, Ziffr <ziffr@ziffr.net> a\nécrit :"],
  ["Gmail Spanish", "El jue, 24 dic 2026 a las 13:42, Ziffr (<ziffr@ziffr.net>)\nescribió:"],
  ["Gmail Italian", "Il giorno gio 24 dic 2026 alle ore 13:42 Ziffr <ziffr@ziffr.net>\nha scritto:"],
  ["Gmail Dutch", "Op do 24 dec 2026 om 13:42 schreef Ziffr <ziffr@ziffr.net>:"],
  ["name first, French", "Ziffr <ziffr@ziffr.net> a écrit le jeu. 24 déc. 2026 à\n13:42 :"],
  ["a language not listed", "Ziffr <ziffr@ziffr.net> napisał 24.12.2026 o 13:42:"],
  ["Apple Mail English", "On 24 Dec 2026, at 13:42, Ziffr <ziffr@ziffr.net> wrote:"],
  ["Apple Mail German", "Am 24.12.2026 um 13:42 schrieb Ziffr <ziffr@ziffr.net>:"],
  ["Apple Mail Dutch", "Op 24 dec 2026, om 13:42 heeft Ziffr <ziffr@ziffr.net> het volgende geschreven:"],
  ["Thunderbird without an address", "Ziffr wrote on 24/12/2026 13:42:"],
  ["Thunderbird French", "Le 24/12/2026 à 13:42, Ziffr a écrit :"],
  ["Outlook ruler", "________________________________\nDe : Ziffr <ziffr@ziffr.net>\nEnvoyé : jeudi 24 décembre 2026 13:42"],
  ["Outlook Italian", "Da: Ziffr <ziffr@ziffr.net>\nInviato: giovedì 24 dicembre 2026 13:42"],
];

describe("newText above a mail app's header", () => {
  const quoted = "\n\n>\n> FT Jonas Team\n>\n> Nothing was recorded. Did you mean 42? Reply yes, or send the number alone.\n> Sent by Ziffr for FT Jonas Team\n>";
  it.each(APP_HEADERS)("cuts %s", (_app, header) => {
    for (const words of ["Yes", "68 it is"]) {
      expect(newText(`${words}\n\n${header}${quoted}`)).toBe(words);
      // Some apps leave no empty line above the header.
      expect(newText(`${words}\n${header}${quoted}`)).toBe(words);
    }
  });
  it.each([
    "Ask Tim <tim@x.com>:\nhe has the number",
    "Ask Tim <tim@x.com>:\n\n> his words",
    "Tim <tim@x.com> wrote at 13:42:\nit is 12",
    "Le client a écrit :\nc'est faux",
    "The figures at 13:42:\n12",
    "No, as I wrote on 24.12.2026 it is 68:\n\n> 42",
    "It was 68 when I wrote on 24.12.2026:\n\n> 42",
  ])("keeps %j, which the person wrote", (text) => {
    expect(newText(text)).toBe(text.split("\n\n>")[0]);
  });
  it.each(["Le", "El", "Il", "Op", "On", "Am"])("keeps the person's line that starts with %j", (word) => {
    const words = `12\n${word} second thought 68`;
    for (const header of [
      "On Thu, 24 Dec 2026 at 13:42 Ziffr <ziffr@ziffr.net> wrote:",
      "On Thu, 24 Dec 2026 at 13:42 Ziffr <ziffr@ziffr.net>\nwrote:",
      "Am Do., 24. Dez. 2026 um 13:42 Uhr schrieb Ziffr <ziffr@ziffr.net>:",
      "Am Do., 24. Dez. 2026 um 13:42 Uhr schrieb Ziffr <\nziffr@ziffr.net>:",
    ])
      expect(newText(`${words}\n${header}${quoted}`)).toBe(words);
  });
  it("keeps the line above a header that begins with the bare address", () => {
    const words = "12\nsorry, 68";
    expect(newText(`${words}\n<ziffr@ziffr.net> schrieb am Do. 24. Dez. 2026 um\n13:42:${quoted}`)).toBe(words);
  });
  it("takes a reply below the quoted message", () => {
    expect(newText(`${APP_HEADERS[0][1]}\n> old\n\n12`)).toBe("12");
  });
  it("cuts the header of an HTML reply", () => {
    const html = `<div dir="ltr">Yes</div><br><div class="gmail_quote"><div>Ziffr &lt;ziffr@ziffr.net&gt; schrieb am Do. 24. Dez. 2026 um<br>13:42:<br></div><blockquote>Did you mean 42?</blockquote></div>`;
    expect(newText(replyHtmlText(html))).toBe("Yes");
  });
  it("takes no time over a long line", () => {
    const started = Date.now();
    newText(`${"<a@".repeat(30_000)}:\n> q`);
    newText(`${"1.".repeat(40_000)}:\n> q`);
    expect(Date.now() - started).toBeLessThan(1000);
  });
});

describe("parseReply", () => {
  it.each([
    ["Fine by me", "Fine by me", null],
    ["Correction: 12", "", 12],
    ["  correction :  -1,200.5  ", "", -1200.5],
    ["Too low.\n\nCORRECTION: +1 200\nThanks", "Too low.\n\nThanks", 1200],
    ["Too low.\r\nCorrection:\r\n12", "Too low.\r\r\n12", 12],
    ["Correction:\n\n12\n\nThanks", "12\n\nThanks", 12],
    ["Correction: 12\n13", "13", 12],
    ["Correction: 12\r\n\r\n3 are missing", "3 are missing", 12],
    ["Correction:\u00a01\u202f200", "", 1200],
    ["Correction: .5", "", 0.5],
    ["Correction: 0", "", 0],
    ["Correction:\n0", "0", 0],
    // No number: the whole reply is its words and no value changes (#1350). None of these is a 0.
    ["Correction:\n\nthis looks wrong", "Correction:\n\nthis looks wrong", null],
    ["Correction: \nthis looks wrong", "Correction: \nthis looks wrong", null],
    ["Correction: \r\nthis looks wrong", "Correction: \r\nthis looks wrong", null],
    ["Correction:\n\n2026 was a bad year", "Correction:\n\n2026 was a bad year", null],
    ["Correction:\nsee below\n12", "Correction:\nsee below\n12", null],
    ["Correction:", "Correction:", null],
    ["Correction:   ", "Correction:", null],
    ["Correction:\n\n", "Correction:", null],
    ["Correction: \n\n", "Correction:", null],
    ["Correction: ,", "Correction: ,", null],
    ["Correction: , ,\nthanks", "Correction: , ,\nthanks", null],
    ["Correction: .", "Correction: .", null],
    ["Correction: -", "Correction: -", null],
    ["Correction: -\n12", "Correction: -\n12", null],
    ["Correction: x", "Correction: x", null],
    ["Correction: 12 deals", "Correction: 12 deals", null],
    ["Correction:\n12 deals", "Correction:\n12 deals", null],
    ["Correction: 1.2.3", "Correction: 1.2.3", null],
    ["Correction: x\nyes", "Correction: x\nyes", null],
    // A later line with a number still proposes it; an earlier one without stays in the words.
    ["Correction: 12 deals\nCorrection: 13", "Correction: 12 deals", 13],
    ["Correction:\nCorrection: 13", "Correction:", 13],
    ["A correction: 12", "A correction: 12", null],
    ["Correction 12", "", 12],
    ["correction 45\nThanks\nTim", "Thanks\nTim", 45],
    ["correction 45 deals", "correction 45 deals", null],
    ["Correction 12 are missing", "Correction 12 are missing", null],
    ["Correction: 12,5", "", 12.5],
    ["Correction: 4.300", "Correction: 4.300", null],
    ["approved\nCorrection: 4,300 EUR", "approved", 4300],
    ["yes\nCorrection: $4300", "yes", 4300],
    ["Correction: 4300 €.", "", 4300],
    ["correction $4300", "", 4300],
    ["approved\nCorrection EUR 4300", "approved", 4300],
    ["yes\nCorrection CHF\u00a04300", "yes", 4300],
    ["Korrektur: 4.300,5 €", "", 4300.5],
    ["Correction = 4300", "", 4300],
    ["> Correction: 4300\nNo, that is wrong", "> Correction: 4300\nNo, that is wrong", null],
    ["> Correction: 4300\nCorrection: 4100", "> Correction: 4300", 4100],
    ["- Correction:\u00a04300", "", 4300],
  ])("%j has the words %j and the Correction %j", (text, body, correction) => {
    expect(parseReply(text, "1,234.5")).toMatchObject({ body, correction });
  });

  it.each([
    ["Correction: 12,5", 12.5],
    ["Correction: 1.234,50", 1234.5],
    ["Correction: 4.300", 4300],
  ])("%j in a 1.234,5 Workspace proposes %j", (text, correction) => {
    expect(parseReply(text, "1.234,5").correction).toBe(correction);
  });

  it("reads a number with both marks, which can only be meant one way", () => {
    expect(parseReply("Correction: 1.234,50", "1,234.5").correction).toBe(1234.5);
  });

  it.each([
    ["Correction is 4300", "is 4300"], ["Correction - 4300", "- 4300"], ["Korrektur 4300 Stück", "4300 Stück"],
    ["correction +/-.5x", "+/-.5x"], ["Corrección es 4300", "es 4300"], ["Correction: ４３００", "４３００"],
  ])("takes %j for a Correction it cannot read", (line, said) => {
    expect(parseReply(`approved\n${line}`, "1,234.5")).toMatchObject({ correction: null, unclear: said });
  });

  it.each(["about 4300", "4,300 deals", "x", "4.300 EUR"])("reports “%s” as not read, and nothing for an empty line", (said) => {
    expect(parseReply(`approved\nCorrection: ${said}`, "1,234.5")).toMatchObject({ correction: null, unclear: said });
    expect(parseReply(`Correction: ${said}\nCorrection: 13`, "1,234.5")).toMatchObject({ correction: 13 });
  });

  it("says which number could not be told apart", () => {
    expect(parseReply("Correction: 4.300", "1,234.5").unclear).toBe("4.300");
  });
});

describe("parseReply blocks broadly and proposes strictly", () => {
  it.each([
    "approved, correction: 4300", "yes, correction: 4300", "approved\n– Correction: 4300", "1. Correction: 4300", "(Correction: 4300)",
    "approved\nCorrection needed\n4300", "approved\nCorrection:", "approved\nKorrektur:",
  ])("decides nothing on %j and proposes no value", (text) => {
    const read = parseReply(text, "1,234.5");
    expect(read.correction).toBeNull();
    expect(read.unclear).toBeTruthy();
  });

  it("does the same where the quoted number after an empty Correction was cut", () => {
    const read = parseReply(newText("approved\nCorrection:\n> 4300"), "1,234.5");
    expect(read.unclear).toBeTruthy();
  });

  it.each(["approved", "A correction is needed", "see the correction of last week"])("leaves %j alone", (text) => {
    expect(parseReply(text, "1,234.5").unclear).toBeUndefined();
  });
});

describe("a long message is read quickly", () => {
  // The largest message taken is 1 MiB (inbound-email.ts).
  const SIZE = 1024 * 1024;
  const units = ["a", " ", "\n", "a ", "1 ", "<", ">", "<p>", "<br ", "<script ", "<style></script>", "On wrote ", " wrote:", "correction:\n", "correction: x\n", "correction: ,\n", "1\n", ", ", "> "];
  const starts = ["", "On ", "correction:", "correction: 1"];
  const inputs = starts.flatMap((start) => units.map((unit) => `${start}${unit.repeat(Math.ceil(SIZE / unit.length)).slice(0, SIZE)}x`));
  it.each([["stripHtml", stripHtml], ["newText", newText], ["parseReply", (text: string) => parseReply(text, "1,234.5")]] as const)("%s", (_name, read) => {
    for (const input of inputs) {
      const began = performance.now();
      read(input);
      expect(performance.now() - began).toBeLessThan(30_000);
    }
  }, 300_000);
});

describe("a note's hidden characters", () => {
  it("lose tag characters, which show nothing", () => {
    const tags = String.fromCodePoint(0xe0001, 0xe0069, 0xe0067, 0xe006e, 0xe007f);
    expect(noteFrom([`late${tags} order`])).toEqual({ text: "late order", cut: false });
    expect(noteFrom([tags])).toBeNull();
  });

  it("lose a lone zero-width space, and keep the joiners that words and emoji need", () => {
    const space = String.fromCodePoint(0x200b);
    expect(noteFrom([space])).toBeNull();
    expect(noteFrom([`de${space}als`])?.text).toBe("deals");
    const joined = `a${String.fromCodePoint(0x200c)}b${String.fromCodePoint(0x200d)}c`;
    expect(noteFrom([joined])?.text).toBe(joined);
  });
});

describe("a footer under a reply", () => {
  it.each([
    "This email and any attachments are confidential. See section 4.2 of our terms. Registered No. 1234567, VAT 812345678.",
    "This message and its attachments\nare strictly confidential.",
    "Diese E-Mail enthält vertrauliche Informationen.",
    "Ce message et ses pièces jointes sont confidentiels.",
    "Este mensaje es confidencial.",
    "Questo messaggio è riservato.",
    "Dit e-mailbericht is vertrouwelijk.",
    "Registered in England and Wales No. 1234567",
    "VAT 812345678",
    "USt-IdNr. DE812345678",
    "Geschäftsführer: Max Muster",
    "Amtsgericht München HRB 98765",
    "Managing Director: Jo Doe",
    "Please consider the environment before printing this email.",
    "Bitte denken Sie an die Umwelt, bevor Sie diese E-Mail ausdrucken.",
    "________________________________",
    "----------",
  ])("is no note: %j, and the note above it stays", (footer) => {
    expect(noteFrom(footer.split("\n"))).toBeNull();
    expect(noteFrom(["Two deals slipped.", "", ...footer.split("\n")])).toEqual({ text: "Two deals slipped.", cut: false });
  });
  it.each(["VAT rose, so costs did too.", "Managing directors signed off late.", "This email list grew by 40.", "Die Nachricht vom Kunden kam spät."])("leaves a note that only mentions such words: %j", (note) => {
    expect(noteFrom([note])).toEqual({ text: note, cut: false });
  });
});

it("a person's line that opens like a date stays above a header that begins with the sender's name", () => {
  for (const line of ["Il totale è 68", "On reflection it is 68", "El valor correcto es 68"]) {
    expect(newText(`12\n${line}\nZiffr <ziffr@ziffr.net> wrote:\n> Did you mean 12?`)).toContain("68");
  }
});
