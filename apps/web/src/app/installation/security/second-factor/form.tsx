"use client";
// The Second Factor form (spec 0084 ticket B3; GLOSSARY: Second Factor): scan a code with an authenticator app and confirm
// one code, or give a code from the app already set up. The service checks the code; this only sends it.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { giveSecondFactorCode, startSecondFactor, type Enrolment } from "@/app/second-factor-actions";
import { signInAgainForSecondFactor } from "@/app/auth-actions";

/** What the page needs: what the session still has to do, the factor to ask a code of, and until when a lock lasts. */
export function SecondFactorForm({ state, setting, factorId, lockedUntil, lastVerifiedAt, needsSignIn }: {
  state: "ok" | "enrol" | "code"; setting: "required" | "off"; factorId: string | null; lockedUntil: string | null; lastVerifiedAt: string | null; needsSignIn: boolean;
}) {
  const [enrolment, setEnrolment] = useState<Enrolment | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const id = enrolment?.factorId ?? factorId;
  const enrolling = enrolment !== null;

  if (state === "ok" && !enrolling) {
    return (
      <section className="max-w-xl space-y-3 text-sm">
        <p>{factorId ? "Your authenticator app is set up." : setting === "required" ? "" : "No second factor is required on this Installation."}</p>
        {lastVerifiedAt && <p className="text-muted-foreground">Last code given {new Date(lastVerifiedAt).toLocaleString("en-GB")}.</p>}
        {!factorId && setting === "off" && needsSignIn && <SignInAgain />}
        {!factorId && setting === "off" && !needsSignIn && (
          <Button type="button" variant="outline" disabled={pending} onClick={() => start(async () => { const r = await startSecondFactor(); if ("error" in r) { setError(r.error); router.refresh(); } else setEnrolment(r); })}>Set up an authenticator app</Button>
        )}
        {/* Also where no code is required here: signing in to the server page asks for a recent one. */}
        {factorId && <NewCode factorId={factorId} />}
        {error && <p role="alert" className="text-destructive">{error}</p>}
      </section>
    );
  }

  return (
    <section aria-labelledby="sf-heading" className="max-w-xl space-y-4">
      <h2 id="sf-heading" className="font-medium">{state === "code" ? "Enter your code" : "Set up your second factor"}</h2>
      {lockedUntil && <p role="alert" className="text-sm text-destructive">Too many wrong codes. Try again after {new Date(lockedUntil).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}.</p>}
      {state === "enrol" && needsSignIn && <SignInAgain />}
      {state === "enrol" && !enrolling && !needsSignIn && (
        <>
          <p className="text-sm text-muted-foreground">Installation Admins need a code from an authenticator app to open this panel. Set one up now: it takes a minute.</p>
          <Button type="button" disabled={pending || !!lockedUntil} onClick={() => start(async () => { const r = await startSecondFactor(); if ("error" in r) { setError(r.error); router.refresh(); } else setEnrolment(r); })}>Set up an authenticator app</Button>
        </>
      )}
      {enrolling && (
        <div className="space-y-2 text-sm">
          <p className="text-muted-foreground">Scan this code with an authenticator app, then type the six digits it shows.</p>
          {/* An image the authentication service made for this person only: the data address holds the code, nothing else. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={enrolment.qr} alt="Code to scan with an authenticator app" width={180} height={180} className="rounded-[var(--radius-control)] border p-2" style={{ colorScheme: "light", backgroundColor: "Field" }} />
          <p className="text-xs text-muted-foreground">Cannot scan it? Type this key into the app: <code className="break-all font-mono">{enrolment.secret}</code></p>
        </div>
      )}
      {(state === "code" || enrolling) && id && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await giveSecondFactorCode(id, code, enrolling);
              if ("error" in r) { setError(r.error); setCode(""); return; }
              toast.success(enrolling ? "Second factor set up." : "Code accepted.");
              router.replace("/installation");
              router.refresh();
            });
          }}
        >
          <label className="min-w-0 flex-1 text-xs text-muted-foreground">Six-digit code
            <Input value={code} onChange={(e) => { setCode(e.target.value); setError(null); }} inputMode="numeric" autoComplete="one-time-code" maxLength={10} spellCheck={false} placeholder="123456" className="mt-1 font-mono text-base" aria-invalid={error ? true : undefined} aria-describedby={error ? "sf-error" : undefined} />
          </label>
          <Button type="submit" disabled={pending || !!lockedUntil || code.replace(/\D/g, "").length < 6}>{enrolling ? "Confirm" : "Continue"}</Button>
        </form>
      )}
      {error && <p id="sf-error" role="alert" className="text-sm text-destructive">{error}</p>}
    </section>
  );
}

/** What stands in place of setting up when the sign-in is older than 15 minutes. */
function SignInAgain() {
  const [pending, start] = useTransition();
  return (
    <div className="space-y-2 text-sm">
      <p>To set up an authenticator app, sign in again first: it needs a sign-in from the last 15 minutes.</p>
      <Button type="button" disabled={pending} onClick={() => start(() => signInAgainForSecondFactor())}>Sign in again</Button>
    </div>
  );
}

/** A new code on request: destructive actions need a code verified in this session (spec 0084 B5). The server records the time. */
function NewCode({ factorId }: { factorId: string }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await giveSecondFactorCode(factorId, code, false);
          if ("error" in r) { setError(r.error); setCode(""); return; }
          setError(null); setCode("");
          toast.success("Code accepted. It counts for this session.");
          router.refresh();
        });
      }}
    >
      <label className="min-w-0 flex-1 text-xs text-muted-foreground">New code for deleting, closing and other changes
        <Input value={code} onChange={(e) => { setCode(e.target.value); setError(null); }} inputMode="numeric" autoComplete="one-time-code" maxLength={10} spellCheck={false} placeholder="123456" className="mt-1 font-mono text-base" />
      </label>
      <Button type="submit" variant="outline" disabled={pending || code.replace(/\D/g, "").length < 6}>Give code</Button>
      {error && <p role="alert" className="w-full text-sm text-destructive">{error}</p>}
    </form>
  );
}
