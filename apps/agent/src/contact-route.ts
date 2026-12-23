// The Team and Business contact form of the pricing page: POST /contact. No chat session and no model; its own Turnstile action, so it
// works when the chat is switched off. Every field is untrusted: type, size and address are checked here. The message is stored as a
// lead and the `agent-notify` service mails it to sales; this route sends no mail and never holds the mail login.
import type { DatabaseSync } from "node:sqlite";
import { checkEmail, type MxResolver } from "./email-check.ts";
import { oneLine } from "./lead-digest.ts";
import { storeContact } from "./leads.ts";
import { ipRequestAllowed } from "./limits.ts";
import { verifyTurnstile } from "./turnstile.ts";

/** The action the pricing page sets when it renders Turnstile. */
const CONTACT_ACTION = "contact-form";

/** The most characters of each form field. */
const CONTACT_LIMITS = { name: 100, company: 100, people: 20, message: 1000 } as const;

type ContactError = "bad_body" | "ip_rate" | "turnstile" | "missing_field" | "invalid_email" | "rate_limited";
/** The HTTP answer: `{ ok: true }` or `{ ok: false, error }`. */
export type ContactReply = { status: 200; body: { ok: true } } | { status: number; body: { ok: false; error: ContactError } };

const fail = (status: number, error: ContactError): ContactReply => ({ status, body: { ok: false, error } });

/** Handles one post of the contact form. `name`, `company` and `email` are required; `plan`, `people` and `message` are optional. */
export async function handleContact(
  db: DatabaseSync, who: { ip: string; ipHash: string }, body: unknown,
  cfg: Parameters<typeof verifyTurnstile>[2], nowMs = Date.now(), deps: { resolver?: MxResolver; disposable?: ReadonlySet<string> } = {},
): Promise<ContactReply> {
  if (!ipRequestAllowed(db, who.ipHash, nowMs)) return fail(429, "ip_rate");
  const b = body as Record<string, unknown> | null;
  if (!b || Array.isArray(b) || Object.values(b).some((v) => typeof v !== "string")) return fail(400, "bad_body");
  const f = b as Partial<Record<"turnstile" | "name" | "company" | "email" | "people" | "plan" | "message", string>>;
  if (!(await verifyTurnstile(f.turnstile, who.ip, cfg, fetch, CONTACT_ACTION))) return fail(403, "turnstile");
  const name = oneLine(f.name, CONTACT_LIMITS.name), company = oneLine(f.company, CONTACT_LIMITS.company);
  if (!name || !company) return fail(400, "missing_field");
  const email = (f.email ?? "").trim();
  const checked = await checkEmail(email, { resolver: deps.resolver, disposable: deps.disposable });
  if (!checked.ok) return fail(400, checked.error);
  // It becomes the Reply-To of the sales mail: refuse dot shapes a mail server may reject.
  const local = email.slice(0, email.lastIndexOf("@"));
  if (local.startsWith(".") || local.endsWith(".") || local.includes("..")) return fail(400, "invalid_email");
  const r = storeContact(db, { ...who, nowMs }, {
    email, name, company, plan: f.plan === "Team" || f.plan === "Business" ? f.plan : "", people: oneLine(f.people, CONTACT_LIMITS.people), message: oneLine(f.message, CONTACT_LIMITS.message),
    emailKind: checked.kind, mxChecked: checked.mxChecked,
  });
  return r.ok ? { status: 200, body: { ok: true } } : fail(429, "rate_limited");
}
