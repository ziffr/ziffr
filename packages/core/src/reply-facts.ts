// Facts about an inbound email that carry none of its words (GLOSSARY: Prompt, Delivery), kept when a reply is refused so
// the cause can be seen without reading what a person wrote. Only counts, names from a short list of characters and
// yes/no: never a line of the message, an address or a header's value.

/** What a message was made of, as numbers and names. */
export type ReplyFacts = { text: boolean; html: boolean; textChars: number; htmlChars: number; textLines: number; keptChars: number; keptLines: number; encoding: string; charset: string; type: string };

/** A header value that is one plain token (letters, digits and . _ + - /), at most 40 characters: a charset or encoding name, never free text. */
function token(value: string | undefined): string {
  const t = /^[A-Za-z0-9._+\-/]{1,40}$/.exec((value ?? "").trim().replace(/^"|"$/g, ""));
  return t ? t[0].toLowerCase() : "?";
}

/** The facts of a message from its parts, its top-level headers and the text kept after quotes and signature are cut. */
export function replyFacts(email: { text?: string; html?: string; headers: { key: string; value: string }[] }, kept: string): ReplyFacts {
  const header = (name: string) => email.headers.find((h) => h.key.toLowerCase() === name)?.value;
  const contentType = header("content-type") ?? "";
  const charset = /charset\s*=\s*("?)([^";\s]+)\1/i.exec(contentType)?.[2];
  const lines = (s: string) => (s === "" ? 0 : s.split(/\r\n?|\n/).length);
  return {
    text: typeof email.text === "string", html: typeof email.html === "string",
    textChars: email.text?.length ?? 0, htmlChars: email.html?.length ?? 0, textLines: lines(email.text ?? ""),
    keptChars: kept.length, keptLines: lines(kept),
    encoding: token(header("content-transfer-encoding")), charset: token(charset), type: token(contentType.split(";")[0]),
  };
}

/** The facts as one line for the intake log. */
export function replyFactsLine(f: ReplyFacts): string {
  return `No words are kept here. Parts: text/plain ${f.text ? `${f.textChars} chars, ${f.textLines} lines` : "none"}, text/html ${f.html ? `${f.htmlChars} chars` : "none"}. After quotes and signature: ${f.keptChars} chars, ${f.keptLines} lines. Type ${f.type}, charset ${f.charset}, encoding ${f.encoding}.`;
}
