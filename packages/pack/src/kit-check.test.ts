// The kit check of a Partner Kit (spec 0005): what passes, and that secrets, real addresses and credentials do not.
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkKit, type KitCheck } from "./kit-check.js";
import { run } from "./run.js";

const pack = JSON.stringify({
  format: "ziffr.pack/1",
  id: "acme/agency-kpis",
  name: "Agency numbers",
  version: "1.0.0",
  summary: "The numbers of an agency.",
  author: { name: "Acme Partners" },
  license: "MIT",
  contents: { metrics: [{ key: "revenue", metric: { format: "ziffr.metric/1", name: "Revenue", period: "month", aggregation: "sum", polarity: "higher" } }] },
});
const demo = JSON.stringify({ format: "ziffr.demo/1", metrics: [{ id: "revenue", from: 10_000, to: 25_000, periods: 12, targets: [{ at: 11, value: 24_000 }], points: [{ at: 3, note: "A large project ended." }] }] });
const flow = (node: object, extra: object = {}) => JSON.stringify({ nodes: [{ name: "Ask", type: "n8n-nodes-base.httpRequest", ...node }], connections: {}, ...extra });
const good = { "pack.json": pack, "demo.json": demo, "guide.md": "Write to anna@example.com.", "flows/sales.json": flow({ parameters: { url: "https://api.hubapi.com/crm/v3/objects/deals", token: "={{ $env.TOKEN }}", headers: [{ name: "Authorization", value: "Bearer zk_your_feed_key" }] }, id: "2b1f0a44-0912-4853-9a3e-0012345678ab" }) };

const said = (res: KitCheck) => (res.ok ? "" : res.problems.map((p) => `${p.file} ${p.path} ${p.message}`).join("\n"));

describe("the kit check", () => {
  it("passes a sound kit", () => {
    const res = checkKit(good);
    expect(said(res)).toBe("");
    expect(res.ok && res.flows).toEqual(["flows/sales.json"]);
  });

  // The secrets are put together here, so that no scanner takes this file for a leak.
  it.each([
    ["guide.md", `Our key is ghp_${"a1".repeat(18)}`, "GitHub or GitLab token"],
    ["guide.md", "Ask bob@acme-consulting.de", "real email address"],
    ["guide.md", "See https://portal.acme-consulting.de/kit", "real web address"],
    ["guide.md", "Call +49 89 1234567", "phone number"],
    ["guide.md", "Visit us at Leopoldstraße 12", "street address"],
    ["guide.md", "Our server is 10.1.2.3", "IP address"],
    ["flows/a.json", flow({ credentials: { hubspotApi: { id: "1", name: "Ours" } } }), "names a credential"],
    ["flows/a.json", flow({ parameters: { apiKey: "abc" } }), "credential written into it"],
    ["flows/a.json", flow({ parameters: { headers: [{ name: "Authorization", value: "Bearer abcdefgh" }] } }), "credential written into it"],
    ["flows/a.json", flow({ parameters: { jsCode: `const apiKey = "${"q7".repeat(8)}";` } }), "password or key"],
    ["flows/a.json", flow({ parameters: { url: "https://user:pw@api.vendor.com/x" } }), "user name or password"],
    ["flows/a.json", flow({ parameters: { url: "https://acme.app.n8n.cloud/webhook/abc" } }), "webhook address"],
    ["flows/a.json", flow({ parameters: { url: "http://crm.internal/x" } }), "private machine"],
    ["flows/a.json", flow({}, { pinData: { Ask: [{ json: {} }] } }), "pinned data"],
    ["flows/a.json", "{}", "not an n8n workflow"],
    ["notes.txt", "hello", "not a file of a kit"],
  ])("refuses %s: %s", (file, text, why) => {
    const res = checkKit({ ...good, [file]: text });
    expect(said(res)).toContain(why);
  });

  it("does not repeat what it found", () => {
    const secret = `ghp_${"z9".repeat(18)}`;
    expect(said(checkKit({ ...good, "guide.md": secret }))).not.toContain(secret);
  });

  it("holds the Starter Kit and demo.json to their checks", () => {
    expect(said(checkKit({ "guide.md": "x" }))).toContain("is missing");
    const bad = JSON.stringify({ format: "ziffr.demo/1", metrics: [{ id: "profit", values: [1], targets: [{ at: 5, value: 1 }], date: "2026-01-01" }] });
    expect(said(checkKit({ ...good, "demo.json": bad }))).toContain("is not a field here");
    const wrong = JSON.stringify({ format: "ziffr.demo/1", metrics: [{ id: "profit", values: [1], targets: [{ at: 5, value: 1 }] }] });
    const text = said(checkKit({ ...good, "demo.json": wrong }));
    expect(text).toContain("not a Metric Catalog entry");
    expect(text).toContain("past the last period");
  });

  it("runs on a folder, without opening what is no part of a kit", () => {
    const folder = mkdtempSync(join(tmpdir(), "kit-"));
    mkdirSync(join(folder, "flows"));
    for (const [name, text] of Object.entries(good)) writeFileSync(join(folder, name), text);
    expect(run(["check-kit", folder])).toMatchObject({ code: 0 });
    symlinkSync("/etc/hosts", join(folder, "flows", "link.json"));
    const res = run(["check-kit", folder]);
    expect(res.code).toBe(1);
    expect(res.out.join()).toContain("It was not read");
  });
});
