// The addresses Auth may send a browser back to after sign-in (spec 0066, GLOSSARY: Admin Address). Kept apart from
// init.mjs, which runs on import, so a test can call it.
//
// Auth (GoTrue) matches the whole requested address, query included, against these globs; "." and "/" are
// separators, "?" is a one-character wildcard unless escaped, and "**" crosses separators. The app always asks for
// `<origin>/auth/callback?next=<percent-encoded path>`, so the callback alone is not enough: with a query Auth
// would fall back to the main address. The main address needs no entry with a query (Auth always accepts its own
// site address); the Admin Address gets exactly its callback path, bare or with `next=`, on its own origin: no
// other host, no other path.

/** The comma-separated allow list for Auth: the callback of the main address, and of the Admin Address when set. */
export function authAllowList(siteUrl, adminOrigin) {
  const entries = [`${siteUrl}/auth/callback`];
  if (adminOrigin) entries.push(`${adminOrigin}/auth/callback`, `${adminOrigin}/auth/callback\\?next=**`);
  return entries.join(",");
}
