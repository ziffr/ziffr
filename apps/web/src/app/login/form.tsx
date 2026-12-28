"use client";
// The sign-in form: an email link with a Sign-in Code (GLOSSARY) always; the providers that are set up as buttons.
import { useCallback, useEffect, useState, useTransition } from "react";
import { Turnstile } from "@/components/turnstile";
import { Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { sendSignInLink, signInWith, takeInvitedAddress, verifySignInCode } from "@/app/auth-actions";
import type { Provider } from "@/lib/sign-in";

export function LoginForm({ next, providers, turnstileSiteKey = null, above, below, codes = false }: { codes?: boolean; above?: React.ReactNode; below?: React.ReactNode; next?: string; providers: { id: Provider; label: string }[]; turnstileSiteKey?: string | null }) {
  const [email, setEmail] = useState("");
  // Coming back from "Sign in as" on an Invitation: the address the server carried over, once. Nothing otherwise.
  useEffect(() => {
    if (!next?.startsWith("/invite/")) return;
    void takeInvitedAddress(next).then((address) => address && setEmail((typed) => typed || address)).catch(() => {});
  }, [next]);
  const [check, setCheck] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const onAnswer = useCallback((a: string | null) => setCheck(a), []);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [pending, start] = useTransition();
  // The check-your-email state replaces the form; it names the address, and the way back is a button, not a reload.
  const again = () => { setSent(false); setCode(""); setError(null); setCheck(null); setRound((r) => r + 1); };
  if (sent && !codes) return (
    <div className="space-y-3 text-sm">
      <div role="status" className="space-y-3">
        <span className="flex size-10 items-center justify-center rounded-full bg-muted"><Mail aria-hidden className="size-5" /></span>
        <h2 className="text-[length:var(--text-lg)] font-medium">Check your email</h2>
        <p className="break-words text-muted-foreground">We sent an email to <span className="font-medium text-foreground">{email}</span>. Open its link to sign in. If it does not arrive, look in your spam folder.</p>
      </div>
      <Button type="button" variant="outline" size="sm" className="max-md:min-h-11" onClick={again}>Use another address</Button>
    </div>
  );
  // Only where Ziffr sends the email is there a code in it: then typing the code is the one thing to do.
  if (sent) return (
    <div className="space-y-4 text-sm">
      <div role="status" className="space-y-2">
        <h2 className="text-[length:var(--text-lg)] font-medium">Type the code from your email</h2>
        <p className="break-words text-muted-foreground">We sent it to <span className="font-medium text-foreground">{email}</span>.</p>
      </div>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          start(async () => {
            const result = await verifySignInCode(email, code, next).catch(() => ({ error: "Signing in did not work. Try again." }));
            // A full load: the whole app is drawn again for the person now signed in.
            if ("to" in result) return window.location.assign(result.to);
            setError(result.error);
          });
        }}
      >
        <label className="block">
          <span className="mb-1 block font-medium">6-digit code</span>
          {/* Room for a space a mail program may copy along; the server drops it. */}
          <Input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]*" maxLength={9} required value={code} onChange={(e) => setCode(e.target.value)} className="h-11 text-base tracking-widest md:text-base" />
        </label>
        <Button type="submit" size="lg" className="min-h-11 w-full" disabled={pending || code.replace(/\s/g, "").length !== 6}>Sign in</Button>
        {error && <p role="alert" className="text-destructive">{error}</p>}
      </form>
      <p className="text-muted-foreground">Or click the link in the email, in this browser. Nothing there? Look in your spam folder.</p>
      <Button type="button" variant="link" size="sm" className="px-0 max-md:min-h-11" onClick={again}>Use another address</Button>
    </div>
  );
  return (
    <div className="space-y-6">
      {/* The heading and notices of the page go once the check-your-email card replaces the form, so nothing is said twice. */}
      {above}
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          // An answer works once: after a refusal the check is drawn again for the next try.
          start(async () => {
            const result = await sendSignInLink(email, next, check ?? undefined).catch(() => ({ error: "The link could not be sent. Try again." }));
            if (!result) return setSent(true);
            // A check answer counts once: a new one for the next try.
            setError(result.error); setCheck(null); setRound((r) => r + 1);
          });
        }}
      >
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Work email</span>
          <Input type="email" name="email" autoComplete="email" spellCheck={false} placeholder="you@company.com" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        {turnstileSiteKey && <Turnstile siteKey={turnstileSiteKey} onAnswer={onAnswer} resetKey={round} />}
        <Button type="submit" size="lg" className="w-full" disabled={pending || Boolean(turnstileSiteKey && !check)}>Email me a link</Button>
        {below}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </form>
      {providers.length > 0 && (
        <div className="space-y-2">
          <p aria-hidden className="flex items-center gap-3 text-xs text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">or</p>
          {providers.map((p) => (
            <Button key={p.id} variant="outline" className="w-full" disabled={pending || Boolean(turnstileSiteKey && !check)} onClick={() => start(async () => { const result = await signInWith(p.id, next, check ?? undefined); if (result) { setError(result.error); setCheck(null); setRound((r) => r + 1); } })}>
              Continue with {p.label}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}
