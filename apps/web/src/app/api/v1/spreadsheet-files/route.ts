// POST /api/v1/spreadsheet-files (GLOSSARY: Spreadsheet Source; spec 0147): an automation hands the newest file of a
// folder over with the key of the person's Source. Outside input: the key is checked, a place for
// holding the delivery taken and the call counted before a byte of the body is read, the body has a ceiling, and the files are read in memory and never stored or logged. Errors are
// a code and fixed words; the answer holds counts only, never a name or a figure.
//
// The path is left out of the middleware's matcher: Next would otherwise cut the body off at 10 MB for it.
import { receiveSpreadsheetFile } from "@ziffr/core/spreadsheet-receiving";
import { admitSpreadsheetUpload, spreadsheetPorts } from "@ziffr/core/spreadsheet-sources";
import { apiError, json } from "@/lib/api";
import { BodyTooSlow, readBytesLimited } from "@/lib/limited-body";

export const runtime = "nodejs";

const FILES = 2;
const FILE_BYTES = 20 * 1024 * 1024;
// Two files and the little a multipart body wraps them in.
const BODY_BYTES = FILES * FILE_BYTES + 64 * 1024;
// A place is held while the body arrives, so a slow sender is cut off. 40 MB within a minute needs under 6 Mbit/s.
const PACE = { total: 60_000, idle: 10_000, grace: 10_000, bytesPerSecond: 256 * 1024 };

const tooLarge = () => json({ error: { code: "invalid_request", message: "too_large" } }, 413);
const invalid = () => apiError("invalid_request", "Send `file` and `modified` as multipart/form-data, at most two of each.");

/** Takes up to two files and records what their confirmed places hold. */
export const POST = async (req: Request): Promise<Response> => {
  const key = /^Bearer\s+(\S+)\s*$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  let release: (() => void) | undefined;
  try {
    const admitted = key ? await admitSpreadsheetUpload(key) : "wrong_key";
    if (admitted === "wrong_key") return apiError("unauthorized", "wrong_key", { "www-authenticate": "Bearer" });
    if (admitted === "limited") return apiError("rate_limited", "rate_limited", { "retry-after": "3600" });
    if (admitted === "busy") return apiError("rate_limited", "busy", { "retry-after": "60" });
    release = admitted.release;
    const type = req.headers.get("content-type") ?? "";
    if (!/^multipart\/form-data\s*;/i.test(type)) return invalid();
    const body = await readBytesLimited(req, BODY_BYTES, PACE);
    if (!body) return tooLarge();
    const form = await new Response(body as BodyInit, { headers: { "content-type": type } }).formData().catch(() => null);
    if (!form) return invalid();
    const files = form.getAll("file");
    const modified = form.getAll("modified");
    if (!files.length || files.length > FILES || modified.length > files.length || files.some((f) => typeof f === "string") || modified.some((m) => typeof m !== "string")) return invalid();
    if ((files as File[]).some((f) => f.size > FILE_BYTES)) return tooLarge();
    const received = await Promise.all((files as File[]).map(async (f, i) => ({
      name: f.name.slice(0, 200),
      bytes: new Uint8Array(await f.arrayBuffer()),
      // An ISO time or nothing: it only decides which of two agreeing files is the newer.
      modified: isoTime(modified[i] as string | undefined),
    })));
    const result = await receiveSpreadsheetFile(spreadsheetPorts(), { key: key!, files: received });
    if (!result.ok && result.refusal === "busy") return apiError("rate_limited", "busy", { "retry-after": "60" });
    if (!result.ok) return result.refusal === "wrong_key" ? apiError("unauthorized", "wrong_key") : apiError("unprocessable", result.refusal);
    return json({ recorded: result.recorded, held: result.held, recognised: result.recognised });
  } catch (e) {
    if (e instanceof BodyTooSlow) return apiError("invalid_request", "too_slow");
    // The kind of error only: its words could repeat what was in a file.
    console.error("spreadsheet upload failed", e instanceof Error ? e.name : typeof e);
    return apiError("internal", "Something went wrong.");
  } finally {
    release?.();
  }
};

function isoTime(value: string | undefined): string | undefined {
  const at = value && value.length <= 40 ? Date.parse(value) : NaN;
  return Number.isNaN(at) ? undefined : new Date(at).toISOString();
}
