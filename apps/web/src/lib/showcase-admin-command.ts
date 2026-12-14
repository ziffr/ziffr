// The operator's Showcase command as it arrives (GLOSSARY: Showcase Partner, Showcase Key; spec 0101 ticket 13): the body of
// POST /api/jobs/showcase-admin is untrusted, so every field is checked here. A field that was SENT and is wrong is refused, never
// dropped: dropping `scopes`, `showcase` or `admin` would make a key broader or a Partner without its Admin.
import { Refused } from "@ziffr/core/actor";
import type { operatorMakeKey, operatorMakePartner } from "@ziffr/core/showcase-operator";

type PartnerInput = Parameters<typeof operatorMakePartner>[1];
type KeyInput = Parameters<typeof operatorMakeKey>[1];
/** A command whose fields passed the shape check. */
export type Checked =
  | { command: "partner.create"; input: PartnerInput }
  | { command: "partner.list" }
  | { command: "partner.suspend" | "partner.restore"; slug: string }
  | { command: "partner.record"; slug: string; on: boolean }
  | { command: "key.make"; input: KeyInput }
  | { command: "key.list"; partner: string }
  | { command: "key.revoke"; prefix: string };

const bad = () => new Refused("A field is missing, too long or not the right kind.");
/** A field that must be there: a string up to `max`. */
const need = (v: unknown, max: number): string => { if (typeof v !== "string" || v.length > max) throw bad(); return v; };
/** A field that may be left out; if it is sent it must be right. */
const opt = (v: unknown, max: number): string | undefined => (v === undefined ? undefined : need(v, max));
const num = (v: unknown): number | undefined => { if (v === undefined) return undefined; if (typeof v !== "number") throw bad(); return v; };

/** Checks a parsed body and says what it asks for; throws a refusal in plain words for anything else. */
export function checked(b: Record<string, unknown>): Checked {
  switch (b.command) {
    case "partner.create":
      return { command: "partner.create", input: { slug: need(b.slug, 12), name: need(b.name, 120), maxShowcases: num(b.max), adminAddress: opt(b.admin, 254) } };
    case "partner.list":
      return { command: "partner.list" };
    case "partner.suspend":
    case "partner.restore":
      return { command: b.command, slug: need(b.slug, 12) };
    case "partner.record":
      if (typeof b.on !== "boolean") throw bad();
      return { command: "partner.record", slug: need(b.slug, 12), on: b.on };
    case "key.make": {
      if (b.scopes !== undefined && (!Array.isArray(b.scopes) || b.scopes.length > 3 || !b.scopes.every((s) => typeof s === "string" && s.length <= 20))) throw bad();
      return { command: "key.make", input: { partner: opt(b.partner, 12), personAddress: need(b.person, 254), name: need(b.name, 80), scopes: b.scopes as string[] | undefined, expiresInDays: num(b.days), showcase: opt(b.showcase, 40) } };
    }
    case "key.list":
      return { command: "key.list", partner: need(b.partner, 12) };
    case "key.revoke":
      return { command: "key.revoke", prefix: need(b.prefix, 12) };
    default:
      throw new Refused("Unknown command.");
  }
}
