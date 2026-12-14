"use client";
// The button of the Partner's sign-in page (GLOSSARY: Showcase Partner): takes the link's token from the part of the address after the
// # sign, which the browser never sends anywhere, puts it in a form that posts to this app, and removes it from the address bar.
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

/** The token pattern the server expects (32 random bytes, base64url); anything else is not offered to the button. */
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

/** A form that signs in with the token of the address. */
export function EnterForm() {
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    const found = new URLSearchParams(window.location.hash.slice(1)).get("t");
    if (found && TOKEN.test(found)) setToken(found);
    // Out of the address bar and the history at once, so it is not copied or shown by accident.
    if (window.location.hash) window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }, []);
  return (
    <form method="post" action="/showcase/partner/enter/go" className="space-y-3">
      <input type="hidden" name="t" value={token ?? ""} />
      <Button type="submit" disabled={!token} className="min-h-11 w-full">Sign in</Button>
      {!token && <p className="text-sm text-muted-foreground" role="status">This address has no link in it. Open the link you were given, or ask for a new one.</p>}
    </form>
  );
}
