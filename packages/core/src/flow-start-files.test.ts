// Every n8n flow Ziffr ships can be started by a call (spec 0149): each file has a start webhook that is on, takes
// Ziffr's signature or a start key, and holds no real secret, so a file from the repository refuses every call.
import { createHash, createHmac } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { fillFlowStart, flowStartText } from "./flow-start";
import { signWebhookBody } from "./webhook-send";

type Parameters = { path?: string; options?: { rawBody?: boolean }; jsCode?: string; assignments?: { assignments?: { name: string; value: string }[] } };
type Node = { name: string; type: string; disabled?: boolean; parameters: Parameters };
type Flow = { nodes: Node[]; connections: Record<string, { main: { node: string }[][] }> };

const root = new URL("../../../", import.meta.url);
const flowsIn = (dir: string) =>
  readdirSync(new URL(dir, root), { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".json") && !f.includes("node_modules") && !/(^|\/)(tsconfig|package)[^/]*$/.test(f))
    .map((f) => ({ file: dir + f, text: readFileSync(new URL(dir + f, root), "utf8") }))
    .filter(({ text }) => text.includes('"n8n-nodes-base.'))
    .map(({ file, text }) => ({ file, flow: JSON.parse(text) as Flow }))
    .filter(({ flow }) => Array.isArray(flow.nodes));
const shipped = [...flowsIn("docs/automations/"), ...flowsIn("docs/guides/"), ...flowsIn("packs/"), ...flowsIn("extensions/"), ...flowsIn("docker/")];
/** Not held to this: the guide example of relaying to a Feed, already started by a call with its own header secret. */
const EXAMPLES = ["docs/guides/n8n-webhook-workflow.json"];
const flows = shipped.filter((f) => !EXAMPLES.includes(f.file));

const values = (n: Node) => (n.parameters.assignments?.assignments ?? []) as { name: string; value: string }[];
const startHook = (flow: Flow) => flow.nodes.find((n) => n.type === "n8n-nodes-base.webhook" && (n.name === "Ziffr asks" || n.name === "Ziffr event"))!;
const checker = (flow: Flow) => flow.nodes.find((n) => n.name === "Check the call" || n.name === "Verify and filter")!;

/** Runs the flow's own check on one call, as n8n's Code node would, with no module to load. */
async function run(flow: Flow, set: Record<string, string>, headers: Record<string, string>, body: string, state: Record<string, unknown> = {}) {
  const input = { ...Object.fromEntries(flow.nodes.filter((n) => n.name === "Start keys" || n.name === "Settings").flatMap(values).map((a) => [a.name, a.value])), ...set, headers };
  const code = `(async function () {\n${checker(flow).parameters.jsCode}\n}).call(self)`;
  return JSON.parse(JSON.stringify(await runInNewContext(code, {
    Buffer, $input: { first: () => ({ json: input }) }, $getWorkflowStaticData: () => state,
    self: { helpers: { getBinaryDataBuffer: async () => Buffer.from(body) } },
  }))) as { json: { httpStatus?: number; action?: string } }[];
}

const SET = { startKey: "k".repeat(64), signingSecret: "s".repeat(64), secret: "s".repeat(64), exportId: "x", assigneeEmail: "a@b.test" };
const now = () => String(Math.floor(Date.now() / 1000));
const signed = (body: string, timestamp = now(), secret = SET.signingSecret) => ({ "x-ziffr-timestamp": timestamp, "x-ziffr-signature": signWebhookBody([secret], Number(timestamp), body) });

describe("every shipped flow", () => {
  it("is found", () => expect(flows.length).toBeGreaterThanOrEqual(31));

  it.each(flows)("$file has a start webhook that is on, and no real secret", ({ flow }) => {
    const hook = startHook(flow);
    expect(hook).toBeTruthy();
    expect(hook.disabled).toBeFalsy();
    expect(hook.parameters.path).toContain("REPLACE-WITH-A-LONG-RANDOM-STRING");
    expect(hook.parameters.options?.rawBody).toBe(true);
    expect(checker(flow).parameters.jsCode).not.toContain("require(");
    const secrets = flow.nodes.flatMap(values).filter((a) => /secret|startKey/i.test(a.name));
    expect(secrets.map((a) => a.name)).toContain("startKey");
    for (const a of secrets) expect(a.value).toMatch(/^REPLACE-WITH-/);
    // The webhook leads to the check.
    let at = hook.name;
    for (let i = 0; i < 3 && at !== checker(flow).name; i++) at = flow.connections[at]!.main[0]![0]!.node;
    expect(at).toBe(checker(flow).name);
  });
});

const timed = flows.filter(({ flow }) => startHook(flow).name === "Ziffr asks");
const heard = flows.filter(({ flow }) => startHook(flow).name === "Ziffr event");
const bearer = { authorization: `Bearer ${SET.startKey}` };

describe.each(timed)("the check of $file", ({ flow }) => {
  it("starts on the start key or on Ziffr's signature, and on nothing else", async () => {
    const body = '{"type":"value.update_requested"}';
    expect(await run(flow, SET, bearer, body)).toEqual([{ json: {} }]);
    expect(await run(flow, SET, signed(body), body)).toEqual([{ json: {} }]);
    expect(await run(flow, SET, {}, body)).toEqual([]);
    expect(await run(flow, SET, { authorization: "Bearer wrong" }, body)).toEqual([]);
    expect(await run(flow, SET, signed(body), body + " ")).toEqual([]);
    expect(await run(flow, SET, signed(body, String(Number(now()) - 400)), body)).toEqual([]);
    expect(await run(flow, SET, signed(body, now(), "other".repeat(8)), body)).toEqual([]);
  });

  it("counts a signed delivery once", async () => {
    const state = {}, headers = signed("{}");
    expect(await run(flow, SET, headers, "{}", state)).toHaveLength(1);
    expect(await run(flow, SET, headers, "{}", state)).toEqual([]);
  });

  it("refuses every call as shipped", async () => {
    const placeholders = Object.fromEntries(flow.nodes.filter((n) => n.name === "Start keys").flatMap(values).map((a) => [a.name, a.value]));
    expect(await run(flow, {}, { authorization: `Bearer ${placeholders.startKey}` }, "{}")).toEqual([]);
    expect(await run(flow, {}, signed("{}", now(), placeholders.signingSecret!), "{}")).toEqual([]);
  });
});

describe.each(heard)("the check of $file", ({ flow }) => {
  it("takes Ziffr's signature or the start key, and refuses other calls, also as shipped", async () => {
    const body = JSON.stringify({ id: "d1", type: "action.other", data: {} });
    expect((await run(flow, SET, bearer, body))[0]!.json.httpStatus).toBe(200);
    expect((await run(flow, SET, signed(body), body))[0]!.json.httpStatus).toBe(200);
    expect((await run(flow, SET, {}, body))[0]!.json.httpStatus).toBe(401);
    expect((await run(flow, SET, signed(body, now(), "other".repeat(8)), body))[0]!.json.httpStatus).toBe(401);
    expect((await run(flow, {}, { authorization: "Bearer REPLACE-WITH-A-LONG-RANDOM-START-KEY" }, body))[0]!.json.httpStatus).toBe(401);
  });
});

describe("a download", () => {
  it("fills a new address, start key and signing secret, and says them", () => {
    const made = () => {
      const { nodes } = JSON.parse(JSON.stringify(timed[0]!.flow)) as Flow;
      fillFlowStart(nodes);
      return { path: startHook({ nodes, connections: {} }).parameters.path as string, keys: values(nodes.find((n) => n.name === "Start keys")!).map((a) => a.value), text: flowStartText(nodes)! };
    };
    const a = made(), b = made();
    expect(a.path).toMatch(/^ziffr-ask-[0-9a-f]{36}$/);
    for (const key of a.keys) expect(key).toMatch(/^[0-9a-f]{64}$/);
    for (const value of [a.path, ...a.keys]) expect(a.text).toContain(value);
    expect([b.path, ...b.keys]).not.toContain(a.keys[0]);
  });
});

/** The SHA-256 block the flows' code starts from, as written in the generator's folder. */
const HMAC = readFileSync(new URL("scripts/automation-templates/code/hmac.js", root), "utf8");
const written = runInNewContext(`(function () {\n${HMAC}\nreturn { sha256, hex, hmacHex }; })()`, { Buffer }) as {
  sha256: (b: Uint8Array) => Uint8Array; hex: (b: Uint8Array) => string; hmacHex: (secret: string, message: string | Uint8Array) => string;
};

describe("the written-out SHA-256 and HMAC", () => {
  it.each([0, 1, 55, 56, 63, 64, 65, 119, 120, 1000, 100_000])("match node:crypto for %i bytes", (length) => {
    const bytes = Buffer.from(Array.from({ length }, (_, i) => (i * 31 + 7) % 256));
    expect(written.hex(written.sha256(bytes))).toBe(createHash("sha256").update(bytes).digest("hex"));
    for (const secret of ["k", "k".repeat(64), "k".repeat(65), "ü".repeat(100)]) expect(written.hmacHex(secret, bytes)).toBe(createHmac("sha256", secret).update(bytes).digest("hex"));
  });
});

describe("the flows' code", () => {
  it("declares no name of the SHA-256 block a second time", () => {
    const names = new Set(["K256", "sha256", "hex", "hmacHex", "sameText", "ownSecret"]);
    const again: string[] = [];
    for (const { file, flow } of shipped) {
      for (const n of flow.nodes) {
        if (!n.parameters.jsCode?.includes("function hmacHex")) continue;
        const source = ts.createSourceFile("node.js", n.parameters.jsCode, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
        const seen = new Set<string>();
        const visit = (at: ts.Node) => {
          if ((ts.isVariableDeclaration(at) || ts.isBindingElement(at) || ts.isParameter(at) || ts.isFunctionDeclaration(at)) && at.name && ts.isIdentifier(at.name) && names.has(at.name.text)) {
            if (seen.has(at.name.text)) again.push(`${file} ${n.name}: ${at.name.text}`);
            seen.add(at.name.text);
          }
          ts.forEachChild(at, visit);
        };
        visit(source);
      }
    }
    expect(again).toEqual([]);
  });
});

describe("Check files", () => {
  const { flow } = shipped.find((f) => f.file.endsWith("exports-from-ziffr.json"))!;
  const code = flow.nodes.find((n) => n.name === "Check files")!.parameters.jsCode!;
  const check = async (listed: string) => {
    const state: { last?: number } = {};
    const out = (await runInNewContext(`(async function () {\n${code}\n}).call(self)`, {
      Buffer, $: () => ({ all: () => [{ json: { run: 3, name: "values.csv", sha256: listed } }] }),
      $input: { all: () => [{ binary: { data: { fileName: "x" } } }] }, $getWorkflowStaticData: () => state,
      self: { helpers: { getBinaryDataBuffer: async () => Buffer.from("a,b\n1,2\n") } },
    })) as { binary: { data: { fileName: string } } }[];
    return { name: out[0]!.binary.data.fileName, last: state.last };
  };

  it("takes a file that matches its checksum, and no other", async () => {
    expect(await check(createHash("sha256").update("a,b\n1,2\n").digest("hex"))).toEqual({ name: "run-3-values.csv", last: 3 });
    await expect(check("0".repeat(64))).rejects.toThrow(/does not match its checksum/);
  });
});

describe.each(heard)("who may call $file", ({ flow }) => {
  const body = JSON.stringify({ id: "d1", type: "action.other", data: {} });
  const status = async (set: Record<string, string>, headers: Record<string, string>, sent = body) => (await run(flow, set, headers, sent))[0]!.json.httpStatus;

  it("takes no value still to fill in as a secret or start key", async () => {
    for (const blank of ["<your own value, long enough>", "<fill in secret of the Webhook>", "<removed: secret of the flow>", "REPLACE-WITH-THE-SIGNING-SECRET", "short"]) {
      const set = { startKey: blank, secret: blank, oldSecret: blank };
      expect(await status(set, signed(body, now(), blank))).toBe(401);
      expect(await status(set, { authorization: `Bearer ${blank}` })).toBe(401);
    }
  });

  it("takes a large signed message, and reads no body before the headers may be Ziffr's or the key holds", async () => {
    const large = JSON.stringify({ id: "d2", type: "action.other", data: { text: "x".repeat(500_000) } });
    expect(await status(SET, signed(large), large)).toBe(200);
    const huge = "x".repeat(1_000_001);
    expect(await status(SET, signed(huge), huge)).toBe(413);
    for (const headers of [{}, signed(huge, String(Number(now()) - 400)), { "x-ziffr-timestamp": now(), "x-ziffr-signature": "sha256=no" }]) expect(await status(SET, headers, huge)).toBe(401);
  });
});
