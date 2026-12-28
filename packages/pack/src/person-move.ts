// The Person Move file (GLOSSARY: Person Move; spec 0111 ticket 9): what one person has that belongs to no Workspace,
// as two lines of JSON. The first line is a header with `format`, `protection` and a `digest` of the second line, the
// same conventions as the Workspace Export; the second holds the person's own settings, Workspace by Workspace, with
// Metrics and Workspaces named by their names (a name is only a label: the import looks it up again on its side).
// Security: this is untrusted input on import. Size, depth and every field are checked before anything reads them; a field
// the schema does not name is refused, so a key, secret, token, address or number cannot hide in a file; the digest is
// checked first. The file has no sign-in method, no secret, no address of a Webhook and no email or phone number.
import { createHash, timingSafeEqual } from "node:crypto";
import { appText } from "./file-text.js";
import { checkSchema, parseJson, type Problem, type Schema } from "./json-check.js";

/** The format and its version. */
export const PERSON_MOVE_FORMAT = "ziffr.person-move/1";
/** The only protection known today: the file is not encrypted (spec 0111 question 2). */
export const PERSON_MOVE_PROTECTION_NONE = "none";
/** What a file may hold, checked before it is read and again by the schema. */
export const PERSON_MOVE_LIMITS = { fileBytes: 1_000_000, depth: 8, workspaces: 200, alerts: 500, webhooks: 50, drafts: 200 } as const;

/** One Alert of the person, by Metric name, with the way it is delivered. */
export type PersonMoveAlert = { metric: string; kind: "share_of_target" | "at_or_above" | "below" | "changed_more" | "missing_after_due"; level?: string; delivery: "usual" | "email" | "slack" | "teams" | "telegram"; includeUnapproved: boolean };
/** One Workspace of the person: their role, delivery preferences, Alerts, personal Webhooks and Starter Kit Drafts. */
export type PersonMoveWorkspace = {
  name: string;
  role: "owner" | "admin" | "member" | "guest";
  /** Where this person wants each kind of message, by the ways in order. */
  deliveryPreferences: { kind: "question" | "task" | "reminder" | "update"; ways: string[] }[];
  alerts: PersonMoveAlert[];
  /** The names only: no address, no secret. */
  personalWebhooks: string[];
  /** The names and versions of the person's Starter Kit Drafts; never their documents. */
  starterKitDrafts: { name: string; version?: string }[];
};
/** The first line of a file: its format, version and who made it, so it can be checked before it is read. */
export type PersonMoveHeader = { kind: "header"; format: typeof PERSON_MOVE_FORMAT; ziffr: string; exportedAt: string; protection?: string; digest?: string };
/** The second line of a file: what the person keeps, Workspace by Workspace, and what was left out. */
export type PersonMoveBody = { kind: "person"; workspaces: PersonMoveWorkspace[]; /** The ids of the person's Favourite Starter Kits; left out when there are none, so an older Ziffr still reads the file. */ favouriteStarterKits?: string[]; /** Counts of what the file leaves out and why, for the report. */ leftOut: { what: string; count: number }[] };

const name = (max: number): Schema => ({ ...appText(max), minLength: 1 });
const obj = (properties: Record<string, Schema>, required: string[]): Schema => ({ type: "object", properties, required, additionalProperties: false });

/** The schema of both lines; the generated reference is made from it. */
export const PERSON_MOVE_SCHEMA: Schema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "https://ziffr.net/schemas/ziffr.person-move-1.json",
  title: "Ziffr Person Move, one line (ziffr.person-move/1)",
  description: "The two lines of a Person Move: a header and the person's own settings. No sign-in method, secret, Webhook address, email address or phone number.",
  oneOf: [
    obj({
      kind: { const: "header" },
      format: { const: PERSON_MOVE_FORMAT },
      ziffr: { type: "string", maxLength: 40, pattern: "^[0-9]{1,4}\\.[0-9]{1,4}\\.[0-9]{1,4}(?:-[0-9A-Za-z.-]{1,30})?$" },
      exportedAt: { type: "string", maxLength: 40, pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.]{5,16}Z$" },
      protection: { type: "string", maxLength: 32, pattern: "^[a-z][a-z0-9-]{0,31}$" },
      digest: { type: "string", pattern: "^sha256:[0-9a-f]{64}$" },
    }, ["kind", "format", "ziffr", "exportedAt"]),
    obj({
      kind: { const: "person" },
      workspaces: {
        type: "array", maxItems: PERSON_MOVE_LIMITS.workspaces,
        items: obj({
          name: name(80),
          role: { enum: ["owner", "admin", "member", "guest"] },
          deliveryPreferences: { type: "array", maxItems: 4, items: obj({ kind: { enum: ["question", "task", "reminder", "update"] }, ways: { type: "array", maxItems: 3, items: { type: "string", maxLength: 20, pattern: "^[a-z]{2,20}$" } } }, ["kind", "ways"]) },
          alerts: {
            type: "array", maxItems: PERSON_MOVE_LIMITS.alerts,
            items: obj({
              metric: name(120),
              kind: { enum: ["share_of_target", "at_or_above", "below", "changed_more", "missing_after_due"] },
              level: { type: "string", maxLength: 40, pattern: "^-?[0-9]{1,18}(?:\\.[0-9]{1,12})?$" },
              delivery: { enum: ["usual", "email", "slack", "teams", "telegram"] },
              includeUnapproved: { type: "boolean" },
            }, ["metric", "kind", "delivery", "includeUnapproved"]),
          },
          personalWebhooks: { type: "array", maxItems: PERSON_MOVE_LIMITS.webhooks, items: name(80) },
          starterKitDrafts: { type: "array", maxItems: PERSON_MOVE_LIMITS.drafts, items: obj({ name: name(120), version: { ...appText(40), minLength: 1 } }, ["name"]) },
        }, ["name", "role", "deliveryPreferences", "alerts", "personalWebhooks", "starterKitDrafts"]),
      },
      favouriteStarterKits: { type: "array", maxItems: 200, items: { type: "string", maxLength: 100, pattern: "^[a-z0-9][a-z0-9-]{0,38}/[a-z0-9][a-z0-9-]{0,59}$" } },
      leftOut: { type: "array", maxItems: 20, items: obj({ what: name(200), count: { type: "integer", minimum: 0, maximum: 1_000_000 } }, ["what", "count"]) },
    }, ["kind", "workspaces", "leftOut"]),
  ],
};

/** Writes the file: the header with its protection and the digest of the second line, then the settings. */
export function writePersonMove(body: PersonMoveBody, header: { ziffr: string; exportedAt: string }): string {
  const second = `${JSON.stringify(body)}\n`;
  const digest = `sha256:${createHash("sha256").update(second, "utf8").digest("hex")}`;
  return `${JSON.stringify({ kind: "header", format: PERSON_MOVE_FORMAT, ziffr: header.ziffr, exportedAt: header.exportedAt, protection: PERSON_MOVE_PROTECTION_NONE, digest } satisfies PersonMoveHeader)}\n${second}`;
}

/** A file read: both lines and its digest, or every problem found. */
export type PersonMoveCheck = { ok: true; header: PersonMoveHeader; body: PersonMoveBody; digest: string } | { ok: false; problems: Problem[] };
const refuse = (message: string, line: number | null = null): PersonMoveCheck => ({ ok: false, problems: [{ path: "", line, message }] });

/**
 * Checks an untrusted file before anything is made of it: size, the two lines, the format and protection, the digest
 * (before the settings are looked at) and then every field against the schema. Nothing is read from the network or run.
 */
export function checkPersonMove(input: string | Uint8Array): PersonMoveCheck {
  const size = typeof input === "string" ? Buffer.byteLength(input, "utf8") : input.byteLength;
  if (size > PERSON_MOVE_LIMITS.fileBytes) return refuse(`The file is larger than ${PERSON_MOVE_LIMITS.fileBytes.toLocaleString("en")} bytes, which is more than a Person Move holds.`);
  let text: string;
  try {
    text = typeof input === "string" ? input : new TextDecoder("utf-8", { fatal: true }).decode(input);
  } catch {
    return refuse("The file is not text in UTF-8.");
  }
  text = text.replace(/^﻿/, "").replace(/\r\n/g, "\n");
  const at = text.indexOf("\n");
  if (at < 0) return refuse("The file has no second line: it is not a Person Move, or it was cut off.");
  const rest = text.slice(at + 1);
  if (!rest.endsWith("\n") || rest.indexOf("\n") !== rest.length - 1) return refuse("A Person Move has exactly two lines: a header and the settings.", 2);
  const lines = [text.slice(0, at), rest.slice(0, -1)];
  const parsed = lines.map((l) => parseJson(l, { maxBytes: PERSON_MOVE_LIMITS.fileBytes, maxDepth: PERSON_MOVE_LIMITS.depth }));
  for (const [i, p] of parsed.entries()) if (!p.ok) return { ok: false, problems: p.problems.map((x) => ({ ...x, line: i + 1 })) };
  const [head, body] = parsed.map((p) => (p.ok ? p.value : null)) as [Record<string, unknown> | null, unknown];
  if (head === null || typeof head !== "object" || Array.isArray(head)) return refuse("The first line is not a header.", 1);
  if (head.format !== PERSON_MOVE_FORMAT) return refuse(`This file is not a ${PERSON_MOVE_FORMAT} file. A Workspace Export is read on the Workspace import, not here.`, 1);
  if (head.protection !== undefined && head.protection !== PERSON_MOVE_PROTECTION_NONE) return refuse("This file is protected in a way this Ziffr does not know, so it cannot read it. Open it with a newer Ziffr.", 1);
  if (head.digest === undefined) return refuse("The header has no digest, so the file cannot be checked. Download it again.", 1);
  if (typeof head.digest !== "string" || !/^sha256:[0-9a-f]{64}$/.test(head.digest)) return refuse("The digest in the header is not a SHA-256 digest (“sha256:” and 64 hex digits).", 1);
  const got = createHash("sha256").update(rest, "utf8").digest();
  if (!timingSafeEqual(got, Buffer.from(head.digest.slice(7), "hex"))) return refuse("The file does not match the digest in its header: it was changed, cut off or damaged after it was written. Download it again.", 1);
  const problems = [
    ...checkSchema(PERSON_MOVE_SCHEMA, head, parsed[0].ok ? parsed[0].lines : undefined).map((p) => ({ ...p, line: 1 })),
    ...checkSchema(PERSON_MOVE_SCHEMA, body, parsed[1].ok ? parsed[1].lines : undefined).map((p) => ({ ...p, line: 2 })),
  ];
  if (problems.length) return { ok: false, problems };
  const b = body as PersonMoveBody;
  const names = b.workspaces.map((w) => w.name.toLowerCase());
  if (new Set(names).size !== names.length) return refuse("Two Workspaces in the file have the same name.", 2);
  return { ok: true, header: head as unknown as PersonMoveHeader, body: b, digest: head.digest };
}
