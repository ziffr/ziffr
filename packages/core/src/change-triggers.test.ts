/** The "When something changes" path of the Feed Automation Templates (spec 0110 section 4, spec 0142): the signature checks and the shape. */
import { createHmac } from "node:crypto";
import * as crypto from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, it } from "vitest";

type Node = { name: string; type: string; disabled?: boolean; parameters: Record<string, unknown>; credentials?: Record<string, { name: string }> };
type Wf = { nodes: Node[]; connections: Record<string, { main: { node: string }[][] }> };
const dir = new URL("../../../docs/automations/", import.meta.url);
const load = (file: string) => JSON.parse(readFileSync(new URL(file, dir), "utf8")) as Wf;
const files = readdirSync(dir).filter((f) => f.endsWith("-feed.json") && !f.startsWith("airtable") && !f.startsWith("attio"));

/** Runs "Check the signature" as n8n would, on one call with this raw body. */
async function check(file: string, secret: string, headers: Record<string, string>, body: string) {
  const code = load(file).nodes.find((n) => n.name === "Check the signature")!.parameters.jsCode as string;
  const context = { require: () => crypto, Buffer, $input: { first: () => ({ json: { headers, signingSecret: secret } }) }, self: { helpers: { getBinaryDataBuffer: async () => Buffer.from(body) } } };
  return (await vm.runInNewContext(`(async function(){${code}}).call(self)`, context)) as unknown[];
}

describe("the change trigger of the Feed templates", () => {
  it.each(files)("%s: asks who is calling, ships switched off and reads once per burst", (file) => {
    const wf = load(file);
    const hook = wf.nodes.find((n) => n.name === "Something changed")!;
    expect(hook).toMatchObject({ type: "n8n-nodes-base.webhook", disabled: true, parameters: { httpMethod: "POST" } });
    expect(String(hook.parameters.path)).toContain("REPLACE-WITH-A-LONG-RANDOM-STRING");
    const signed = wf.nodes.find((n) => n.name === "Check the signature");
    if (signed) expect(hook.parameters).toMatchObject({ options: { rawBody: true } });
    else expect(Object.values(hook.credentials!)).toEqual([{ name: "Ziffr change call" }]);
    expect(wf.connections["Wait for the rest"].main[0][0].node).toBe("Forget the call");
    expect(wf.connections["Forget the call"].main[0][0].node).toBe("Settings");
  });

  const body = '{"id":"evt_1"}';
  it("Stripe: passes a signed call, drops a forged, old or unconfigured one", async () => {
    const t = Math.floor(Date.now() / 1000);
    const sign = (secret: string, at: number, b = body) => ({ "stripe-signature": `t=${at},v1=${createHmac("sha256", secret).update(`${at}.${b}`).digest("hex")}` });
    expect(await check("stripe-feed.json", "whsec_a", sign("whsec_a", t), body)).toHaveLength(1);
    expect(await check("stripe-feed.json", "whsec_a", sign("whsec_b", t), body)).toEqual([]);
    expect(await check("stripe-feed.json", "whsec_a", sign("whsec_a", t - 3600), body)).toEqual([]);
    expect(await check("stripe-feed.json", "whsec_a", sign("whsec_a", t), body + " ")).toEqual([]);
    expect(await check("stripe-feed.json", "whsec_a", {}, body)).toEqual([]);
    expect(await check("stripe-feed.json", "REPLACE-WITH-THE-SIGNING-SECRET", sign("REPLACE-WITH-THE-SIGNING-SECRET", t), body)).toEqual([]);
  });

  it("Shopify: passes a signed call, drops a forged one", async () => {
    const sign = (secret: string) => ({ "x-shopify-hmac-sha256": createHmac("sha256", secret).update(body).digest("base64") });
    expect(await check("shopify-feed.json", "s", sign("s"), body)).toHaveLength(1);
    expect(await check("shopify-feed.json", "s", sign("x"), body)).toEqual([]);
    expect(await check("shopify-feed.json", "s", {}, body)).toEqual([]);
  });
});
