// Plain words (GLOSSARY: Access Key): text that came from a key, and so perhaps from an assistant that read something it
// should not trust, loses control and invisible format characters (bidi overrides, zero-width marks) before it is
// stored or sent, so the person reads what is really there. The packages/mcp Starters' `quoted` strips the same set.

/** The text without control and invisible format characters; line breaks and tabs stay, and the joiner inside emoji stays. */
export function plainWords(text: string): string {
  return String(text ?? "").replace(/(?:(?!\u200d)(?![\n\t])[\p{Cc}\p{Cf}\u2028\u2029])+/gu, "");
}
