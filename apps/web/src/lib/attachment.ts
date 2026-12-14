// The Content-Disposition of a download whose name came from a person, such as a Filled Copy (spec 0118).

/** `attachment` with the name twice: plain ASCII for old browsers and the full name percent-encoded (RFC 6266). Nothing in
 * it can end the header, the quotes or name a folder. */
export function attachment(name: string): string {
  const clean = name.replace(/[\p{Cc}\p{Cf}\p{Cs}/\\]/gu, "").slice(0, 250);
  const ascii = clean.replace(/[^\x20-\x7e]|["%;]/g, "_");
  const full = encodeURIComponent(clean).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${ascii}"; filename*=UTF-8''${full}`;
}
