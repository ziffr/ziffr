// TEST ONLY (spec 0087 ticket 3; GLOSSARY: License). A signing key whose private half is in the repository, so tests can make
// Licenses. It must never reach production code or the image: `license-test-key-leak.test.ts` fails if any shipped file holds it.
import { createPrivateKey, sign, randomUUID } from "node:crypto";
import type { LicenseClaims, LicensePublicKey } from "../license-format";

/** The test key's id. */
export const TEST_KID = "test-key-1";
/** Its public half, as the verifier's list holds it (never in production). */
export const TEST_PUBLIC_KEY = "pBpkquKWQynnCPxuYD_NiboUu_eHIem4wfnDhX6Kgzs";
const TEST_SEED = "mn7rn8aeojuA8XNpRDk-WNEVUc895vOJ1uzOlwdPRZA";
/** The key list tests put in place of the production one. */
export const TEST_KEYS: readonly LicensePublicKey[] = [{ kid: TEST_KID, publicKey: TEST_PUBLIC_KEY, notAfter: 4_000_000_000 }];

const b64 = (v: unknown) => Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url");

/** What a test may change in a License; everything else is a sensible default. */
export type TestLicenseOptions = {
  installationId: string; kind?: "installation" | "operator"; iat: number; exp: number; serial?: number; jti?: string;
  grants?: unknown; packs?: unknown; catalogue?: unknown; claims?: Record<string, unknown>; header?: Record<string, unknown>; kid?: string; privateSeed?: string;
};

/** A signed License file for a test. `claims` and `header` replace or add fields, to make a wrong one on purpose. */
export function signTestLicense(o: TestLicenseOptions): string {
  const claims: Record<string, unknown> = {
    v: 1, iss: "ziffr", sub: { kind: o.kind ?? "installation", id: o.installationId }, iat: o.iat, exp: o.exp, jti: o.jti ?? randomUUID(),
    serial: o.serial ?? 1, catalogue: o.catalogue ?? 1, grants: o.grants ?? [{ key: "release_lists", value: true, entry: "bundle-team@3" }], packs: o.packs ?? [],
    ...(o.claims ?? {}),
  };
  const header = { alg: "EdDSA", typ: "ziffr-license", kid: o.kid ?? TEST_KID, ...(o.header ?? {}) };
  const head = b64(header);
  const body = b64(claims);
  const der = Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), Buffer.from(o.privateSeed ?? TEST_SEED, "base64url")]);
  const sig = sign(null, Buffer.from(`${head}.${body}`, "ascii"), createPrivateKey({ key: der, format: "der", type: "pkcs8" }));
  return `${head}.${body}.${sig.toString("base64url")}`;
}

/** A file with the given header and payload text signed by the test key, for shapes `signTestLicense` would not make. */
export function signRaw(headerText: string, payloadText: string): string {
  const head = b64(headerText);
  const body = b64(payloadText);
  const der = Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), Buffer.from(TEST_SEED, "base64url")]);
  return `${head}.${body}.${sign(null, Buffer.from(`${head}.${body}`, "ascii"), createPrivateKey({ key: der, format: "der", type: "pkcs8" })).toString("base64url")}`;
}

/** The claims type, re-exported so tests need one import. */
export type { LicenseClaims };
