"use server";
// The Second Factor of Installation Admins (spec 0084 ticket B3; GLOSSARY: Second Factor, Installation Admin): enrolling
// an authenticator app and giving its code. The authentication service checks the code; the core decides whether an
// attempt may be made at all (5 wrong codes in 10 minutes lock the person's Installation pages for 15 minutes, 20 an
// hour per network address) and writes each attempt to the audit before the code is checked. Each answers an error text.
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { attempt } from "@/lib/action-result";
import { authClient } from "@/lib/auth";
import { installationActor } from "@/lib/installation";
import { allowSecondFactorSetup, beginSecondFactorAttempt, recordSecondFactorVerified, secondFactorStatus } from "@ziffr/core/admin-second-factor";
import { codeShape } from "@ziffr/core/admin-second-factor-rules";
import { makeRecoveryCodes, useRecoveryCode } from "@ziffr/core/admin-recovery-codes";
import { connectingAddress } from "@ziffr/core/installation-address";

const SLOW = "Too many wrong codes. Try again in 15 minutes.";
const BUSY = "Too many tries from this network. Try again in an hour.";
const AGAIN = "Setting up needs a sign-in from the last 15 minutes. Sign in again, then set it up.";
const WRONG = "That code did not work. Check the clock on your phone and try again.";

/** What the enrolment shows: the code to scan (an image the service made), the same as text, and the factor's id. */
export type Enrolment = { factorId: string; qr: string; secret: string };

/** Starts enrolling an authenticator app: an unfinished earlier try is removed first, so there is one waiting at most. */
export async function startSecondFactor(): Promise<Enrolment | { error: string }> {
  return attempt(async () => {
    const actor = await installationActor();
    if (!actor) return { error: "Sign in first." };
    const status = await secondFactorStatus(actor);
    if (status.lockedUntil) return { error: SLOW };
    if (actor.assurance?.hasFactor) return { error: "A second factor is set up already." };
    if (status.needsSignIn) return { error: AGAIN };
    const auth = (await authClient()).auth;
    const { data: list } = await auth.mfa.listFactors();
    for (const f of list?.all ?? []) if (f.status === "unverified") await auth.mfa.unenroll({ factorId: f.id });
    const { data, error } = await auth.mfa.enroll({ factorType: "totp", friendlyName: "Authenticator app" });
    if (error || !data) return { error: "Setting up did not work. Try again." };
    // Noted for the service's hook, which verifies a new factor only for a set-up allowed here.
    if (!(await allowSecondFactorSetup(actor, data.id))) return { error: "Setting up did not work. Try again." };
    return { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
  });
}

/** Gives a code: at enrolment (`enrolled`) it makes the factor count, at sign-in it lifts the session to the second step. */
export async function giveSecondFactorCode(factorId: string, code: string, enrolled: boolean): Promise<{ ok: true } | { error: string }> {
  return attempt(async () => {
    const actor = await installationActor();
    if (!actor) return { error: "Sign in first." };
    const digits = codeShape(code);
    if (!digits || typeof factorId !== "string" || factorId.length > 64) return { error: "Type the six digits from your authenticator app." };
    const address = connectingAddress(await headers());
    // Written before the code is checked, so parallel guesses each count.
    const may = await beginSecondFactorAttempt(actor, address);
    if (may === "sign-in") return { error: AGAIN };
    if (may === "locked") return { error: SLOW };
    if (may === "address") return { error: BUSY };
    const auth = (await authClient()).auth;
    // Only a factor of this account can be used: the service refuses any other id.
    const { error } = await auth.mfa.challengeAndVerify({ factorId, code: digits });
    if (error) return { error: WRONG };
    await recordSecondFactorVerified(actor, address, enrolled);
    revalidatePath("/installation", "layout");
    return { ok: true as const };
  });
}

/** Makes 10 new recovery codes (the old ones stop working) and answers them once; nothing keeps them readable. */
export async function makeSecondFactorRecoveryCodes(): Promise<{ codes: string[] } | { error: string }> {
  return attempt(async () => {
    const actor = await installationActor();
    if (!actor) return { error: "Sign in first." };
    const codes = await makeRecoveryCodes(actor);
    revalidatePath("/installation", "layout");
    return { codes };
  });
}

/** Gives a recovery code instead of a code of the app: a valid one ends the old authenticator app, so the person sets up a new one. */
export async function giveRecoveryCode(code: string): Promise<{ ok: true } | { error: string }> {
  return attempt(async () => {
    const actor = await installationActor();
    if (!actor) return { error: "Sign in first." };
    const answer = await useRecoveryCode(actor, connectingAddress(await headers()), String(code ?? ""));
    if (answer === "sign-in") return { error: AGAIN };
    if (answer === "locked") return { error: SLOW };
    if (answer === "address") return { error: BUSY };
    if (answer === "wrong") return { error: "That recovery code did not work. Check it and try again." };
    revalidatePath("/installation", "layout");
    return { ok: true as const };
  });
}
