// The sign-in client for asking for an email link (ADR 0003; GLOSSARY: Admin Address, Sign-in Code). The link only
// works with the code verifier this browser keeps for it (PKCE). The auth library writes a new verifier before it asks,
// and a refused request (too soon after the last one, or the email could not be sent) left that new verifier behind:
// the link already in the mailbox then failed with "code challenge does not match". So the cookies are held here and
// written only for a request that was accepted.
type Cookie<O> = { name: string; value: string; options: O };
type Store<O> = { getAll(): { name: string; value: string }[]; set(name: string, value: string, options: O): unknown };

/** Cookie methods for an auth client whose writes reach the browser only when `keep` is called. */
export function heldCookies<O>(store: Store<O>) {
  const held: Cookie<O>[] = [];
  return {
    cookies: { getAll: () => store.getAll(), setAll: (list: Cookie<O>[]) => { held.push(...list); } },
    keep: () => { for (const c of held) store.set(c.name, c.value, c.options); },
  };
}
