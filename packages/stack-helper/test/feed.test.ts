// Claiming a Feed (spec 0142, ticket #3811) against a stand-in Ziffr, and a stand-in n8n or, when
// STACK_HELPER_TEST_N8N_URL and STACK_HELPER_TEST_N8N_KEY name a throw-away one, a real n8n of the bundled version.
import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createServer, request, type IncomingMessage, type ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { listen } from "../src/callback.js";
import type { Context } from "../src/context.js";
import { feedClaims } from "../src/feeds.js";
import { n8n } from "../src/n8n.js";
import { createServer as helperServer } from "../src/server.js";
import { readSettings } from "../src/settings.js";

const realUrl = process.env.STACK_HELPER_TEST_N8N_URL;
const realKey = process.env.STACK_HELPER_TEST_N8N_KEY;
const CODE = "ABCDE-FGHJK-MNPQR-STVWX-YZ012-3";
const SECRET = "zfk_test_secret_value_never_shown";
const stamp = Date.now();

const body = async (r: IncomingMessage) => {
  let text = "";
  for await (const chunk of r) text += String(chunk);
  return text ? (JSON.parse(text) as Record<string, unknown>) : {};
};
async function serve(handle: (r: IncomingMessage, s: ServerResponse) => void) {
  const server = createServer(handle);
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return { url: `http://127.0.0.1:${(server.address() as { port: number }).port}`, close: () => void server.close() };
}
const answer = (s: ServerResponse, status: number, value: unknown) => {
  s.writeHead(status, { "content-type": "application/json" });
  s.end(JSON.stringify(value));
};

type Row = Record<string, unknown> & { id: string; name: string };
/** Just enough of n8n's public API. */
function fakeN8n() {
  const state = { credentials: [] as Row[], workflows: [] as Row[], refuseImport: false, next: 0 };
  const handle = async (r: IncomingMessage, s: ServerResponse) => {
    const path = new URL(r.url!, "http://x").pathname.replace("/api/v1", "");
    const data = await body(r);
    const [, kind, id] = path.split("/") as [string, "credentials" | "workflows", string?];
    if (path.startsWith("/credentials/schema/")) return answer(s, 200, { properties: { name: {}, value: {}, allowedHttpRequestDomains: {}, allowedDomains: {} } });
    if (r.method === "GET" && id) return answer(s, 200, state.workflows.find((w) => w.id === id));
    if (r.method === "GET") return answer(s, 200, { data: state[kind] });
    if (r.method === "DELETE") {
      state[kind] = state[kind].filter((c) => c.id !== id);
      return answer(s, 200, {});
    }
    if (kind === "workflows" && state.refuseImport) return answer(s, 400, { message: "no" });
    const row = { active: false, ...data, id: `id${++state.next}` } as unknown as Row;
    state[kind].push(row);
    return answer(s, 200, row);
  };
  return { state, handle: (r: IncomingMessage, s: ServerResponse) => void handle(r, s) };
}

describe("claiming a Feed", () => {
  const fake = fakeN8n();
  const seen: { authorization?: string; body: Record<string, unknown> }[] = [];
  const opened: string[] = [];
  let feed = { id: `f${stamp}`, name: `helper feed ${stamp}` };
  let challenge = "";
  let reply: "claim" | "refuse" | "garbled" = "claim";
  let ziffr: Awaited<ReturnType<typeof serve>>;
  let store: Awaited<ReturnType<typeof serve>>;
  let ctx: Context;
  let folder = "";

  const claimAnswer = () => {
    const template = JSON.parse(readFileSync(new URL("../../../docs/automations/any-feed.json", import.meta.url), "utf8")) as { name: string; nodes: { credentials?: Record<string, { id?: string | null; name: string }> }[] };
    const name = `Ziffr Feed Key (${feed.name})`;
    for (const node of template.nodes) if (node.credentials?.httpHeaderAuth?.name === "Ziffr Feed Key") node.credentials.httpHeaderAuth = { id: null, name };
    return {
      template: { tool: "n8n", fileName: "any-feed.json", workflow: JSON.stringify(template), startSheet: "period,figure\n" },
      credential: { name, type: "httpHeaderAuth", header: "Authorization", value: `Bearer ${SECRET}`, allowedDomain: new URL(ziffr.url).host },
      key: { secret: SECRET, expiresOn: "2027-12-28" },
      feed,
    };
  };

  beforeAll(async () => {
    ziffr = await serve((r, s) => void body(r).then((data) => {
      seen.push({ authorization: r.headers.authorization, body: data });
      const right = data.code === CODE && createHash("sha256").update(String(data.codeVerifier)).digest("base64url") === challenge;
      if (reply === "garbled") return answer(s, 200, { credential: { value: `Bearer ${SECRET}` } });
      if (reply === "refuse" || !right) return answer(s, 400, { error: `refused ${String(data.code)}` });
      return answer(s, 200, claimAnswer());
    }));
    store = await serve(fake.handle);
    folder = mkdtempSync(join(tmpdir(), "stack-helper-feed-"));
    const settings = readSettings({ ZIFFR_STACK_HELPER_HOME: join(folder, "home"), ZIFFR_STACK_HELPER_FOLDER: folder, ZIFFR_STACK_LIVE_N8N_URL: realUrl ?? store.url, ZIFFR_STACK_LIVE_N8N_API_KEY: realKey ?? "k", ZIFFR_STACK_LIVE_ZIFFR_URL: ziffr.url });
    ctx = { settings, byCode: true };
  });

  afterAll(async () => {
    if (realUrl) {
      const api = n8n(ctx.settings.targets.get("live")!);
      for (const w of await api.workflows()) if (w.name.includes(String(stamp))) await fetch(`${realUrl}/api/v1/workflows/${w.id}`, { method: "DELETE", headers: { "X-N8N-API-KEY": realKey! } });
      for (const c of await api.credentials()) if (c.name.includes(String(stamp))) await api.deleteCredential(c.id);
    }
    ziffr.close();
    store.close();
  });

  const browserReturns = (port: number, proposal: number, code = CODE) => fetch(`http://127.0.0.1:${port}/ziffr-feed?proposal=${proposal}&code=${code}`);
  const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [readFileSync(join(dir, f), "utf8")]));
  async function start(claims: ReturnType<typeof feedClaims>) {
    const prepared = await claims.prepare(ctx, "live");
    challenge = prepared.codeChallenge as string;
    expect(challenge).toMatch(/^[A-Za-z0-9_-]{43}$/);
    return prepared.returnPort as number;
  }
  const api = () => n8n(ctx.settings.targets.get("live")!);
  const ourCredentials = async () => (await api().credentials()).filter((c) => c.name.includes(feed.name));

  it("waits for the code, claims without a token, and imports the automation switched off with its credential", async () => {
    const claims = feedClaims((url) => opened.push(url));
    const port = await start(claims);
    expect(await claims.claim(ctx, "live", 7, { waitMs: 10 })).toMatchObject({ done: false, again: true });
    expect(opened).toEqual([`${ziffr.url}/actions/feed/7`]);
    await browserReturns(port, 7);
    const done = await claims.claim(ctx, "live", 7, { waitMs: 10 });
    expect(done).toMatchObject({ done: true, imported: true, on: false, keyExpiresOn: "2027-12-28", startSheet: "period,figure\n" });
    expect(opened).toHaveLength(1);
    expect(seen.at(-1)!.authorization).toBeUndefined();
    const written = await api().workflow(done.id as string);
    expect(written.active).toBe(false);
    const [credential] = await ourCredentials();
    expect(written.nodes.filter((n) => n.credentials?.httpHeaderAuth).map((n) => n.credentials!.httpHeaderAuth)).toContainEqual({ id: credential!.id, name: credential!.name });
    const everything = [JSON.stringify(done), ...files(folder)].join("\n");
    for (const hidden of [SECRET, CODE, String(seen.at(-1)!.body.codeVerifier)]) expect(everything).not.toContain(hidden);
    // The listener is gone and the verifier with it.
    await expect(browserReturns(port, 7)).rejects.toThrow();
    expect(await claims.claim(ctx, "live", 7, { waitMs: 10 })).toMatchObject({ done: false });
  });

  it("changes nothing that is already there for the same Feed", async () => {
    const claims = feedClaims(() => undefined);
    await browserReturns(await start(claims), 8);
    const again = await claims.claim(ctx, "live", 8, { waitMs: 10 });
    expect(again).toMatchObject({ done: true, imported: false });
    expect(await ourCredentials()).toHaveLength(2);
    expect((await api().workflows()).filter((w) => w.name.includes(feed.name))).toHaveLength(1);
  });

  it("keeps the claim open after a refused code, and takes a typed one", async () => {
    feed = { id: `g${stamp}`, name: `helper other ${stamp}` };
    const claims = feedClaims(() => undefined);
    await browserReturns(await start(claims), 9, "WRONGWRONGWRONGWRONGWRONG0");
    const refused = await claims.claim(ctx, "live", 9, { waitMs: 10 });
    expect(refused).toMatchObject({ done: false, again: true });
    expect(refused.message).not.toContain("WRONG");
    expect(await claims.claim(ctx, "live", 9, { waitMs: 5_000, typed: async () => CODE })).toMatchObject({ done: true });
  });

  it("says to revoke the key when the answer cannot be read, without quoting it", async () => {
    reply = "garbled";
    const claims = feedClaims(() => undefined);
    await browserReturns(await start(claims), 10);
    const failed = await claims.claim(ctx, "live", 10, { waitMs: 10 });
    expect(failed.message).toMatch(/revoke/);
    expect(JSON.stringify(failed)).not.toContain(SECRET);
    reply = "claim";
  });

  it.skipIf(realUrl)("takes the credential away again when n8n fails after the claim", async () => {
    feed = { id: `h${stamp}`, name: `helper failing ${stamp}` };
    fake.state.refuseImport = true;
    const claims = feedClaims(() => undefined);
    await browserReturns(await start(claims), 11);
    const failed = await claims.claim(ctx, "live", 11, { waitMs: 10 });
    expect(failed).toMatchObject({ done: false });
    expect(failed.message).toMatch(/revoke/);
    expect(JSON.stringify(failed)).not.toContain(SECRET);
    expect(await ourCredentials()).toHaveLength(0);
    fake.state.refuseImport = false;
  });

  it("offers it to the assistant without any code, key or address among the arguments", async () => {
    const [near, far] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "test", version: "1" });
    await Promise.all([helperServer(ctx.settings).connect(far), client.connect(near)]);
    const { tools } = await client.listTools();
    const claim = tools.find((t) => t.name === "claim_feed")!;
    expect(Object.keys(claim.inputSchema.properties!).sort()).toEqual(["proposal", "target", "typeCode"]);
    const prepared = await client.callTool({ name: "prepare_feed", arguments: { target: "live" } });
    expect(JSON.stringify(prepared)).toContain("codeChallenge");
    const typed = await client.callTool({ name: "claim_feed", arguments: { target: "live", proposal: 1, typeCode: true } });
    expect(JSON.stringify(typed)).toContain("feed connect");
    await client.close();
  });
});

describe("the return address", () => {
  it("takes only the confirm page's request", async () => {
    const callback = await listen(60_000);
    const get = (path: string, host = `127.0.0.1:${callback.port}`) => new Promise<number>((done) => {
      request({ host: "127.0.0.1", port: callback.port, path, headers: { host } }, (r) => done(r.statusCode!)).end();
    });
    expect(await get(`/other?proposal=1&code=${CODE}`)).toBe(404);
    expect(await get(`/ziffr-feed?proposal=1&code=${CODE}`, `evil.example:${callback.port}`)).toBe(404);
    expect(await get("/ziffr-feed?proposal=1&code=<script>")).toBe(404);
    expect(await callback.wait(1, 0)).toBeUndefined();
    expect(await get(`/ziffr-feed?proposal=1&code=${CODE}`)).toBe(200);
    expect(await callback.wait(1, 0)).toBe(CODE);
    callback.close();
  });

  it("closes itself", async () => {
    const callback = await listen(10);
    expect(await callback.wait(1, 2_000)).toBeUndefined();
    expect(callback.closed).toBe(true);
  });
});
