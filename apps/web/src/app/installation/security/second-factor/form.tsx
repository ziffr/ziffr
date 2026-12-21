"use client";
// The Second Factor form (spec 0084 ticket B3; GLOSSARY: Second Factor): scan a code with an authenticator app and confirm
// one code, or give a code from the app already set up. The service checks the code; this only sends it.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { giveRecoveryCode, giveSecondFactorCode, makeSecondFactorRecoveryCodes, startSecondFactor, type Enrolment } from "@/app/second-factor-actions";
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
  // The recovery codes, shown once after set-up or on request; nothing keeps them readable afterwards.
  const [codes, setCodes] = useState<string[] | null>(null);
  const [usingRecovery, setUsingRecovery] = useState(false);
  const id = enrolment?.factorId ?? factorId;
  const enrolling = enrolment !== null;

  if (codes) return <RecoveryCodes codes={codes} onDone={() => { setCodes(null); setEnrolment(null); router.replace("/installation"); router.refresh(); }} />;

  if (state === "ok" && !enrolling) {
    return (
      <section className="max-w-xl space-y-3 text-sm">
        <p>{factorId ? "Your authenticator app is set up." : setting === "required" ? "" : "No second factor is required on this Installation."}</p>
        {lastVerifiedAt && <p className="text-muted-foreground">Last code given {new Date(lastVerifiedAt).toLocaleString("en-GB")}.</p>}
        {!factorId && setting === "off" && needsSignIn && <SignInAgain />}
        {!factorId && setting === "off" && !needsSignIn && (
          <Button type="button" variant="outline" disabled={pending} onClick={() => start(async () => { const r = await startSecondFactor(); if ("error" in r) { setError(r.error); router.refresh(); } else setEnrolment(r); })}>Set up an authenticator app</Button>
        )}
        {factorId && setting === "required" && <NewCode factorId={factorId} />}
        {factorId && (
          <Button type="button" variant="outline" disabled={pending} onClick={() => start(async () => { const r = await makeSecondFactorRecoveryCodes(); if ("error" in r) setError(r.error); else { setError(null); setCodes(r.codes); } })}>Make new recovery codes</Button>
        )}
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
              if (enrolling) {
                // Shown once, right away: the ten codes are the way back in when the phone is lost.
                toast.success("Second factor set up.");
                const made = await makeSecondFactorRecoveryCodes();
                if ("error" in made) { setError(made.error); router.refresh(); return; }
                setCodes(made.codes);
                return;
              }
              toast.success("Code accepted.");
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
      {state === "code" && !enrolling && <RecoveryEntry open={usingRecovery} onOpen={() => setUsingRecovery(true)} locked={!!lockedUntil} />}
      {error && <p id="sf-error" role="alert" className="text-sm text-destructive">{error}</p>}
    </section>
  );
}

/** For someone who lost their authenticator app: a recovery code ends the old app, then they set up a new one. */
function RecoveryEntry({ open, onOpen, locked }: { open: boolean; onOpen: () => void; locked: boolean }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  if (!open) return <Button type="button" variant="link" className="h-auto p-0 text-sm" onClick={onOpen}>Lost your authenticator app? Use a recovery code</Button>;
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await giveRecoveryCode(code);
          if ("error" in r) { setError(r.error); setCode(""); router.refresh(); return; }
          toast.success("Recovery code accepted. Set up a new authenticator app now.");
          router.refresh();
        });
      }}
    >
      <label className="min-w-0 flex-1 text-xs text-muted-foreground">Recovery code (it works once, then your old app stops working)
        <Input value={code} onChange={(e) => { setCode(e.target.value); setError(null); }} autoComplete="off" autoCapitalize="characters" maxLength={20} spellCheck={false} placeholder="ABCD-EFGH-JKMN" className="mt-1 font-mono text-base" aria-invalid={error ? true : undefined} />
      </label>
      <Button type="submit" disabled={pending || locked || code.replace(/[\s-]/g, "").length < 12}>Use code</Button>
      {error && <p role="alert" className="w-full text-sm text-destructive">{error}</p>}
    </form>
  );
}

/** The ten recovery codes, once. They are not kept in a form that can be read again, so the person writes them down first. */
function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const [saved, setSaved] = useState(false);
  return (
    <section aria-labelledby="rc-heading" className="max-w-xl space-y-3 text-sm">
      <h2 id="rc-heading" className="font-medium">Your recovery codes</h2>
      <p className="text-muted-foreground">If you lose your authenticator app, one of these gets you back in. Each works once. Keep them somewhere offline, such as a password manager or a printout. They are shown only now.</p>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-[var(--radius-control)] border p-3 font-mono text-base" aria-label="Recovery codes">
        {codes.map((c) => <li key={c}>{c}</li>)}
      </ul>
      <label className="flex items-center gap-2"><Checkbox checked={saved} onCheckedChange={(v) => setSaved(v === true)} />I have saved these codes</label>
      <Button type="button" disabled={!saved} onClick={onDone}>Continue</Button>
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
