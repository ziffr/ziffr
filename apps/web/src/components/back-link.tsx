// The Schedule's way back (GLOSSARY: Schedule): its rows add `?back=<the Schedule's own address>#row-<id>` so a page it opened can
// return to the same quarter, filters and row. The address is untrusted input: only a path inside the Schedule is followed, never
// another place (no open redirect). The Back button itself is the shell's (page-trail.tsx).

/** The address to return to, or null: only a same-app path that starts with /schedule (then nothing, "?", "#" or "/"), no scheme, no second slash, no backslash or control character. Pure. */
export function safeBack(back: string | string[] | undefined): string | null {
  const v = Array.isArray(back) ? back[0] : back;
  if (typeof v !== "string" || v.length > 500 || !/^\/schedule(?:[?#/]|$)/.test(v)) return null;
  if (/[\\\u0000-\u001f\u007f]/.test(v) || v.startsWith("//") || v.slice(1).includes("//")) return null;
  return v;
}

/** A path with the way back added: `back` is the Schedule's address and `id` the row to return to. Pure. */
export function withBack(path: string, back: string, id: string): string {
  return `${path}${path.includes("?") ? "&" : "?"}back=${encodeURIComponent(`${back}#row-${id}`)}`;
}
