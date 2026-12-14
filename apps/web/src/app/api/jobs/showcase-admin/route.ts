// POST /api/jobs/showcase-admin (spec 0101 ticket 13, first part; GLOSSARY: Showcase Partner, Showcase Key): the operator's command
// `docker/showcase-admin.mjs` calls this with the job secret, to make Partners and Showcase Keys on an Installation where no one
// can sign in as an Installation Admin. Only with the job secret (lib/jobs.ts, constant-time compare); anyone else, and every
// Installation where ZIFFR_SHOWCASES is off, gets a bare 404. It is not a new public door: it is guarded exactly as the other jobs are.
// The body is untrusted: small, JSON, one known command, every field checked here and again in the core. A key's secret leaves only
// in the answer to `key.make`, with no-store, and is never logged; a failure answers its plain words, never the database's.
import { Refused } from "@ziffr/core/actor";
import {
  operatorListKeys, operatorListPartners, operatorMakeKey, operatorMakePartner, operatorRevokeKey, operatorSetKpiRecording, operatorSuspendPartner, showcaseOperator,
} from "@ziffr/core/showcase-operator";
import { ShowcaseRefused, showcasesAreOn } from "@ziffr/core/showcase-switch";
import { jobAuthorized, jobNotFound } from "@/lib/jobs";
import { checked } from "@/lib/showcase-admin-command";

const HEADERS = { "cache-control": "no-store" };
const MAX_BODY = 4096;

/** Runs one operator command. */
export async function POST(req: Request) {
  if (!jobAuthorized(req)) return jobNotFound();
  if (!(await showcasesAreOn().catch(() => false))) return jobNotFound();
  const text = await req.text();
  let b: Record<string, unknown>;
  try {
    const parsed: unknown = text.length <= MAX_BODY ? JSON.parse(text) : null;
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error();
    b = parsed as Record<string, unknown>;
  } catch {
    return Response.json({ error: "The request is not a small JSON object." }, { status: 400, headers: HEADERS });
  }
  const op = showcaseOperator();
  try {
    const c = checked(b);
    switch (c.command) {
      case "partner.create":
        return Response.json({ partner: await operatorMakePartner(op, c.input) }, { headers: HEADERS });
      case "partner.list":
        return Response.json({ partners: await operatorListPartners(op) }, { headers: HEADERS });
      case "partner.suspend":
      case "partner.restore":
        await operatorSuspendPartner(op, c.slug, c.command === "partner.suspend");
        return Response.json({ ok: true }, { headers: HEADERS });
      case "partner.record":
        await operatorSetKpiRecording(op, c.slug, c.on);
        return Response.json({ ok: true }, { headers: HEADERS });
      case "key.make":
        return Response.json({ key: await operatorMakeKey(op, c.input) }, { headers: HEADERS });
      case "key.list":
        return Response.json({ keys: await operatorListKeys(op, c.partner) }, { headers: HEADERS });
      case "key.revoke":
        await operatorRevokeKey(op, c.prefix);
        return Response.json({ ok: true }, { headers: HEADERS });
    }
  } catch (e) {
    if (e instanceof Refused || e instanceof ShowcaseRefused) return Response.json({ error: e.message }, { status: 400, headers: HEADERS });
    console.error("Showcase operator: a command failed.");
    return Response.json({ error: "The command failed." }, { status: 500, headers: HEADERS });
  }
}
