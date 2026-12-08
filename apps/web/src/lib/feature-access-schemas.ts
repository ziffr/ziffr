// Feature Access (spec 0081; GLOSSARY: Feature Access): the shapes Ziffr Cloud may push, checked with zod. Kept out of the
// route file so they can be tested. Only registry keys, values of the key's kind, plain-text reasons, no repeated key.
import { z } from "zod";
import { FEATURES } from "@ziffr/core/feature-access";

const plain = (max: number) => z.string().trim().min(1).max(max).regex(/^[^\u0000-\u001f\u007f<>]+$/, "Plain text only.");
const keys = Object.keys(FEATURES) as [keyof typeof FEATURES, ...(keyof typeof FEATURES)[]];
const Key = z.enum(keys);
const Value = z.union([z.boolean(), z.number().int().min(-1).max(1_000_000_000)]);
// A key's value must be of the key's kind: a flag takes true or false, a number a whole number from 0 (none allowed) up, or -1 (no limit).
// The Catalogue version a push was computed from (spec 0087): optional, so an older caller keeps working.
const Catalogue = z.number().int().min(1).max(1_000_000_000).nullable().optional();
const fits = (key: keyof typeof FEATURES, value: boolean | number) => (FEATURES[key].kind === "flag" ? typeof value === "boolean" : typeof value === "number");

/** PUT body for one plan: its name and the values it gives (any subset of the keys). */
export const Size = z.object({
  size: plain(60),
  catalogue: Catalogue,
  values: z.partialRecord(Key, Value).refine((v) => Object.entries(v).every(([k, x]) => fits(k as keyof typeof FEATURES, x as boolean | number)), "A value does not fit its key.").refine((v) => Object.keys(v).length <= 50),
}).strict();

/** PUT body for one account (and, as `OrganisationAccess` below, for one Organisation): its plan and its overrides (each key at most once). */
export const Account = z.object({
  account: z.string().min(1).max(200),
  size: plain(60).nullable(),
  catalogue: Catalogue,
  overrides: z.array(z.object({ key: Key, value: Value, reason: plain(200), endsAt: z.string().datetime().nullable() }).strict().refine((o) => fits(o.key, o.value), "A value does not fit its key.")).max(50).refine((l) => new Set(l.map((o) => o.key)).size === l.length, "A key is named twice."),
}).strict();


// A coming change: `size` null says the plan ends. `on` is a day (2027-01-31) or a time in UTC. `interval`, how often the
// coming plan is paid, goes only with a plan name.
const Scheduled = z.object({ size: plain(60).nullable(), on: z.union([z.iso.date(), z.iso.datetime()]), interval: z.enum(["month", "year"]).optional() }).strict()
  .refine((s) => s.interval === undefined || s.size !== null, "An interval needs a plan name.");

// A payment that did not go through: the day the plan ends unless the card is updated.
const PaymentProblem = z.object({ endsOn: z.iso.date() }).strict();

/** PUT body for one Organisation (Cloud API v2, spec 0086 step 2): its plan and overrides, the shapes of an account's push.
 * `scheduled`, `paymentProblem` and `managedBy` (the Workspace that bought the plan) left out keep what is stored; null says there is none. */
export const OrganisationAccess = Account.omit({ account: true }).extend({ paidPlan: z.boolean().optional(), scheduled: Scheduled.nullable().optional(), paymentProblem: PaymentProblem.nullable().optional(), managedBy: z.uuid().nullable().optional() });
