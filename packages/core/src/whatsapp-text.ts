// Words that go out by WhatsApp (GLOSSARY: Metric, Connection). Names are typed by people: in a WhatsApp message `*urgent*`
// is bold and any address is a link, so a name must never be able to dress up or steer a message under Ziffr's name.
// One place for it: every answer of Ask Ziffr passes sendWhatsAppAnswer, which passes its words through here.

// A token that looks like a link: a scheme, `www.`, or a dotted host such as `evil.example` (a dot between letters, the part
// after it two letters or more, so "e.g." and "Mo." stay).
const LINKISH = /(?:^|[^\p{L}\p{N}])(?:[a-z][a-z0-9+.-]*:\/\/|www\.)|[\p{L}\p{N}-]+\.\p{L}{2,}(?![\p{L}\p{N}])/iu;

/** Whether a token is Ziffr's own address: it parses as a URL on exactly the site's origin, with no user name or password
 * (so neither `https://site.evil.example` nor `https://site@evil.example` passes). */
function isOwnLink(tok: string, site: string | null): boolean {
  if (!site) return false;
  try {
    const u = new URL(tok);
    return u.origin === new URL(site).origin && !u.username && !u.password;
  } catch {
    return false;
  }
}

/** The words with WhatsApp's formatting marks (`*` `_` `~` and the backtick, and `>` at the start of a line) and invisible
 * characters taken out, and every token that looks like a link dropped, except Ziffr's own address (`site`), which is kept
 * as it is. The marks go before the link check, so `evil.*com` cannot hide a link. */
export function whatsAppSafeText(text: string, site: string | null): string {
  return text.split("\n").map((line) => {
    const kept = line.split(/(\s+)/).map((tok) => {
      if (!tok.trim()) return tok;
      if (isOwnLink(tok, site)) return tok;
      const plain = tok.replace(/[*_~`\p{Cf}]/gu, "");
      return LINKISH.test(plain) ? "" : plain;
    }).join("").replace(/[ \t]{2,}/g, " ");
    return line.trimStart().startsWith(">") ? kept.replace(/^(\s*)>+\s?/, "$1") : kept;
  }).join("\n");
}
