// GET and PUT /api/cloud/v1/feature-access (spec 0081, ticket #1708; GLOSSARY: Feature Access): Ziffr Cloud pushes what each
// plan gives and what one account has over it, and reads it back page by page to reconcile. Signed like every Cloud call
// (see cloud-route.ts), plain JSON of at most 4 KB, checked with zod: only keys the registry defines, values of the
// kind the key has, plain-text reasons. Answers carry keys, values and account ids, nothing else.
import { z } from "zod";
import { cloudFeatureAccess, setCloudFeatureAccount, setCloudFeatureSize } from "@ziffr/core/feature-access";
import { Account, Size } from "@/lib/feature-access-schemas";
import { cloudJson, cloudRoute } from "@/lib/cloud-route";

const Query = z.object({ after: z.string().min(1).max(200).optional(), limit: z.coerce.number().int().min(1).max(100).default(50) }).strict();

/** One page of what Ziffr Cloud set: every plan's values and, by account, its plan and overrides. */
export const GET = cloudRoute(async (caller, _body, req) => {
  const q = Query.parse(Object.fromEntries(new URL(req.url).searchParams));
  return cloudJson(await cloudFeatureAccess(caller, { after: q.after ?? null, limit: q.limit }));
});

/** Sets what a plan gives (`{size, values}`) or one account's plan and overrides (`{account, size, overrides}`). */
export const PUT = cloudRoute(async (caller, body) => {
  let parsed: unknown;
  try { parsed = JSON.parse(body); } catch { return cloudJson({ error: { code: "invalid_request", message: "The body is not valid JSON." } }, 400); }
  if (typeof parsed === "object" && parsed !== null && "account" in parsed) {
    const a = Account.parse(parsed);
    await setCloudFeatureAccount(caller, a);
  } else {
    const s = Size.parse(parsed);
    await setCloudFeatureSize(caller, { size: s.size, values: s.values as Record<string, boolean | number>, catalogue: s.catalogue ?? null });
  }
  return cloudJson({ ok: true });
});
