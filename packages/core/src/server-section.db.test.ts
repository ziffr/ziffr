// The Server Section against the database: who is named to the console, and that only the fixed list is asked.
import { createHmac, randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { hasServerSection, serverAction, serverPage, serverSection } from "./server-section";
import { workspace } from "./test/db-fixtures";

const folder = mkdtempSync(join(tmpdir(), "zs-"));
const socket = join(folder, "portal.sock");
const env = { ZIFFR_CONSOLE_URL: "https://server.example.com/signin/ziffr", ZIFFR_CONSOLE_SECRET: "s".repeat(32), ZIFFR_CONSOLE_SOCKET: socket };
const assurance = (level: "aal1" | "aal2") => ({ level, hasFactor: level === "aal2", lastVerifiedAt: level === "aal2" ? new Date().toISOString() : null, signedInAt: null });

let w: Awaited<ReturnType<typeof workspace>>;
let owner: string;
let member: string;
let email: string;
let console_: Server;
let heard: { key: string | undefined; body: Record<string, string> }[] = [];
let reply: { status: number; body: string };

beforeAll(async () => {
  w = await workspace("Server Section");
  email = `o-${randomBytes(6).toString("hex")}@example.test`;
  owner = await w.person("owner", { email, signIn: true });
  member = await w.person("member", { email: `m-${randomBytes(6).toString("hex")}@example.test`, signIn: true });
  console_ = createServer((req, res) => {
    const parts: Buffer[] = [];
    req.on("data", (p: Buffer) => parts.push(p));
    req.on("end", () => {
      heard.push({ key: req.headers.authorization, body: JSON.parse(Buffer.concat(parts).toString()) as Record<string, string> });
      res.writeHead(reply.status, { "content-type": "application/json" });
      res.end(reply.body);
    });
  });
  await new Promise<void>((done) => console_.listen(socket, done));
});
beforeEach(() => {
  heard = [];
  reply = { status: 200, body: JSON.stringify({ views: ["status", "nonsense"], handed_over: false, data: { services: [{ name: "n8n", running: true }], disk_percent: 4 } }) };
});
afterAll(async () => {
  console_.close();
  rmSync(folder, { recursive: true, force: true });
  await w.cleanup();
});

const me = () => ({ personId: owner, assurance: assurance("aal2") });

describe("server section", () => {
  it("is off unless the socket and console sign-in are both set up", async () => {
    expect(serverSection({})).toBeNull();
    expect(serverSection({ ...env, ZIFFR_CONSOLE_SOCKET: "" })).toBeNull();
    expect(serverSection({ ...env, ZIFFR_CONSOLE_SOCKET: "http://example.com/x.sock" })).toBeNull();
    expect(serverSection({ ...env, ZIFFR_CONSOLE_SECRET: "" })).toBeNull();
    expect(await hasServerSection({ personId: owner }, {})).toBe(false);
    expect(await serverPage(me(), "status", undefined, {})).toEqual({ refused: "off" });
  });

  it("shows its way only to an Owner or Admin", async () => {
    expect(await hasServerSection({ personId: owner }, env)).toBe(true);
    expect(await hasServerSection({ personId: member }, env)).toBe(false);
  });

  it("names nobody to the console whom Ziffr would not vouch for", async () => {
    expect(await serverPage({ personId: member, assurance: assurance("aal2") }, "status", undefined, env)).toEqual({ refused: "not_allowed" });
    expect(await serverPage({ personId: owner, assurance: assurance("aal1") }, "status", undefined, env)).toEqual({ refused: "second_factor" });
    expect(await serverAction({ personId: member, assurance: assurance("aal2") }, "restart-n8n", {}, env)).toEqual({ refused: "not_allowed" });
    expect(heard).toEqual([]);
  });

  it("asks with the made key and the verified address, and reads only what it knows", async () => {
    const page = await serverPage(me(), "status", undefined, env);
    expect(page).toMatchObject({ views: ["status"], data: { view: "status", services: [{ name: "n8n", running: true }], diskPercent: 4 } });
    expect(heard[0]!.body).toMatchObject({ action: "view", view: "status", email });
    expect(heard[0]!.key).toBe(`Bearer ${createHmac("sha256", env.ZIFFR_CONSOLE_SECRET).update("ziffr-server-section").digest("hex")}`);
  });

  it("asks only for the fixed views and actions", async () => {
    expect(await serverPage(me(), "shell", undefined, env)).toEqual({ refused: "not_allowed" });
    expect(await serverAction(me(), "connect", {}, env)).toEqual({ refused: "not_allowed" });
    expect(heard).toEqual([]);
    reply = { status: 200, body: JSON.stringify({ notice: "backup_started" }) };
    expect(await serverAction(me(), "backup-now", {}, env)).toEqual({ notice: "backup_started" });
  });

  it("reads who vouched for each entry of the history, and nothing else", async () => {
    reply = { status: 200, body: JSON.stringify({ views: ["access"], data: { history: [{ action: "a", via: "ziffr" }, { action: "b", via: "page" }, { action: "c", via: "<b>" }] } }) };
    const page = await serverPage(me(), "access", undefined, env);
    expect("data" in page && page.data?.view === "access" && page.data.history.map((h) => h.via)).toEqual(["ziffr", "page", null]);
  });

  it("says when the console refuses or does not answer", async () => {
    reply = { status: 403, body: "{}" };
    expect(await serverPage(me(), "status", undefined, env)).toEqual({ refused: "not_allowed" });
    reply = { status: 500, body: "oops" };
    expect(await serverPage(me(), "status", undefined, env)).toEqual({ refused: "unreachable" });
    expect(await serverPage(me(), "status", undefined, { ...env, ZIFFR_CONSOLE_SOCKET: join(folder, "gone.sock") })).toEqual({ refused: "unreachable" });
  });

  it("reads a refused login only for a system that has one stored", async () => {
    reply = { status: 200, body: JSON.stringify({ views: ["connect"], data: { systems: [{ id: "a", connected: true, refused: true }, { id: "b", connected: false, refused: true }, { id: "c", connected: true }] } }) };
    const page = await serverPage(me(), "connect", undefined, env);
    expect(page).toMatchObject({ data: { systems: [{ refused: true }, { connected: false, refused: false }, { connected: true, refused: false }] } });
  });
});
