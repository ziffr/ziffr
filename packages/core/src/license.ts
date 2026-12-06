// The License on this Installation and its Installation ID (spec 0087 ticket 3; GLOSSARY: License, Installation ID, Feature Access).
// Installing a License (an Installation Admin uploads a file), reading it back for the resolver, and the one operator gate:
// pushed grants count only while the Installation holds a live operator License, and only once LICENSING_ENFORCED is true
// (licensing.ts, ticket 8). Until then nothing here refuses or changes anything a person sees.
// Every read verifies the stored text again (remembered in memory by its hash); the resolver never trusts a stored number.
// Fail safe: a refusal or any read error means "no License here", so the next source decides; it never means "everything on".
import { db } from "./db";
import { cloudEnabled } from "./cloud-api";
import { assertFreshInstallationAdmin, assertInstallationAdmin, recordInstallationEvent, recordServiceEvent, type InstallationActor } from "./installation-admins";
import {
  GRACE_SECONDS, LICENSE_REFUSALS, buildNewerThanLicense, graceEndsAt, grantInput, licenseHash, licensePhase, verifyLicense, verifyLicenseStatic,
  type LicenseClaims, type LicenseRefusal, type StaticContext,
} from "./license-format";
import { LICENSE_KEYS, REVOKED_KIDS } from "./license-keys";
import { LICENSING_ENFORCED } from "./licensing";
import { BUILD_RELEASE_DATE } from "./ziffr-version";

/** The keys an operator License carries beyond the registry: `operator` (a flag, no price and no customer data). */
const OPERATOR_KEY = "operator";

type Row = {
  jws: string; jti: string; serial: number; sub_kind: string; iat: number; exp: number; high_water_iat: number; high_water_serial: number;
  installed_by: string | null; installed_at: string; expired_noted: boolean;
};
const COLUMNS = "jws, jti, serial, sub_kind, iat, exp, high_water_iat, high_water_serial, installed_by, installed_at, expired_noted";

let knownId: string | null = null;

/** This Installation's ID: made once in the database (a migration), so a restore keeps it. Internal: only Installation Admins are
 * ever shown it (licenseStatus). Stable across calls and concurrent first reads: one row, made before any read. */
export async function installationId(): Promise<string> {
  if (knownId) return knownId;
  let r = await db().from("installation_identity").select("id").maybeSingle();
  if (r.error) throw new Error("The Installation ID could not be read.");
  if (!r.data) {
    // Only a database made some other way lacks the row; making it is idempotent, so concurrent first reads end with one.
    const up = await db().from("installation_identity").upsert({ singleton: true }, { onConflict: "singleton", ignoreDuplicates: true });
    if (up.error) throw new Error("The Installation ID could not be made.");
    r = await db().from("installation_identity").select("id").maybeSingle();
    if (r.error || !r.data) throw new Error("The Installation ID could not be read.");
  }
  knownId = String(r.data.id);
  return knownId;
}

async function context(): Promise<StaticContext> {
  const { FEATURES } = await import("./feature-access");
  return {
    keys: LICENSE_KEYS, revokedKids: REVOKED_KIDS, installationId: await installationId(),
    kindOf: (key) => (key === OPERATOR_KEY ? "flag" : Object.prototype.hasOwnProperty.call(FEATURES, key) ? FEATURES[key as keyof typeof FEATURES].kind : null),
  };
}

async function readRow(): Promise<Row | null> {
  const r = await db().from("installation_license").select(COLUMNS).maybeSingle();
  if (r.error) throw new Error("The License could not be read.");
  return (r.data as Row | null) ?? null;
}

type Held = { row: Row; claims: LicenseClaims };
// The static verdict per stored text (and Installation ID), so a read costs a hash and a lookup, not a signature check.
const verified = new Map<string, LicenseClaims | null>();

/** The License held now, verified again, with its row; null when none, or when the stored text no longer verifies. Never throws. */
async function loadHeld(): Promise<{ row: Row | null; held: Held | null; unreadable: boolean }> {
  try {
    const row = await readRow();
    if (!row) return { row: null, held: null, unreadable: false };
    const ctx = await context();
    const cacheKey = `${ctx.installationId}:${licenseHash(row.jws)}`;
    let claims = verified.get(cacheKey);
    if (claims === undefined) {
      const s = verifyLicenseStatic(row.jws, ctx);
      claims = s.ok ? s.claims : null;
      if (verified.size > 8) verified.clear();
      verified.set(cacheKey, claims);
    }
    return { row, held: claims ? { row, claims } : null, unreadable: claims === null };
  } catch {
    return { row: null, held: null, unreadable: false };
  }
}

const highWater = (h: Held) => Math.max(Number(h.row.high_water_iat) || 0, h.claims.iat);

/** What the resolver is given for one key from the License: the value, its end plus 14 days of grace (the grace lives here, not in
 * the resolver) and the time to judge by, never earlier than the newest License time seen (a clock set back gives nothing back).
 * `license` is null when there is none, it names no such key, the key is not in the registry, or this build is newer than the License covers (`rel`). -1 is no limit, as everywhere. */
export async function licenseInputs(key: string, now = new Date(), buildReleaseDate: string | null = BUILD_RELEASE_DATE): Promise<{ license: { value: boolean | number; endsAt: string } | null; now: Date }> {
  const { held } = await loadHeld();
  if (!held) return { license: null, now };
  return grantInput(held.claims, key, now, highWater(held), buildReleaseDate);
}

/** Whether this Installation holds an operator License that is live or in its 14 days of grace. False on any doubt. */
export async function operatorLicenseLive(now = new Date()): Promise<boolean> {
  const { held } = await loadHeld();
  return !!held && held.claims.sub.kind === "operator" && licensePhase(held.claims, now, highWater(held)) !== "ended";
}

/** The one operator gate (spec 0087 D1, A1): whether grants Ziffr Cloud pushed count here. While licensing is not enforced they
 * always do, as before; afterwards only while the Installation holds a live operator License. Every place that applies a pushed
 * value or starts a Trial asks this, so there is one place to read. Reuses the one licensing switch, never a second. */
export async function pushesCount(now = new Date()): Promise<boolean> {
  return !LICENSING_ENFORCED || (await operatorLicenseLive(now));
}

/** The result of installing a file: what happened, or the plain reason it was refused (nothing changed). */
export type InstallResult =
  | { ok: true; outcome: "installed" | "renewed" | "unchanged"; serial: number }
  | { ok: false; code: LicenseRefusal; words: string };

const day = (unix: number) => new Date(unix * 1000).toISOString().slice(0, 10);

/** Installs a License file an Installation Admin uploaded. Refuses (and changes nothing) any file the verifier refuses, and says
 * why; the same file again is a no-op. Every outcome but "unchanged" is a line in the Installation's audit (never the file's text). */
export async function installLicense(actor: InstallationActor, text: string): Promise<InstallResult> {
  await assertFreshInstallationAdmin(actor);
  const ctx = await context();
  const row = await readRow();
  const verdict = verifyLicense(text, {
    ...ctx, now: new Date(), highWaterIat: row ? Number(row.high_water_iat) : 0,
    installed: row ? { serial: Number(row.serial), jti: row.jti } : null,
  });
  if (!verdict.ok) {
    const named = verdict.claims ? ` jti=${verdict.claims.jti} serial=${verdict.claims.serial}` : "";
    await recordInstallationEvent(actor.personId, "license.refused", `code=${verdict.code}${named}`);
    return { ok: false, code: verdict.code, words: LICENSE_REFUSALS[verdict.code] };
  }
  const c = verdict.claims;
  if (verdict.same) return { ok: true, outcome: "unchanged", serial: c.serial };
  const values = {
    singleton: true, jws: text.trim(), jti: c.jti, serial: c.serial, sub_kind: c.sub.kind, iat: c.iat, exp: c.exp,
    high_water_iat: Math.max(row ? Number(row.high_water_iat) : 0, c.iat), high_water_serial: Math.max(row ? Number(row.high_water_serial) : 0, c.serial),
    installed_by: String(actor.personId).slice(0, 64), installed_at: new Date().toISOString(), expired_noted: false,
  };
  // One writer wins: the first install needs the row not to exist yet, a renewal needs the row still to be the one it was read as.
  const saved = row
    ? await db().from("installation_license").update(values).eq("singleton", true).eq("jti", row.jti).eq("serial", row.serial).select("jti")
    : await db().from("installation_license").insert(values).select("jti");
  if (saved.error || !saved.data || saved.data.length !== 1) throw new Error("The License could not be saved. Try again.");
  const entries = [...new Set(c.grants.map((g) => g.entry))].join(",");
  await recordInstallationEvent(actor.personId, row ? "license.renewed" : "license.installed", `jti=${c.jti} serial=${c.serial} until=${day(c.exp)} entries=${entries}`);
  return { ok: true, outcome: row ? "renewed" : "installed", serial: c.serial };
}

/** What the License page shows an Installation Admin. */
export type LicenseStatus = {
  installationId: string;
  /** Whether licensing is enforced in this version; while false a License changes nothing. */
  enforced: boolean;
  /** Whether this Installation is run by Ziffr Cloud (hosted): its operator License is the one that matters. */
  hosted: boolean;
  state: "none" | "live" | "grace" | "ended";
  /** A License is stored but no longer verifies (a key was dropped, or the database was edited). */
  unreadable: boolean;
  kind: "installation" | "operator" | null;
  serial: number | null;
  issuedAt: string | null;
  endsAt: string | null;
  graceEndsAt: string | null;
  /** A perpetual License covers Ziffr releases up to this day (YYYY-MM-DD), or null. */
  coversUpTo: string | null;
  /** This version of Ziffr is newer than the License covers, so the License adds nothing to the free features. */
  buildNewerThanLicense: boolean;
  catalogue: number | null;
  grants: { key: string; value: boolean | number; entry: string; fromNewerZiffr: boolean }[];
  packs: number;
  lastRefusal: { at: string; code: LicenseRefusal | null; words: string } | null;
};

/** The License as an Installation Admin sees it: the Installation ID, the License held (entries, end, grace, number) and the last
 * refusal. Carries nothing from the file but keys, values, entry codes and dates. Records the end of a License once, in the audit. */
export async function licenseStatus(actor: InstallationActor): Promise<LicenseStatus> {
  await assertInstallationAdmin(actor);
  const id = await installationId();
  const { held, unreadable, row } = await loadHeld();
  const { FEATURES } = await import("./feature-access");
  const now = new Date();
  const phase = held ? licensePhase(held.claims, now, highWater(held)) : null;
  if (held && phase === "ended" && !held.row.expired_noted) {
    const mark = await db().from("installation_license").update({ expired_noted: true }).eq("singleton", true).eq("expired_noted", false).select("jti");
    if (!mark.error && mark.data?.length === 1) {
      await recordServiceEvent("Ziffr", "license.expired", `jti=${held.claims.jti} serial=${held.claims.serial} ended=${day(held.claims.exp)} grace_days=${GRACE_SECONDS / 86_400}`);
    }
  }
  const last = await db().from("installation_audit_events").select("at, subject").eq("kind", "license.refused").order("id", { ascending: false }).limit(1).maybeSingle();
  const codeOf = typeof last.data?.subject === "string" ? /^code=([a-z_]+)/.exec(last.data.subject)?.[1] : undefined;
  const code = codeOf && Object.prototype.hasOwnProperty.call(LICENSE_REFUSALS, codeOf) ? (codeOf as LicenseRefusal) : null;
  const c = held?.claims ?? null;
  return {
    installationId: id, enforced: LICENSING_ENFORCED, hosted: cloudEnabled(), state: phase ?? "none", unreadable: unreadable && !!row,
    kind: c?.sub.kind ?? null, serial: c?.serial ?? null, issuedAt: c ? new Date(c.iat * 1000).toISOString() : null,
    endsAt: c ? new Date(c.exp * 1000).toISOString() : null, graceEndsAt: c ? graceEndsAt(c).toISOString() : null, coversUpTo: c?.rel ?? null,
    buildNewerThanLicense: c ? buildNewerThanLicense(c, BUILD_RELEASE_DATE) : false, catalogue: c?.catalogue ?? null,
    grants: (c?.grants ?? []).map((g) => ({ ...g, fromNewerZiffr: g.key !== OPERATOR_KEY && !Object.prototype.hasOwnProperty.call(FEATURES, g.key) })),
    packs: c?.packs.length ?? 0,
    lastRefusal: last.data ? { at: String(last.data.at), code, words: code ? LICENSE_REFUSALS[code] : "A file was refused." } : null,
  };
}
