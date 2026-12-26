// Server Section (GLOSSARY: Server Section, Console Sign-in): on a managed server, what the server's management console
// knows and does, shown inside Ziffr. Ziffr gains nothing on the machine: it asks the console over a socket on the same
// server (ZIFFR_CONSOLE_SOCKET) for one of a fixed set of views and actions, and proves itself with a key made from the
// Console Sign-in secret. Ziffr says who is asking; the console decides their role and records what they did.
// Off, and invisible, unless the socket and Console Sign-in are both set up. A login for a connected system never passes
// through Ziffr: the browser posts it to the console with a one-time ticket.
import { createHmac } from "node:crypto";
import { request } from "node:http";
import { consoleSignIn, runsAWorkspace, vouchedFor } from "./console-signin";
import type { Assurance } from "./admin-second-factor-rules";

/** The views a Server Section can have; which of them a person gets is the console's decision. */
export const SERVER_VIEWS = ["status", "connect", "logs", "backups", "settings", "access"] as const;
/** One view of the Server Section. */
export type ServerView = (typeof SERVER_VIEWS)[number];
/** The actions Ziffr may ask for. Saving a login is not one of them. */
export const SERVER_ACTIONS = ["restart-n8n", "backup-now", "restore", "export", "window", "call", "mark"] as const;
/** One action of the Server Section. */
export type ServerAction = (typeof SERVER_ACTIONS)[number];
/** How a request or action went, as a word; the screen has the sentence. */
export const SERVER_NOTICES = ["saved", "saved_ok", "saved_refused", "saved_untested", "code_wrong", "no_page_account", "bad_field", "expired", "failed", "slow_down", "restarted", "requested", "backup_started", "window_saved"] as const;
/** One of the notice words. */
export type ServerNotice = (typeof SERVER_NOTICES)[number];

type Env = Record<string, string | undefined>;
type Actor = { personId: string; assurance?: Assurance | null };

/** Where the console listens and what Ziffr proves itself with, or null while this server is not managed this way. */
export function serverSection(env: Env = process.env): { socket: string; key: string } | null {
  const signIn = consoleSignIn(env);
  const socket = String(env.ZIFFR_CONSOLE_SOCKET ?? "").trim();
  if (!signIn || socket.length > 100 || !/^\/[A-Za-z0-9._/-]+\.sock$/.test(socket)) return null;
  return { socket, key: createHmac("sha256", signIn.secret).update("ziffr-server-section").digest("hex") };
}

/** Whether to show this person the way to the Server Section. Opening it asks for more (a second factor). */
export async function hasServerSection(actor: { personId: string }, env: Env = process.env): Promise<boolean> {
  return Boolean(serverSection(env)) && runsAWorkspace(String(actor?.personId ?? "").slice(0, 64));
}

/** A field of a login form, as the console describes it. */
export type ServerField = { name: string; label: string; secret: boolean; optional: boolean };
/** A system to connect: connected or not, and how. */
export type ServerSystem = { id: string; label: string; connected: boolean; call: boolean; marked: boolean; where: string; rights: string; fields: ServerField[] };
/** What one view shows. */
export type ServerData =
  | { view: "status"; services: { name: string; running: boolean }[]; diskPercent: number; diskFreeGb: number; lastBackup: string; backupFailed: boolean; version: string }
  | { view: "connect"; systems: ServerSystem[]; addable: { id: string; label: string }[]; ticket: string; postTo: string }
  | { view: "logs"; services: string[]; service: string | null; text: string | null }
  | { view: "backups"; backups: { kind: string; name: string; at: string; mb: number }[] }
  | { view: "settings"; window: string; windows: string[] }
  | { view: "access"; admin: string; consultants: string[]; history: { at: string; who: string; action: string; system: string; via: "ziffr" | "page" | null }[] };

/** Why nothing is shown: not set up, the person may not, or the console did not answer. */
export type ServerRefusal = { refused: "off" | "not_allowed" | "second_factor" | "locked" | "unreachable" };
/** What a view of the Server Section answers. */
export type ServerPage = { consultant: boolean; views: ServerView[]; handedOver: boolean; kit: string | null; data: ServerData | null };

// The answer comes from this server's own console, and is still read field by field: a screen never trusts a shape.
const text = (v: unknown, most = 2000) => (typeof v === "string" ? v.slice(0, most) : "");
const list = (v: unknown, most = 200): Record<string, unknown>[] => (Array.isArray(v) ? v.slice(0, most).filter((x) => x && typeof x === "object") : []);
const words = (v: unknown, most = 100) => (Array.isArray(v) ? v.slice(0, most).map((x) => text(x, 300)) : []);
const secure = (v: unknown) => (text(v).startsWith("https://") ? text(v) : "");

function read(view: ServerView, raw: unknown): ServerData | null {
  if (!raw || typeof raw !== "object") return null;
  const d = raw as Record<string, unknown>;
  switch (view) {
    case "status":
      return { view, services: list(d.services).map((s) => ({ name: text(s.name, 60), running: s.running === true })), diskPercent: Number(d.disk_percent) || 0, diskFreeGb: Number(d.disk_free_gb) || 0, lastBackup: text(d.last_backup, 60), backupFailed: d.backup_failed === true, version: text(d.version, 40) };
    case "connect":
      return {
        view, ticket: text(d.ticket, 100), postTo: secure(d.action),
        addable: list(d.addable).map((s) => ({ id: text(s.id, 60), label: text(s.label, 80) })),
        systems: list(d.systems).map((s) => ({
          id: text(s.id, 60), label: text(s.label, 80), connected: s.connected === true, call: s.call === true, marked: s.marked === true, where: text(s.where), rights: text(s.rights),
          fields: list(s.fields, 20).map((f) => ({ name: text(f.name, 60), label: text(f.label, 120), secret: f.secret === true, optional: f.optional === true })),
        })),
      };
    case "logs":
      return { view, services: words(d.services, 20), service: text(d.service, 40) || null, text: typeof d.text === "string" ? d.text.slice(-100_000) : null };
    case "backups":
      return { view, backups: list(d.backups).map((b) => ({ kind: text(b.kind, 40), name: text(b.name, 80), at: text(b.at, 60), mb: Number(b.mb) || 0 })) };
    case "settings":
      return { view, window: text(d.window, 20), windows: words(d.windows, 10) };
    case "access":
      return { view, admin: text(d.admin, 254), consultants: words(d.consultants, 50), history: list(d.history, 100).map((h) => ({ at: text(h.at, 40), who: text(h.who, 254), action: text(h.action, 120), system: text(h.system, 60), via: h.via === "ziffr" || h.via === "page" ? h.via : null })) };
  }
}

const MOST_BYTES = 1_000_000;

// One question to the console over its socket. Null for anything but a JSON answer with status 200 or 403.
function ask(at: { socket: string; key: string }, body: Record<string, string>): Promise<{ status: number; data: Record<string, unknown> } | null> {
  const sent = JSON.stringify(body);
  return new Promise((done) => {
    const req = request({ socketPath: at.socket, method: "POST", path: "/portal/api", timeout: 120_000, headers: { authorization: `Bearer ${at.key}`, "content-type": "application/json", "content-length": Buffer.byteLength(sent) } }, (res) => {
      const parts: Buffer[] = [];
      let size = 0;
      res.on("data", (part: Buffer) => {
        size += part.length;
        if (size > MOST_BYTES) return void req.destroy();
        parts.push(part);
      });
      res.on("end", () => {
        try {
          const data = JSON.parse(Buffer.concat(parts).toString("utf8")) as Record<string, unknown>;
          done(res.statusCode === 200 || res.statusCode === 403 ? { status: res.statusCode, data } : null);
        } catch {
          done(null);
        }
      });
      res.on("error", () => done(null));
    });
    req.on("timeout", () => req.destroy());
    req.on("error", () => done(null));
    req.on("close", () => done(null));
    req.end(sent);
  });
}

// The person first, the console second: nobody is named to it whom Ziffr would not vouch for.
async function asked(actor: Actor, body: Record<string, string>, env: Env): Promise<ServerRefusal | Record<string, unknown>> {
  const at = serverSection(env);
  if (!at) return { refused: "off" };
  const person = await vouchedFor(actor);
  if ("refused" in person) return person;
  const answer = await ask(at, { ...body, email: person.email });
  if (!answer) return { refused: "unreachable" };
  return answer.status === 200 ? answer.data : { refused: "not_allowed" };
}

/** One view of the Server Section for this person; `service` picks whose log. The console records a log that was read. */
export async function serverPage(actor: Actor, view: string, service?: string, env: Env = process.env): Promise<ServerPage | ServerRefusal> {
  if (!(SERVER_VIEWS as readonly string[]).includes(view)) return { refused: "not_allowed" };
  const answer = await asked(actor, { action: "view", view, service: text(service, 40) }, env);
  if ("refused" in answer) return answer as ServerRefusal;
  return {
    consultant: answer.role === "consultant",
    views: SERVER_VIEWS.filter((v) => words(answer.views, 20).includes(v)),
    handedOver: answer.handed_over === true,
    kit: secure(answer.kit) || null,
    data: read(view as ServerView, answer.data),
  };
}

/** Asks the console for one of its fixed actions. It checks the person's role again and records the action. */
export async function serverAction(actor: Actor, action: string, fields: { system?: string; on?: boolean; window?: string; backup?: string } = {}, env: Env = process.env): Promise<{ notice: ServerNotice } | ServerRefusal> {
  if (!(SERVER_ACTIONS as readonly string[]).includes(action)) return { refused: "not_allowed" };
  const answer = await asked(actor, { action, system: text(fields.system, 60), on: fields.on ? "1" : "", window: text(fields.window, 20), backup: text(fields.backup, 80) }, env);
  if ("refused" in answer) return answer as ServerRefusal;
  const notice = SERVER_NOTICES.find((n) => n === answer.notice);
  return { notice: notice ?? "failed" };
}
