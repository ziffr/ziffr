// What the Marketplace takes for a person's own data in a Pack's text (spec 0059; GLOSSARY: Pack, Marketplace): an
// email address, a phone number or a bank account number. A published Pack holds none. Ziffr uses these before a
// Hand-over so that the creator hears it first; the Marketplace applies the same rules to the file it receives.
// Pure code with no imports, so both sides can use it. A find is a likeness, not a proof.

// A bank account number in the international form, told from other codes by its check digits.
const IBAN = /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,3})?\b/g;
const ibanHolds = (raw: string) => {
  const s = raw.replace(/ /g, "");
  if (s.length < 15 || s.length > 34) return false;
  let rest = 0;
  for (const c of s.slice(4) + s.slice(0, 4)) for (const d of String(parseInt(c, 36))) rest = (rest * 10 + Number(d)) % 97;
  return rest === 1;
};
// The part before the @ is capped: without a bound, a long text with no @ takes time that grows with its square.
const EMAIL = /[\p{L}\p{N}._%+-]{1,64}\s?(?:@|\(at\)|\[at\])\s?[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/iu;
// A phone number written as one: from + or 00, or from 0 with a separator after the area code. Amounts, years and
// dates do not start so.
const PHONE = /(?:(?<![\p{L}\p{N}.,])(?:\+|00)[ .(\-/]?\d{1,3}(?:[ .()\-/]{0,2}\d){6,12}|(?<![\p{L}\p{N}.,])\(?0\d{1,4}\)?[ /-]\d{2,4}(?:[ -]?\d{2,4}){1,3})(?![\p{L}\p{N}])/u;

/** What in a text looks like a person's own data, in words, or null. */
export function privateData(text: string): string | null {
  if (EMAIL.test(text)) return "an email address";
  if ((text.match(IBAN) ?? []).some(ibanHolds)) return "a bank account number";
  if (PHONE.test(text)) return "a phone number";
  return null;
}

/** Every text of a file's value with its path; the logo's data is a picture, not words. */
export function textsOf(value: unknown, path = ""): { path: string; text: string }[] {
  if (typeof value === "string") return [{ path, text: value }];
  if (Array.isArray(value)) return value.flatMap((v, i) => textsOf(v, `${path}[${i}]`));
  if (value && typeof value === "object") return Object.entries(value).flatMap(([k, v]) => (path === "" && k === "logo" ? [] : textsOf(v, path ? `${path}.${k}` : k)));
  return [];
}

/** A text of a Pack that looks like a person's own data: where it is and what it looks like. */
export type PrivateDataFind = { path: string; what: string };

/** Every such text of a checked Pack. A listing address is a web address by its nature, so only an address of a person
 * in it counts. */
export function privateDataIn(pack: unknown): PrivateDataFind[] {
  return textsOf(pack).flatMap(({ path, text }) => {
    const what = path.startsWith("listing.") ? (EMAIL.test(text) ? "an email address" : null) : privateData(text);
    return what ? [{ path, what }] : [];
  });
}
