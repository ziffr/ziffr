// Words that go out by WhatsApp (GLOSSARY: Metric, Connector). Names are typed by people: in a WhatsApp message `*urgent*`
// is bold and any address is a link, so a name must never be able to dress up or steer a message under Ziffr's name.
// One place for it: every answer of Ask Ziffr passes sendWhatsAppAnswer, which passes its words through here.

// A token that looks like a link: a scheme, `www.`, or a dotted host such as `evil.example` (a dot between letters, the part
// after it two letters or more, so "e.g." and "Mo." stay).
const LINKISH = /(?:^|[^\p{L}\p{N}])(?:[a-z][a-z0-9+.-]*:\/\/|www\.)|[\p{L}\p{N}-]+\.\p{L}{2,}(?![\p{L}\p{N}])/iu;

/** The words with WhatsApp's formatting marks (`*` `_` `~` and the backtick, and `>` at the start of a line) taken out and
 * every token that looks like a link dropped, except Ziffr's own address (`site`), which is kept as it is. */
export function whatsAppSafeText(text: string, site: string | null): string {
  return text.split("\n").map((line) => {
    const kept = line.split(/(\s+)/).map((tok) => {
      if (!tok.trim()) return tok;
      if (site && tok.startsWith(site)) return tok;
      if (LINKISH.test(tok)) return "";
      return tok.replace(/[*_~`]/g, "");
    }).join("").replace(/[ \t]{2,}/g, " ");
    return line.trimStart().startsWith(">") ? kept.replace(/^(\s*)>+\s?/, "$1") : kept;
  }).join("\n");
}
