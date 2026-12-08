// A one-time message for the next page after a redirect, such as "Workspace deleted" (GLOSSARY: Workspace). A short-lived
// cookie names which message; the words are fixed here, so nothing from a URL, a name or the cookie itself is ever shown.

/** The cookie a server action sets before it redirects; the browser reads it once and removes it. */
export const FLASH_COOKIE = "ziffr-flash";

const MESSAGES = new Map([["workspace-deleted", "Workspace deleted"]]);

/** The words of the message waiting in this `document.cookie` string, or null. */
export function flashMessage(cookie: string): string | null {
  const value = cookie.split("; ").find((c) => c.startsWith(`${FLASH_COOKIE}=`))?.slice(FLASH_COOKIE.length + 1);
  return MESSAGES.get(value ?? "") ?? null;
}
