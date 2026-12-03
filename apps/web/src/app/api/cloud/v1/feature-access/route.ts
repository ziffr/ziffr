// GET and PUT /api/cloud/v1/feature-access (spec 0081, ticket #1708; GLOSSARY: Feature Access): Ziffr Cloud pushes what each
// Size gives and what one account has over it, and reads it back page by page to reconcile. Signed like every Cloud call
// (see cloud-route.ts), plain JSON of at most 4 KB, checked with zod: only keys the registry defines, values of the
// kind the key has, plain-text reasons. Answers carry keys, values and account ids, nothing else.
import { z } from "zod";
import { cloudFeatureAccess, FEATURES, setCloudFeatureAccount, setCloudFeatureSize } from "@ziffr/core/feature-access";
import { cloudJson, cloudRoute } from "@/lib/cloud-route";

const Query = z.object({ after: z.string().min(1).max(200).optional(), limit: z.coerce.number().int().min(1).max(100).default(50) }).strict();

const plain = (max: number) => z.string().trim().min(1).max(max).regex(/^[^\u0000-\u001f\u007f<>]+$/, "Plain text only.");
const keys = Object.keys(FEATURES) as [keyof typeof FEATURES, ...(keyof typeof FEATURES)[]];
const Key = z.enum(keys);
const Value = z.union([z.boolean(), z.number().int().min(0).max(1_000_000_000)]);
// A key's value must be of the key's kind: a flag takes true or false, a number a whole number.
const fits = (key: keyof typeof FEATURES, value: boolean | number) => (FEATURES[key].kind === "flag" ? typeof value === "boolean" : typeof value === "number");

const Size = z.object({
  size: plain(60),
  values: z.record(Key, Value).refine((v) => Object.entries(v).every(([k, x]) => fits(k as keyof typeof FEATURES, x as boolean | number)), "A value does not fit its key.").refine((v) => Object.keys(v).length <= 50),
}).strict();

const Account = z.object({
  account: z.string().min(1).max(200),
  size: plain(60).nullable(),
  overrides: z.array(z.object({ key: Key, value: Value, reason: plain(200), endsAt: z.string().datetime().nullable() }).strict().refine((o) => fits(o.key, o.value), "A value does not fit its key.")).max(50),
}).strict();

/** One page of what Ziffr Cloud set: every Size's values and, by account, its Size and overrides. */
export const GET = cloudRoute(async (caller, _body, req) => {
  const q = Query.parse(Object.fromEntries(new URL(req.url).searchParams));
  return cloudJson(await cloudFeatureAccess(caller, { after: q.after ?? null, limit: q.limit }));
});

/** Sets what a Size gives (`{size, values}`) or one account's Size and overrides (`{account, size, overrides}`). */
export const PUT = cloudRoute(async (caller, body) => {
  let parsed: unknown;
  try { parsed = JSON.parse(body); } catch { return cloudJson({ error: { code: "invalid_request", message: "The body is not valid JSON." } }, 400); }
  if (typeof parsed === "object" && parsed !== null && "account" in parsed) {
    const a = Account.parse(parsed);
    await setCloudFeatureAccount(caller, a);
  } else {
    const s = Size.parse(parsed);
    await setCloudFeatureSize(caller, { size: s.size, values: s.values as Record<string, boolean | number> });
  }
  return cloudJson({ ok: true });
});
